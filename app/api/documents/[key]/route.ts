import { NextResponse } from "next/server";
import { requireApiSession, assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { saveDocument, deleteDocument } from "@/lib/documentTransactions";

type Context = { params: Promise<{ key: string }> };

export async function POST(req: Request, { params }: Context) {
  try {
    await requireApiSession();
    assertSameOrigin(req);
    const { key } = await params;
    const saved = await saveDocument(key, await req.json());
    return NextResponse.json({ ok: true, ...saved });
  } catch (error) {
    console.error("Document save failed:", error);
    return apiErrorResponse(error, 400);
  }
}

export async function DELETE(req: Request, { params }: Context) {
  try {
    await requireApiSession();
    assertSameOrigin(req);
    const { key } = await params;
    const body = await req.json();
    await deleteDocument(key, body?.key);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Document delete failed:", error);
    return apiErrorResponse(error, 400);
  }
}
