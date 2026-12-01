import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireApiSession, apiErrorResponse } from "@/lib/apiAuth";
import { parseLedgerCriteria, type LedgerCriteria } from "@/lib/ledgerCriteria";
import { ledgerHasSeqNo, ledgerOrderBy } from "@/lib/ledgerSequence";

export const dynamic = "force-dynamic";

function natureName(n: number | null | undefined): string {
  switch (Number(n)) {
    case 1:
      return "Asset";
    case 3:
      return "Liability";
    case 5:
      return "Income";
    case 7:
      return "Expense";
    default:
      return "Other";
  }
}

export async function GET(req: Request) {
  try {
    await requireApiSession();
    let criteria: LedgerCriteria;
    try {
      criteria = parseLedgerCriteria(new URL(req.url).searchParams);
    } catch (error) {
      return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Invalid report criteria." }, { status: 400 });
    }
    const { account, item, from, toExclusive } = criteria;
    const headRows = account === null ? [] : await query<{
      Acc_Head_ID: number;
      Acc_Type_ID: number | null;
      First_Lvl: string | null;
      Second_Lvl: string | null;
      Third_Lvl: string | null;
      Forth_Lvl: string | null;
      Fifth_Lvl: string | null;
      Type_Name: string | null;
      Acc_Natuer: number | null;
    }>(
      `SELECT A.Acc_Head_ID, A.Acc_Type_ID, A.First_Lvl, A.Second_Lvl, A.Third_Lvl,
              A.Forth_Lvl, A.Fifth_Lvl, T.Type_Name, T.Acc_Natuer
       FROM Acc_Head A
       LEFT JOIN Acc_Type T ON A.Acc_Type_ID = T.Acc_Type_ID
       WHERE A.Acc_Head_ID = @account`,
      { account }
    );

    const head = headRows[0];
    if (account !== null && !head) {
      return NextResponse.json({ ok: false, error: "Account not found." }, { status: 404 });
    }

    const parts = head ? [
      head.First_Lvl,
      head.Second_Lvl,
      head.Third_Lvl,
      head.Forth_Lvl,
      head.Fifth_Lvl,
    ]
      .map((p) => (p ?? "").trim())
      .filter(Boolean) : [];
    const accountPath = head
      ? [natureName(head.Acc_Natuer), head.Type_Name ?? "Account", ...parts].join("/")
      : "All Account Heads";

    const cust = account === null ? [] : await query<{ Name: string | null; Address: string | null; Dist: string | null; Phone1: string | null; Phone2: string | null }>(
      `SELECT Name, Address, Dist, Phone1, Phone2 FROM Customer WHERE Acc_Cus_ID = @account`,
      { account }
    );
    const phones = [...new Set([cust[0]?.Phone1, cust[0]?.Phone2].map((phone) => phone?.trim()).filter(Boolean))];
    const customerLine = [cust[0]?.Address, cust[0]?.Dist, phones.length ? `Phone: ${phones.join(" / ")}` : ""].filter(Boolean).join(" , ");

    const opening = from ? await query<{ bal: number }>(
      `SELECT ISNULL(SUM(ISNULL(DR,0) - ISNULL(CR,0)), 0) AS bal
       FROM Ledger
       WHERE (@account IS NULL OR Acc_Head_ID = @account)
         AND Voucher_Date < @from
         AND (@item IS NULL OR Acc_Item_Sales_ID = @item) OPTION (RECOMPILE)`,
      { account, from, item }
    ) : [];

    const hasSeqNo = await ledgerHasSeqNo();
    const rows = await query<{
      Ledger_ID: number;
      Voucher_ID: string | null;
      Voucher_Date: string | null;
      Particular: string | null;
      DR: number | null;
      CR: number | null;
      Qty: number | null;
      Item_Rate: number | null;
      ItemName: string | null;
      ChequeNo: string | null;
    }>(
      `SELECT L.Ledger_ID, L.Voucher_ID, L.Voucher_Date, L.Particular,
              L.DR, L.CR, L.Qty, L.Item_Rate,
              I.S_Item_Name AS ItemName,
              ISNULL(CB.Cheque_No, DB.Cheque_No) AS ChequeNo
       FROM Ledger L
       LEFT JOIN Sales_Item I ON L.Acc_Item_Sales_ID = I.Acc_Item_Sales_ID
       OUTER APPLY (SELECT TOP 1 D.Cheque_No FROM Credit_Voucher_Bank_Detail D
                    WHERE D.BC_Voucher_ID = L.Voucher_ID AND D.Acc_Cr_ID = L.Acc_Head_ID) CB
       OUTER APPLY (SELECT TOP 1 D.Cheque_No FROM Debit_Voucher_Bank_Detail D
                    WHERE D.BD_Voucher_ID = L.Voucher_ID AND D.Acc_Dr_ID = L.Acc_Head_ID) DB
       WHERE (@account IS NULL OR L.Acc_Head_ID = @account)
         AND (@from IS NULL OR L.Voucher_Date >= @from)
         AND (@toExclusive IS NULL OR L.Voucher_Date < @toExclusive)
         AND (@item IS NULL OR L.Acc_Item_Sales_ID = @item)
       ORDER BY ${ledgerOrderBy(hasSeqNo, "ASC", "L")} OPTION (RECOMPILE)`,
      { account, from, toExclusive, item }
    );

    // Audit only vouchers visible in this report. Group each source once,
    // instead of running correlated ledger scans for every historical invoice.
    const voucherIds = [...new Set(rows.map((row) => row.Voucher_ID).filter((id): id is string => Boolean(id)))];
    const postingChecks: { invoiceId: string; expectedAmount: number; postedAmount: number; sourceLines: number; salePostingCount: number }[] = [];
    for (let offset = 0; offset < voucherIds.length; offset += 500) {
      const batch = voucherIds.slice(offset, offset + 500);
      const auditParams = Object.fromEntries(batch.map((id, index) => [`auditInvoice${index}`, id]));
      const checks = await query<(typeof postingChecks)[number]>(`
        WITH SelectedInvoices AS (
          SELECT S_Inv_ID, Acc_Cus_ID FROM Sales_Invoice
          WHERE S_Inv_ID IN (${batch.map((_, index) => `CONVERT(varchar(100), @auditInvoice${index})`).join(",")})
        ), SourceTotals AS (
          SELECT D.S_Inv_ID,
            SUM(ISNULL(D.Qty,0)*ISNULL(D.Sales_Price,0)-ISNULL(D.Product_Discount,0)) AS expectedAmount,
            COUNT(*) AS sourceLines
          FROM Sales_Invoice_detail D JOIN SelectedInvoices H ON H.S_Inv_ID=D.S_Inv_ID
          GROUP BY D.S_Inv_ID
        ), PostingTotals AS (
          SELECT L.Voucher_ID,
            SUM(CASE WHEN L.Acc_Head_ID=H.Acc_Cus_ID THEN ISNULL(L.DR,0)-ISNULL(L.CR,0) ELSE 0 END) AS postedAmount,
            SUM(CASE WHEN L.Acc_Head_ID<>H.Acc_Cus_ID AND ISNULL(L.CR,0)>0 THEN 1 ELSE 0 END) AS salePostingCount
          FROM Ledger L JOIN SelectedInvoices H ON H.S_Inv_ID=L.Voucher_ID
          GROUP BY L.Voucher_ID
        )
        SELECT H.S_Inv_ID AS invoiceId, D.expectedAmount, P.postedAmount, D.sourceLines, P.salePostingCount
        FROM SelectedInvoices H JOIN SourceTotals D ON D.S_Inv_ID=H.S_Inv_ID
        JOIN PostingTotals P ON P.Voucher_ID=H.S_Inv_ID`, auditParams);
      postingChecks.push(...checks);
    }
    const postingWarnings = postingChecks.filter((check) =>
      Number(check.postedAmount) - Number(check.expectedAmount) > 0.005 &&
      Number(check.salePostingCount) > Number(check.sourceLines)
    ).map((check) => ({
      invoiceId: check.invoiceId, expectedAmount: Number(check.expectedAmount),
      postedAmount: Number(check.postedAmount),
      extraAmount: Math.round((Number(check.postedAmount) - Number(check.expectedAmount)) * 100) / 100,
      sourceLines: Number(check.sourceLines), salePostingCount: Number(check.salePostingCount),
    }));

    return NextResponse.json({
      ok: true,
      accountPath,
      postingWarnings,
      customerLine,
      openingBalance: Number(opening[0]?.bal ?? 0),
      rows,
    });
  } catch (error) {
    return apiErrorResponse(error, 500);
  }
}
