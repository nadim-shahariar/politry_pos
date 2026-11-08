import { NextResponse } from "next/server";
import { requireApiSession, assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { saveCustomerAccount } from "@/lib/customerAccounts";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireApiSession();
    assertSameOrigin(req);
    const { id } = await params;
    const body = await req.json();
    const row = await saveCustomerAccount(body?.values, Number(id));
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    console.error("Customer update failed:", error);
    return apiErrorResponse(error);
  }
}
