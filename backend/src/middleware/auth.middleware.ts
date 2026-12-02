import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { verifyToken, TokenPayload } from "../utils/jwt.js";
import { getCollection } from "../config/database.js";
import { UserDoc } from "../models/types.js";
import { env } from "../config/env.js";
import { clearSessionCookie, validateSessionRecord } from "../utils/session.js";

declare global {
  namespace Express {
    interface Request {
      user?: UserDoc & { id: string };
      tokenPayload?: TokenPayload;
      authError?: { code: string; message: string };
      sessionDoc?: { sessionId: string; expiresAt: Date };
    }
  }
}

const AUTH_USER_CACHE_TTL_MS = 15_000;
const authUserCache = new Map<string, { user: UserDoc & { id: string }; expiresAt: number }>();

export function invalidateAuthUserCache(userId?: string) {
  if (!userId) {
    authUserCache.clear();
    return;
  }
  authUserCache.delete(String(userId));
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    let token = req.cookies?.[env.COOKIE_NAME];

    if (!token) {
      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.substring(7);
      }
    }

    if (!token) {
      return next();
    }

    const payload = verifyToken(token);
    if (!payload || !payload.userId) {
      clearSessionCookie(res);
      req.authError = {
        code: "SESSION_EXPIRED",
        message: "Your session has expired. Please log in again.",
      };
      return next();
    }

    req.tokenPayload = payload;

    const cacheKey = String(payload.userId);
    const cached = authUserCache.get(cacheKey);
    let resolvedUser: (UserDoc & { id: string }) | null =
      cached && cached.expiresAt > Date.now() ? cached.user : null;

    if (!resolvedUser) {
      try {
        const usersCol = await getCollection<UserDoc>("users");
        let query: any = { email: payload.email.toLowerCase() };
        if (ObjectId.isValid(payload.userId)) {
          query = { $or: [{ _id: new ObjectId(payload.userId) }, { email: payload.email.toLowerCase() }] };
        }

        const userDoc = await usersCol.findOne(query);
        if (userDoc && userDoc.isActive !== false) {
          resolvedUser = {
            ...userDoc,
            id: String(userDoc._id),
          };
          authUserCache.set(cacheKey, {
            user: resolvedUser,
            expiresAt: Date.now() + AUTH_USER_CACHE_TTL_MS,
          });
        } else {
          authUserCache.delete(cacheKey);
        }
      } catch (dbErr) {
        console.warn("[Auth Middleware] Database lookup error:", dbErr);
        return next();
      }
    }

    if (!resolvedUser) {
      clearSessionCookie(res);
      req.authError = {
        code: "SESSION_EXPIRED",
        message: "Your session has expired. Please log in again.",
      };
      return next();
    }

    const validation = await validateSessionRecord(payload.sessionId, {
      userId: resolvedUser.id,
      roles: resolvedUser.roles,
      isStaff: resolvedUser.isStaff,
    });

    if (!validation.valid) {
      clearSessionCookie(res);
      authUserCache.delete(cacheKey);
      req.authError = {
        code: "SESSION_EXPIRED",
        message: "Your session has expired. Please log in again.",
      };
      return next();
    }

    req.user = resolvedUser;
    req.sessionDoc = {
      sessionId: validation.session.sessionId,
      expiresAt: validation.session.expiresAt,
    };
    return next();
  } catch (err) {
    console.error("[Auth Middleware] Error verifying token:", err);
    return next();
  }
}
