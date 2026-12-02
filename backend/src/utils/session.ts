import crypto from "crypto";
import type { CookieOptions, Response } from "express";
import { getCollection } from "../config/database.js";
import { env } from "../config/env.js";
import { AppRole, SessionDoc } from "../models/types.js";
import { signToken } from "./jwt.js";

export const CLIENT_SESSION_DAYS = 7;
export const ADMIN_SESSION_DAYS = 15;
export const CLIENT_SESSION_MS = CLIENT_SESSION_DAYS * 24 * 60 * 60 * 1000;
export const ADMIN_SESSION_MS = ADMIN_SESSION_DAYS * 24 * 60 * 60 * 1000;

export function isAdminAccount(user: { isStaff?: boolean; roles?: AppRole[] }): boolean {
  return Boolean(user.isStaff || user.roles?.includes("admin"));
}

/**
 * Determine exact session lifetime strictly from the authenticated account's backend role.
 * Normal client/user: 7 days. Admin/staff: 15 days.
 */
export function getSessionLifetimeDays(user: { isStaff?: boolean; roles?: AppRole[] }): number {
  return isAdminAccount(user) ? ADMIN_SESSION_DAYS : CLIENT_SESSION_DAYS;
}

export function getSessionDurationMs(user: { isStaff?: boolean; roles?: AppRole[] }): number {
  return isAdminAccount(user) ? ADMIN_SESSION_MS : CLIENT_SESSION_MS;
}

export function getSessionCookieOptions(maxAgeMs?: number): CookieOptions {
  const isProd = env.NODE_ENV === "production";
  const opts: CookieOptions = {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
  };
  if (typeof maxAgeMs === "number") {
    opts.maxAge = maxAgeMs;
  }
  return opts;
}

export function setSessionCookie(res: Response, token: string, maxAgeMs: number): void {
  res.cookie(env.COOKIE_NAME, token, getSessionCookieOptions(maxAgeMs));
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(env.COOKIE_NAME, getSessionCookieOptions());
}

export interface IssuedSession {
  token: string;
  sessionId: string;
  expiresAt: Date;
  sessionLifetimeDays: number;
  maxAgeMs: number;
}

export async function issueUserSession(
  user: {
    userId: string;
    email: string;
    fullName: string;
    roles: AppRole[];
    isStaff: boolean;
    clientIds?: string[];
  },
  now: Date = new Date(),
): Promise<IssuedSession> {
  const sessionLifetimeDays = getSessionLifetimeDays(user);
  const maxAgeMs = getSessionDurationMs(user);
  const expiresAt = new Date(now.getTime() + maxAgeMs);
  const sessionId = crypto.randomUUID();

  const sessionsCol = await getCollection<SessionDoc>("sessions");
  await sessionsCol.insertOne({
    sessionId,
    userId: user.userId,
    email: user.email,
    rolesSnapshot: [...user.roles],
    isStaffSnapshot: Boolean(user.isStaff),
    createdAt: now,
    expiresAt,
    revokedAt: null,
    revokedReason: null,
    lastVerifiedAt: now,
  });

  const expiresInSeconds = Math.floor(maxAgeMs / 1000);
  const token = signToken(
    {
      userId: user.userId,
      email: user.email,
      fullName: user.fullName,
      roles: user.roles,
      isStaff: user.isStaff,
      clientIds: user.clientIds,
      sessionId,
    },
    expiresInSeconds,
  );

  return {
    token,
    sessionId,
    expiresAt,
    sessionLifetimeDays,
    maxAgeMs,
  };
}

export function rolesMatch(a: AppRole[] = [], b: AppRole[] = []): boolean {
  if (a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((val, idx) => val === sortedB[idx]);
}

export type SessionValidationResult =
  | { valid: true; session: SessionDoc }
  | { valid: false; reason: "missing_session" | "revoked" | "expired" | "role_changed" };

export async function validateSessionRecord(
  sessionId: string | undefined,
  user: { userId: string; roles: AppRole[]; isStaff: boolean },
  now: Date = new Date(),
): Promise<SessionValidationResult> {
  if (!sessionId) {
    return { valid: false, reason: "missing_session" };
  }

  const sessionsCol = await getCollection<SessionDoc>("sessions");
  const session = await sessionsCol.findOne({ sessionId, userId: user.userId });
  if (!session) {
    return { valid: false, reason: "missing_session" };
  }

  if (session.revokedAt) {
    return { valid: false, reason: "revoked" };
  }

  const expiresAtMs = new Date(session.expiresAt).getTime();
  if (!Number.isFinite(expiresAtMs) || now.getTime() >= expiresAtMs) {
    return { valid: false, reason: "expired" };
  }

  if (
    Boolean(session.isStaffSnapshot) !== Boolean(user.isStaff) ||
    !rolesMatch(session.rolesSnapshot, user.roles)
  ) {
    return { valid: false, reason: "role_changed" };
  }

  return { valid: true, session };
}

export async function revokeSessionById(
  sessionId: string | undefined,
  reason: string = "logout",
  now: Date = new Date(),
): Promise<number> {
  if (!sessionId) return 0;
  const sessionsCol = await getCollection<SessionDoc>("sessions");
  const result = await sessionsCol.updateOne(
    { sessionId, revokedAt: null },
    { $set: { revokedAt: now, revokedReason: reason } },
  );
  return result.modifiedCount ?? 0;
}

export async function revokeUserSessions(
  userId: string,
  reason: string = "admin_revoked",
  now: Date = new Date(),
): Promise<number> {
  const sessionsCol = await getCollection<SessionDoc>("sessions");
  const result = await sessionsCol.updateMany(
    { userId, revokedAt: null },
    { $set: { revokedAt: now, revokedReason: reason } },
  );
  return result.modifiedCount ?? 0;
}
