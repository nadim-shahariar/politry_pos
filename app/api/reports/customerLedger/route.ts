import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

function dateOrNull(value: string | null): Date | null {
  if (!value || !value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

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
  const url = new URL(req.url);
  const accountParam = url.searchParams.get("account");
  const account = accountParam ? Number(accountParam) : null;
  const from = dateOrNull(url.searchParams.get("from"));
  const to = dateOrNull(url.searchParams.get("to"));
  const item = url.searchParams.get("item");

  if (account !== null && (!Number.isFinite(account) || account <= 0)) {
    return NextResponse.json({ ok: false, error: "Invalid account." }, { status: 400 });
  }

  try {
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

    const cust = account === null ? [] : await query<{ Name: string | null; Address: string | null; Dist: string | null }>(
      `SELECT Name, Address, Dist FROM Customer WHERE Acc_Cus_ID = @account`,
      { account }
    );
    const customerLine = [cust[0]?.Address, cust[0]?.Dist].filter(Boolean).join(" , ") || "";

    const opening = await query<{ bal: number }>(
      `SELECT ISNULL(SUM(ISNULL(DR,0) - ISNULL(CR,0)), 0) AS bal
       FROM Ledger
       WHERE (@account IS NULL OR Acc_Head_ID = @account)
         AND (@from IS NULL OR Voucher_Date < @from)`,
      { account, from }
    );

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
         AND (@to IS NULL OR L.Voucher_Date <= @to)
         AND (@item IS NULL OR L.Acc_Item_Sales_ID = @item)
       ORDER BY L.Voucher_Date, L.Ledger_ID`,
      { account, from, to, item: item ? Number(item) : null }
    );

    return NextResponse.json({
      ok: true,
      accountPath,
      customerLine,
      openingBalance: Number(opening[0]?.bal ?? 0),
      rows,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
