import { requireApiSession, assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { assertTableAccess } from "@/lib/dataAccess";
import { NextResponse } from "next/server";
import { getTableMeta } from "@/lib/meta";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  try {
    const session = await requireApiSession();
    assertTableAccess(table, session, false);
    const meta = await getTableMeta(table);
    return NextResponse.json({ ok: true, meta });
  } catch (error) {
    return apiErrorResponse(error, 404);
  }
}
