import { NextResponse } from "next/server";
import sql from "mssql";
import { requireApiSession, assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { getPool } from "@/lib/db";
import { getTableMeta, type TableMeta } from "@/lib/meta";
import { coerceValue } from "@/lib/crud";
import { ident } from "@/lib/sql";
import { ACCOUNTS_RECEIVABLE_TYPE_ID } from "@/lib/accountTree";
import { validateSalesInvoiceBatch, planInvoiceGroups, hasLineKey } from "@/lib/salesInvoiceBatch";

export async function POST(req: Request) {
  let transaction: sql.Transaction | undefined;
  let committed = false;
  try {
    await requireApiSession();
    assertSameOrigin(req);
    const batch = validateSalesInvoiceBatch(await req.json());
    const [headerMeta, detailMeta] = await Promise.all([
      getTableMeta("Sales_Invoice"), getTableMeta("Sales_Invoice_detail"),
    ]);
    const pool = await getPool();
    const tx = new sql.Transaction(pool);
    transaction = tx;
    await tx.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    const run = async (text: string, params: Record<string, unknown> = {}) => {
      const request = new sql.Request(tx);
      for (const [key, value] of Object.entries(params)) request.input(key, value as never);
      return request.query(text);
    };
    const insert = async (meta: TableMeta, values: Record<string, unknown>) => {
      const params: Record<string, unknown> = {};
      const columns: string[] = [];
      for (const col of meta.columns) {
        if (col.identity || !(col.name in values)) continue;
        const value = coerceValue(col, values[col.name]);
        if (value === undefined) continue;
        columns.push(col.name);
        params[`p${columns.length}`] = value;
      }
      await run(`INSERT INTO ${ident(meta.table)} (${columns.map(ident).join(", ")}) VALUES (${columns.map((_, i) => `@p${i + 1}`).join(", ")})`, params);
    };
    // Allocate numbers while locking the same table used by ordinary invoice inserts.
    const prefix = `SI${batch.date.slice(2, 4)}-${batch.date.slice(5, 7)}-`;
    // Compatibility level 100 cannot parse TRY_CONVERT, even on a newer server.
    // Only digit strings of at most 18 characters can safely convert to bigint.
    const numbers = (await run(`SELECT
      ISNULL(MAX(CASE
        WHEN S_Inv_ID LIKE @pattern
          AND LEN(LTRIM(RTRIM(SUBSTRING(S_Inv_ID, LEN(@prefix) + 1, 30)))) BETWEEN 1 AND 18
          AND LTRIM(RTRIM(SUBSTRING(S_Inv_ID, LEN(@prefix) + 1, 30))) NOT LIKE '%[^0-9]%'
        THEN CONVERT(bigint, LTRIM(RTRIM(SUBSTRING(S_Inv_ID, LEN(@prefix) + 1, 30))))
        ELSE 0 END), 0) AS sequence,
      ISNULL(MAX(CASE
        WHEN LEN(LTRIM(RTRIM(S_Inv_No_Manual))) BETWEEN 1 AND 18
          AND LTRIM(RTRIM(S_Inv_No_Manual)) NOT LIKE '%[^0-9]%'
        THEN CONVERT(bigint, LTRIM(RTRIM(S_Inv_No_Manual)))
        ELSE 0 END), 0) AS manual
      FROM [dbo].[Sales_Invoice] WITH (TABLOCKX, HOLDLOCK);`, { prefix, pattern: `${prefix}%` })).recordset[0];
    // The legacy detail key has no line number. Do not trust primary-key
    // metadata alone: if it does not prove a per-line key, split repeated
    // goods/store/status lines into separate invoices so the insert cannot
    // violate PK_Sales_Invoice_detail.
    const splitRepeatedLines = !hasLineKey(detailMeta.primaryKey, detailMeta.columns);
    const groups = planInvoiceGroups(batch.lines, detailMeta.primaryKey, splitRepeatedLines);
    const invoiceCount = groups.length;
    if (!Number.isSafeInteger(Number(numbers.sequence) + invoiceCount) ||
        !Number.isSafeInteger(Number(numbers.manual) + invoiceCount)) {
      throw new Error("Invoice number exceeds the supported range.");
    }
    if (!(await run("SELECT Acc_Emp_ID FROM Employee WHERE Acc_Emp_ID = @id", { id: batch.employeeId })).recordset.length) throw new Error("Selected employee no longer exists.");
    const serialColumn = detailMeta.columns.find((c) => c.name === "Sr_No" && !c.identity);
    let serial = serialColumn
      ? Number((await run("SELECT ISNULL(MAX(Sr_No), 0) AS n FROM Sales_Invoice_detail WITH (TABLOCKX, HOLDLOCK)")).recordset[0].n)
      : 0;
    const invoices: { customerId: number; invoiceId: string; total: number }[] = [];
    for (const [index, [customerId, lines]] of groups.entries()) {
      if (!(await run("SELECT Acc_Head_ID FROM Acc_Head WHERE Acc_Head_ID = @id AND Acc_Type_ID = @type", { id: customerId, type: ACCOUNTS_RECEIVABLE_TYPE_ID })).recordset.length) {
        throw new Error(`Customer ${customerId} is not an Accounts Receivable account.`);
      }
      const profile = (await run("SELECT Address, Phone1, Phone2, Phone3 FROM Customer WHERE Acc_Cus_ID = @id", { id: customerId })).recordset[0];
      const phones = profile ? [profile.Phone1, profile.Phone2, profile.Phone3].map((p) => String(p ?? "").trim()).filter(Boolean).join(", ") : "";
      const destination = [String(profile?.Address ?? "").trim(), phones ? `Phone: ${phones}` : ""].filter(Boolean).join(". ");
      const invoiceId = `${prefix}${String(Number(numbers.sequence) + index + 1).padStart(4, "0")}`;
      const total = lines.reduce((sum, line) => sum + Math.round((line.qty * line.price - line.discount + Number.EPSILON) * 100) / 100, 0);
      if (!Number.isFinite(total)) throw new Error(`Total in row ${index + 1} is too large.`);
      await insert(headerMeta, {
        S_Inv_ID: invoiceId, S_Inv_No_Manual: String(Number(numbers.manual) + index + 1),
        S_Inv_date: batch.date, Acc_Cus_ID: customerId, Acc_Emp_ID: batch.employeeId,
        Sales_Order_No: batch.orderNo, Transport_Name: batch.transport, Destination: destination,
        Descs: batch.comments, Collection_Date: batch.collectionDate, Posted: batch.posted, G_Total: total,
      });
      for (const line of lines) {
        const item = (await run("SELECT Acc_Item_Sales_ID, Cost_Price FROM Sales_Item WHERE Acc_Item_Sales_ID = @id", { id: line.itemId })).recordset[0];
        if (!item) throw new Error(`Goods ${line.itemId} no longer exist.`);
        if (!(await run("SELECT Godown_ID FROM Godown WHERE Godown_ID = @id", { id: line.storeId })).recordset.length) throw new Error(`Store ${line.storeId} no longer exists.`);
        await insert(detailMeta, {
          S_Inv_ID: invoiceId, ...(serialColumn ? { Sr_No: ++serial } : {}),
          Godown_ID: line.storeId, Acc_Item_Sales_ID: line.itemId, Qty: line.qty,
          Sales_Price: line.price, Product_Discount: line.discount, Status: line.status, Descs: line.particulars,
          Qty_Weight: null, Cost_Price: item.Cost_Price ?? null,
        });
      }
      invoices.push({ customerId: customerId, invoiceId, total });
    }
    await transaction.commit();
    committed = true;
    return NextResponse.json({ ok: true, invoices });
  } catch (error) {
    if (transaction && !committed) {
      try { await transaction.rollback(); } catch { /* SQL Server may already have rolled back. */ }
    }
    console.error("Batch invoice failed:", error);
    // A last-resort message if an unexpected schema still rejects a repeated
    // goods line; never show the raw SQL constraint text to the user.
    const number = (error as { number?: number }).number;
    const message = error instanceof Error ? error.message : "";
    if ((number === 2627 || number === 2601) && message.includes("Sales_Invoice_detail")) {
      return NextResponse.json({ ok: false, error: "This invoice has the same goods, store and status on more than one line, which the database does not allow. Nothing was saved; enter the repeated line as a separate invoice." }, { status: 409 });
    }
    return apiErrorResponse(error);
  }
}
