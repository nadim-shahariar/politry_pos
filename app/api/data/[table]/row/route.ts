import { requireApiSession, assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { assertTableAccess, validateSetupTableEntry } from "@/lib/dataAccess";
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
    const session = await requireApiSession();
    assertTableAccess(table, session, false);
    const keys = keysRaw ? JSON.parse(keysRaw) : {};
    const row = await getRow(table, keys);
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    return apiErrorResponse(error, 400);
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  try {
    const session = await requireApiSession();
    assertSameOrigin(req);
    assertTableAccess(table, session, true);
    const body = await req.json();
    validateSetupTableEntry(table, body?.values ?? {}, true);
    const row = await updateRow(table, body?.keys ?? {}, body?.values ?? {});
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    return apiErrorResponse(error, 400);
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  try {
    const session = await requireApiSession();
    assertSameOrigin(req);
    assertTableAccess(table, session, true);
    const body = await req.json().catch(() => ({}));
    const keys = body?.keys ?? {};
    const affected = await deleteRow(table, keys);
    return NextResponse.json({ ok: true, affected });
  } catch (error) {
    return apiErrorResponse(error, 400);
  }
}
