import { NextResponse } from "next/server";
import { requireApiSession, apiErrorResponse } from "@/lib/apiAuth";
import { query } from "@/lib/db";
import { nextCashCreditNumber } from "@/lib/voucherNumber";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireApiSession();
    const rows = await query("SELECT CC_Voucher_ID AS voucherNo FROM Credit_Voucher_Cash ORDER BY Voucher_Date DESC, CC_Voucher_ID DESC");
    return NextResponse.json({ ok: true, voucherNo: nextCashCreditNumber(rows) });
  } catch (error) { return apiErrorResponse(error, 400); }
}
