import { NextResponse } from "next/server";
import { getTableMeta } from "@/lib/meta";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  try {
    const meta = await getTableMeta(table);
    return NextResponse.json({ ok: true, meta });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 404 });
  }
}
