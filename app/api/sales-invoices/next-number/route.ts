import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db";

export const dynamic = "force-dynamic";

type NextNumberRow = {
  next_sequence: number | null;
  next_manual: number | null;
};

export async function GET(req: Request) {
  const rawDate = new URL(req.url).searchParams.get("date") ?? "";
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(rawDate);
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const month = match ? Number(match[2]) : now.getMonth() + 1;
  const prefix = `SI${String(year).slice(-2)}-${String(month).padStart(2, "0")}-`;

  try {
    const row = await queryOne<NextNumberRow>(
      `SELECT
         ISNULL(MAX(CASE
           WHEN ISNUMERIC(SUBSTRING(S_Inv_ID, LEN(@prefix) + 1, 30)) = 1
           THEN CONVERT(int, SUBSTRING(S_Inv_ID, LEN(@prefix) + 1, 30))
           ELSE 0
         END), 0) + 1 AS next_sequence,
         (SELECT ISNULL(MAX(CASE
           WHEN ISNUMERIC(AllInvoices.S_Inv_No_Manual) = 1
           THEN CONVERT(bigint, AllInvoices.S_Inv_No_Manual)
           ELSE 0
         END), 0) + 1 FROM Sales_Invoice AS AllInvoices) AS next_manual
       FROM Sales_Invoice
       WHERE S_Inv_ID LIKE @pattern`,
      { prefix, pattern: `${prefix}%` }
    );
    const sequence = Number(row?.next_sequence ?? 1);
    const manual = Number(row?.next_manual ?? 1);
    return NextResponse.json({
      ok: true,
      invoiceId: `${prefix}${String(sequence).padStart(4, "0")}`,
      manualNo: String(manual),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}