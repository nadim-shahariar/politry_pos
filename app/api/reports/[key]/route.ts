import { requireApiSession, apiErrorResponse } from "@/lib/apiAuth";
import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { parseLedgerCriteria } from "@/lib/ledgerCriteria";
import { REPORTS } from "@/lib/reports";

export const dynamic = "force-dynamic";

function likeOrNull(value: string | null): string | null {
  if (!value || !value.trim()) return null;
  return `%${value.trim()}%`;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  try {
    await requireApiSession();
    const { key } = await params;
    const def = Object.hasOwn(REPORTS, key) ? REPORTS[key] : undefined;
    if (!def) {
      return NextResponse.json({ ok: false, error: `Unknown report: ${key}` }, { status: 404 });
    }
    const url = new URL(req.url);
    const { from, toExclusive } = parseLedgerCriteria(new URLSearchParams({
      from: url.searchParams.get("from") ?? "",
      to: url.searchParams.get("to") ?? "",
    }));
    const inputs = {
      from,
      to: toExclusive,
      zone: likeOrNull(url.searchParams.get("zone")),
      customer: likeOrNull(url.searchParams.get("customer")),
      supplier: likeOrNull(url.searchParams.get("supplier")),
      item: likeOrNull(url.searchParams.get("item")),
      employee: likeOrNull(url.searchParams.get("employee")),
    };
    const rows = await query(def.sql, inputs);
    return NextResponse.json({ ok: true, title: def.title, rows });
  } catch (error) {
    return apiErrorResponse(error, 400);
  }
}
