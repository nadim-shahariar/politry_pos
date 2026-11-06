import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { CHARTS } from "@/lib/charts";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ key: string }> }
) {
  const { key } = await params;
  const def = CHARTS[key];
  if (!def) {
    return NextResponse.json({ ok: false, error: `Unknown chart: ${key}` }, { status: 404 });
  }
  try {
    const rows = await query(def.sql);
    return NextResponse.json({
      ok: true,
      title: def.title,
      xLabel: def.xLabel,
      yLabel: def.yLabel,
      series: def.series,
      rows,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
