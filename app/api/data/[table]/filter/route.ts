import { requireApiSession, assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { assertTableAccess } from "@/lib/dataAccess";
import { NextResponse } from "next/server";
import { execute } from "@/lib/db";
import { ident, isValidIdentifier } from "@/lib/sql";

export const dynamic = "force-dynamic";

/** Deletes all rows in a table matching a single column equality. */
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
    const column: string = body?.column;
    const value = body?.value;
    if (!column || !isValidIdentifier(column)) {
      return NextResponse.json({ ok: false, error: "Invalid column" }, { status: 400 });
    }
    if (value === undefined || value === null) {
      return NextResponse.json({ ok: false, error: "value is required" }, { status: 400 });
    }
    const res = await execute(
      `DELETE FROM ${ident(table)} WHERE ${ident(column)} = @val`,
      { val: value }
    );
    return NextResponse.json({ ok: true, affected: res.rowsAffected?.[0] ?? 0 });
  } catch (error) {
    return apiErrorResponse(error, 400);
  }
}
