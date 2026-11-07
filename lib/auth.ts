import { createHmac, timingSafeEqual } from "node:crypto";

export const AUTH_COOKIE = "accinv_session";

export type AuthSession = {
  userName: string;
  userType: string;
  employeeId: number;
  expiresAt: number;
};

function secret(): string {
  const value = process.env.AUTH_SECRET || process.env.DB_PASSWORD;
  if (!value) throw new Error("AUTH_SECRET or DB_PASSWORD is required for login sessions.");
  return value;
}

function signature(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken(session: AuthSession): string {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

export function readSessionToken(token: string | undefined): AuthSession | null {
  if (!token) return null;
  const [payload, suppliedSignature] = token.split(".");
  if (!payload || !suppliedSignature) return null;
  const expectedSignature = signature(payload);
  const expected = Buffer.from(expectedSignature);
  const supplied = Buffer.from(suppliedSignature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as AuthSession;
    return session.expiresAt > Date.now() ? session : null;
  } catch {
    return null;
  }
}
