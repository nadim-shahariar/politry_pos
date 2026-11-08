import { requireApiSession, apiErrorResponse } from "@/lib/apiAuth";
import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireApiSession(true);
    const rows = await query<{ v: string; db: string }>(
      "SELECT @@VERSION AS v, DB_NAME() AS db"
    );
    return NextResponse.json({ ok: true, server: rows[0]?.v, database: rows[0]?.db });
  } catch (error) {
    return apiErrorResponse(error, 500);
  }
}
