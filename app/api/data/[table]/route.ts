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
  const filterCol = url.searchParams.get("filterCol");
  const filterVal = url.searchParams.get("filterVal");

  try {
    const rows = await listRows(table, {
      search,
      searchOn,
      orderBy,
      orderDir,
      top,
      filter: filterCol && filterVal !== null ? { column: filterCol, value: filterVal } : undefined,
    });
    return NextResponse.json({ ok: true, rows });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ table: string }> }
) {
  const { table } = await params;
  try {
    const body = await req.json();
    const row = await insertRow(table, body?.values ?? {});
    return NextResponse.json({ ok: true, row });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
