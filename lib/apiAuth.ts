import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { AUTH_COOKIE, readSessionToken, type AuthSession } from "./auth";

export class ApiAuthError extends Error {
  constructor(message: string, public readonly status = 401) {
    super(message);
    this.name = "ApiAuthError";
  }
}

export async function requireApiSession(admin = false): Promise<AuthSession> {
  const session = readSessionToken((await cookies()).get(AUTH_COOKIE)?.value);
  if (!session) throw new ApiAuthError("Please log in again.", 401);
  if (admin && session.userType !== "Administrator") {
    throw new ApiAuthError("Administrator access is required.", 403);
  }
  return session;
}

/** Browser writes must originate from this application, including behind HTTPS proxies. */
export function assertSameOrigin(req: Request): void {
  if (req.headers.get("sec-fetch-site") === "cross-site") {
    throw new ApiAuthError("Cross-site requests are not allowed.", 403);
  }
  const origin = req.headers.get("origin");
  if (!origin) return; // Non-browser API clients do not send Origin; they still need a session.
  let parsed: URL;
  try { parsed = new URL(origin); } catch { throw new ApiAuthError("Invalid request origin.", 403); }
  const requestHost = req.headers.get("host") || new URL(req.url).host;
  if (!["http:", "https:"].includes(parsed.protocol) || parsed.host !== requestHost) {
    throw new ApiAuthError("Cross-site requests are not allowed.", 403);
  }
}

export function apiErrorResponse(error: unknown, fallbackStatus = 400): NextResponse {
  return NextResponse.json(
    { ok: false, error: error instanceof Error ? error.message : "Request failed." },
    { status: error instanceof ApiAuthError ? error.status : fallbackStatus }
  );
}
