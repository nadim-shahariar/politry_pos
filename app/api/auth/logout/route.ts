import { NextResponse } from "next/server";
import { assertSameOrigin, apiErrorResponse } from "@/lib/apiAuth";
import { AUTH_COOKIE } from "@/lib/auth";

export async function POST(req: Request) {
  try { assertSameOrigin(req); } catch (error) { return apiErrorResponse(error); }
  const response = NextResponse.json({ ok: true });
  response.cookies.set(AUTH_COOKIE, "", { httpOnly: true, path: "/", maxAge: 0 });
  return response;
}
