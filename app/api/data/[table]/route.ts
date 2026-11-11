import { requireApiSession, assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { assertTableAccess, validateSetupTableEntry } from "@/lib/dataAccess";
import { NextResponse } from "next/server";
import { insertRow, listRows } from "@/lib/crud";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  const url = new URL(req.url);
  const search = url.searchParams.get("search") ?? undefined;
  const top = Number(url.searchParams.get("top") ?? 500);
  const searchOn = url.searchParams.get("searchOn")?.split(",").filter(Boolean);
  const orderBy = url.searchParams.get("orderBy") ?? undefined;
  const orderDir = url.searchParams.get("orderDir") === "desc" ? "desc" : "asc";
  const dateCol = url.searchParams.get("dateCol");
  const date = url.searchParams.get("date");
  const filterCol = url.searchParams.get("filterCol");
  const filterVal = url.searchParams.get("filterVal");

  try {
    const session = await requireApiSession();
    assertTableAccess(table, session, false);
    if ((dateCol === null) !== (date === null)) throw new Error("Select a date and date column together.");
    const pageSizeRaw = url.searchParams.get("pageSize");
    const pageSize = pageSizeRaw === null ? null : Number(pageSizeRaw);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    if (!Number.isSafeInteger(offset) || offset < 0 ||
      (pageSize !== null && (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 200))) {
      throw new Error("Invalid pagination parameters.");
    }
    const rows = await listRows(table, {
      dateFilter: dateCol !== null && date !== null ? { column: dateCol, date } : undefined,
      search,
      searchOn,
      orderBy,
      orderDir,
      top: pageSize !== null ? pageSize + 1 : top,
      offset,
      filter: filterCol && filterVal !== null ? { column: filterCol, value: filterVal } : undefined,
    });
    return NextResponse.json({ ok: true, rows: pageSize !== null ? rows.slice(0, pageSize) : rows,
      ...(pageSize !== null ? { hasMore: rows.length > pageSize } : {}) });
  } catch (error) {
    return apiErrorResponse(error, 400);
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  try {
    const session = await requireApiSession();
    assertSameOrigin(req);
    assertTableAccess(table, session, true);
    const body = await req.json();
    validateSetupTableEntry(table, body?.values ?? {}, false);
    const row = await insertRow(table, body?.values ?? {});
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    return apiErrorResponse(error, 400);
  }
}
