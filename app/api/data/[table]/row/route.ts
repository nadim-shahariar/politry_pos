import { NextResponse } from "next/server";
import { deleteRow, getRow, updateRow } from "@/lib/crud";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  const url = new URL(req.url);
  const keysRaw = url.searchParams.get("keys");
  try {
    const keys = keysRaw ? JSON.parse(keysRaw) : {};
    const row = await getRow(table, keys);
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  try {
    const body = await req.json();
    const row = await updateRow(table, body?.keys ?? {}, body?.values ?? {});
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  try {
    const body = await req.json().catch(() => ({}));
    const keys = body?.keys ?? {};
    const affected = await deleteRow(table, keys);
    return NextResponse.json({ ok: true, affected });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
