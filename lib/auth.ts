import { createHmac, timingSafeEqual } from "node:crypto";

export const AUTH_COOKIE = "accinv_session";
export const SESSION_DURATION_SECONDS = 12 * 60 * 60;

export type AuthSession = {
  userName: string;
  userType: string;
  employeeId: number;
  expiresAt: number;
};

function secret(): string {
  const value = process.env.AUTH_SECRET;
  if (!value || value.length < 32) throw new Error("AUTH_SECRET must contain at least 32 characters.");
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
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [payload, suppliedSignature] = parts;
    if (!payload || !suppliedSignature) return null;
    const expected = Buffer.from(signature(payload));
    const supplied = Buffer.from(suppliedSignature);
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as AuthSession;
    const now = Date.now();
    if (typeof session.userName !== "string" || !session.userName.trim() ||
        typeof session.userType !== "string" || !session.userType.trim() ||
        !Number.isSafeInteger(session.employeeId) || session.employeeId <= 0 ||
        !Number.isFinite(session.expiresAt) || session.expiresAt <= now ||
        session.expiresAt > now + SESSION_DURATION_SECONDS * 1000) return null;
    return session;
  } catch {
    return null;
  }
}
