import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const rows = await query<{ v: string; db: string }>(
      "SELECT @@VERSION AS v, DB_NAME() AS db"
    );
    return NextResponse.json({ ok: true, server: rows[0]?.v, database: rows[0]?.db });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
