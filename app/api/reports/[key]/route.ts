import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { REPORTS } from "@/lib/reports";

export const dynamic = "force-dynamic";

function dateOrNull(value: string | null): Date | null {
  if (!value || !value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function likeOrNull(value: string | null): string | null {
  if (!value || !value.trim()) return null;
  return `%${value.trim()}%`;
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const { key } = await params;
  const def = REPORTS[key];
  if (!def) {
    return NextResponse.json({ ok: false, error: `Unknown report: ${key}` }, { status: 404 });
  }

  const url = new URL(req.url);
  const inputs = {
    from: dateOrNull(url.searchParams.get("from")),
    to: dateOrNull(url.searchParams.get("to")),
    zone: likeOrNull(url.searchParams.get("zone")),
    customer: likeOrNull(url.searchParams.get("customer")),
    supplier: likeOrNull(url.searchParams.get("supplier")),
    item: likeOrNull(url.searchParams.get("item")),
    employee: likeOrNull(url.searchParams.get("employee")),
  };

  try {
    const rows = await query(def.sql, inputs);
    return NextResponse.json({ ok: true, title: def.title, rows });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
