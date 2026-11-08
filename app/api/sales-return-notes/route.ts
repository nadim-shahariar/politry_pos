import { NextResponse } from 'next/server';
import { requireApiSession, assertSameOrigin, apiErrorResponse } from '@/lib/apiAuth';
import { listReturnNotes, saveReturnNote, deleteReturnNote } from '@/lib/salesReturnNotes';
export const dynamic = 'force-dynamic';
export async function GET() {
  try { await requireApiSession(); return NextResponse.json({ok:true,rows:await listReturnNotes()}); }
  catch (error) { return apiErrorResponse(error,400); }
}
export async function POST(req: Request) {
  try { await requireApiSession(); assertSameOrigin(req); return NextResponse.json({ok:true,...await saveReturnNote(await req.json())}); }
  catch (error) { return apiErrorResponse(error,400); }
}
export async function DELETE(req: Request) {
  try { await requireApiSession(); assertSameOrigin(req); await deleteReturnNote((await req.json())?.id); return NextResponse.json({ok:true}); }
  catch (error) { return apiErrorResponse(error,400); }
}
