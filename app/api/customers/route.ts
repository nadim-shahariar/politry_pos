import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, readSessionToken } from "@/lib/auth";
import { saveCustomerAccount } from "@/lib/customerAccounts";

export async function POST(req: Request) {
  try {
    if (!readSessionToken((await cookies()).get(AUTH_COOKIE)?.value)) {
      return NextResponse.json({ ok: false, error: "Please log in again." }, { status: 401 });
    }
    const body = await req.json();
    const row = await saveCustomerAccount(body?.values, undefined,
      body?.accountId === undefined ? undefined : Number(body.accountId));
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    console.error("Customer creation failed:", error);
    return NextResponse.json({ ok: false, error: error instanceof Error ? error.message : "Customer could not be saved." }, { status: 400 });
  }
}
