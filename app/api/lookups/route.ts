import { NextResponse } from "next/server";
import { isKnownLookup, resolveLookup } from "@/lib/lookups";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const kind = url.searchParams.get("kind");
  const q = url.searchParams.get("q") ?? undefined;
  const limit = Number(url.searchParams.get("limit") ?? 2000);

  try {
    if (!kind) {
      return NextResponse.json({ ok: false, error: "kind is required" }, { status: 400 });
    }
    if (!isKnownLookup(kind)) {
      return NextResponse.json({ ok: false, error: `Unknown lookup: ${kind}` }, { status: 404 });
    }
    const items = await resolveLookup(kind, q, limit);
    return NextResponse.json({ ok: true, items });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
