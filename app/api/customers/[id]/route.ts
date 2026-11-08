import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, readSessionToken } from "@/lib/auth";
import { saveCustomerAccount } from "@/lib/customerAccounts";

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!readSessionToken((await cookies()).get(AUTH_COOKIE)?.value)) {
      return NextResponse.json({ ok: false, error: "Please log in again." }, { status: 401 });
    }
    const { id } = await params;
    const body = await req.json();
    const row = await saveCustomerAccount(body?.values, Number(id));
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    console.error("Customer update failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Customer could not be saved." }, { status: 400 });
  }
}
