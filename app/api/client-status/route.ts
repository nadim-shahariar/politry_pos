import { NextResponse } from 'next/server';
export const dynamic = 'force-dynamic';
/** Lightweight local-launcher readiness check; no database or account data. */
export async function GET() {
  return NextResponse.json({ app: 'mmali-poultry', ready: true, mode: process.env.NODE_ENV, localClient: process.env.LOCAL_CLIENT_MODE === "1", lanClient: process.env.LAN_CLIENT_MODE === "1" });
}
