import { NextResponse } from "next/server";
import { requireApiSession, assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { saveCustomerAccount } from "@/lib/customerAccounts";

export async function POST(req: Request) {
  try {
    await requireApiSession();
    assertSameOrigin(req);
    const body = await req.json();
    const row = await saveCustomerAccount(body?.values, undefined,
      body?.accountId === undefined ? undefined : Number(body.accountId));
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    console.error("Customer creation failed:", error);
    return apiErrorResponse(error);
  }
}
