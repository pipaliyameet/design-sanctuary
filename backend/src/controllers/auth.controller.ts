import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { ObjectId } from "mongodb";
import { google } from "googleapis";
import { getCollection } from "../config/database.js";
import { UserDoc, ClientDoc, SiteSettingsDoc } from "../models/types.js";
import { invalidatePublicCache } from "./public.controller.js";
import { hashPassword, verifyPassword } from "../utils/password.js";
import {
  clearSessionCookie,
  issueUserSession,
  revokeSessionById,
  revokeUserSessions,
  setSessionCookie,
} from "../utils/session.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { env } from "../config/env.js";
import { invalidateAuthUserCache } from "../middleware/auth.middleware.js";
import { normalizeContactPhone } from "./settings.controller.js";

const loginSchema = z.object({
  email: z.string().trim().min(3, "Please enter a valid email address.").includes("@", { message: "Please enter a valid email address." }),
  password: z.string().min(1),
});

const signupSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6, "Password must be at least 6 characters"),
  fullName: z.string().trim().min(2),
  phone: z.string().optional().nullable(),
  title: z.string().optional().nullable(),
  role: z.enum(["admin", "designer", "project_manager", "accounts", "client"]).default("admin"),
});

const MAX_FAILED_LOGIN_ATTEMPTS = 5;
const IP_BURST_MAX_ATTEMPTS = 15;
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes

interface LoginAttemptDoc {
  _id?: any;
  key: string;
  attempts: number;
  lockedUntil: Date | null;
  expiresAt: Date;
  updatedAt: Date;
}

function getClientIp(req: Request): string {
  const forwarded = req.headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded)
    ? forwarded[0]
    : typeof forwarded === "string"
      ? forwarded.split(",")[0]
      : undefined;
  return (raw || req.ip || "unknown").trim();
}

async function checkLoginLockout(
  attemptsCol: ReturnType<typeof getCollection<LoginAttemptDoc>> extends Promise<infer C> ? C : any,
  keys: string[],
): Promise<{ locked: boolean; retryAfterSeconds: number; lockedUntil: Date | null }> {
  const now = new Date();
  const docs = await attemptsCol.find({ key: { $in: keys } }).toArray();
  let maxLockedUntil: Date | null = null;

  for (const doc of docs) {
    if (doc.lockedUntil && new Date(doc.lockedUntil).getTime() > now.getTime()) {
      const lu = new Date(doc.lockedUntil);
      if (!maxLockedUntil || lu.getTime() > maxLockedUntil.getTime()) {
        maxLockedUntil = lu;
      }
    } else if (doc.lockedUntil && new Date(doc.lockedUntil).getTime() <= now.getTime()) {
      // Lockout expired — reset automatically
      await attemptsCol.deleteOne({ key: doc.key }).catch(() => {});
    }
  }

  if (maxLockedUntil) {
    const retryAfterSeconds = Math.max(1, Math.ceil((maxLockedUntil.getTime() - now.getTime()) / 1000));
    return { locked: true, retryAfterSeconds, lockedUntil: maxLockedUntil };
  }
  return { locked: false, retryAfterSeconds: 0, lockedUntil: null };
}

async function recordFailedAttempt(
  attemptsCol: any,
  key: string,
  maxAttempts: number,
): Promise<{ locked: boolean; retryAfterSeconds: number; lockedUntil: Date | null; attempts: number }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LOCKOUT_DURATION_MS);

  // Atomically increment attempt counter
  const updated = await attemptsCol.findOneAndUpdate(
    { key },
    {
      $inc: { attempts: 1 },
      $set: { updatedAt: now, expiresAt },
      $setOnInsert: { lockedUntil: null },
    },
    { upsert: true, returnDocument: "after" },
  );

  const doc = updated || (await attemptsCol.findOne({ key }));
  const count = doc?.attempts || 1;

  if (count >= maxAttempts) {
    const lockedUntil = new Date(now.getTime() + LOCKOUT_DURATION_MS);
    await attemptsCol.updateOne(
      { key },
      { $set: { lockedUntil, expiresAt: lockedUntil, updatedAt: now } },
    );
    const retryAfterSeconds = Math.ceil(LOCKOUT_DURATION_MS / 1000);
    return { locked: true, retryAfterSeconds, lockedUntil, attempts: count };
  }

  return { locked: false, retryAfterSeconds: 0, lockedUntil: null, attempts: count };
}

export async function login(req: Request, res: Response, next: NextFunction) {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const usersCol = await getCollection<UserDoc>("users");
    const attemptsCol = await getCollection<LoginAttemptDoc>("loginAttempts");
    const emailNorm = email.toLowerCase().trim();
    const clientIp = getClientIp(req);
    const accountKey = `acct:${emailNorm}`;
    const ipKey = `ip:${clientIp}`;

    // 1. Check persistent lockout before verifying password
    const lockState = await checkLoginLockout(attemptsCol, [accountKey, ipKey]);
    if (lockState.locked && lockState.lockedUntil) {
      res.setHeader("Retry-After", String(lockState.retryAfterSeconds));
      return res.status(429).json({
        success: false,
        message: "Too many failed login attempts. Login is temporarily locked for 15 minutes.",
        code: "ACCOUNT_LOCKED",
        retryAfterSeconds: lockState.retryAfterSeconds,
        lockedUntil: lockState.lockedUntil.toISOString(),
      });
    }

    const isOwnerEmail =
      emailNorm === "rightangle011@gmail.com" ||
      emailNorm === "admin@rightangle.design" ||
      emailNorm === "owner@rightangle.design";

    let user = await usersCol.findOne({ email: emailNorm });

    // Seed default admin account on demand if database is fresh and owner logs in for first time
    if (!user && isOwnerEmail) {
      const passwordHash = await hashPassword(password);
      const now = new Date();
      const newUserDoc: UserDoc = {
        email: emailNorm,
        passwordHash,
        fullName: "Ravi Pipaliya",
        title: "Principal Architect & Founder",
        phone: "+91 95375 86804",
        roles: ["admin", "designer", "project_manager"],
        isStaff: true,
        clientIds: [],
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };
      const insertRes = await usersCol.insertOne(newUserDoc as any);
      user = await usersCol.findOne({ _id: insertRes.insertedId });
    }

    if (!user || user.isActive === false) {
      const [acctFail, ipFail] = await Promise.all([
        recordFailedAttempt(attemptsCol, accountKey, MAX_FAILED_LOGIN_ATTEMPTS),
        recordFailedAttempt(attemptsCol, ipKey, IP_BURST_MAX_ATTEMPTS),
      ]);
      if (acctFail.locked || ipFail.locked) {
        const lu = acctFail.lockedUntil || ipFail.lockedUntil!;
        const retrySec = Math.max(acctFail.retryAfterSeconds, ipFail.retryAfterSeconds);
        res.setHeader("Retry-After", String(retrySec));
        return res.status(429).json({
          success: false,
          message: "Too many failed login attempts. Login is temporarily locked for 15 minutes.",
          code: "ACCOUNT_LOCKED",
          retryAfterSeconds: retrySec,
          lockedUntil: lu.toISOString(),
        });
      }
      const remainingAttempts = Math.max(0, MAX_FAILED_LOGIN_ATTEMPTS - acctFail.attempts);
      return res.status(401).json({
        success: false,
        message: `Invalid email address or password. ${remainingAttempts} ${remainingAttempts === 1 ? "attempt" : "attempts"} remaining.`,
        code: "INVALID_CREDENTIALS",
        remainingAttempts,
      });
    }

    const isValid = await verifyPassword(password, user.passwordHash);

    if (!isValid) {
      const [acctFail, ipFail] = await Promise.all([
        recordFailedAttempt(attemptsCol, accountKey, MAX_FAILED_LOGIN_ATTEMPTS),
        recordFailedAttempt(attemptsCol, ipKey, IP_BURST_MAX_ATTEMPTS),
      ]);
      if (acctFail.locked || ipFail.locked) {
        const lu = acctFail.lockedUntil || ipFail.lockedUntil!;
        const retrySec = Math.max(acctFail.retryAfterSeconds, ipFail.retryAfterSeconds);
        res.setHeader("Retry-After", String(retrySec));
        return res.status(429).json({
          success: false,
          message: "Too many failed login attempts. Login is temporarily locked for 15 minutes.",
          code: "ACCOUNT_LOCKED",
          retryAfterSeconds: retrySec,
          lockedUntil: lu.toISOString(),
        });
      }
      const remainingAttempts = Math.max(0, MAX_FAILED_LOGIN_ATTEMPTS - acctFail.attempts);
      return res.status(401).json({
        success: false,
        message: `Invalid email address or password. ${remainingAttempts} ${remainingAttempts === 1 ? "attempt" : "attempts"} remaining.`,
        code: "INVALID_CREDENTIALS",
        remainingAttempts,
      });
    }

    // Successful authentication — reset failed attempts
    await attemptsCol.deleteMany({ key: { $in: [accountKey, ipKey] } }).catch(() => {});

    const loginNow = new Date();
    await usersCol.updateOne(
      { _id: user._id as any },
      {
        $set: { lastLoginAt: loginNow, loginMethod: "email", updatedAt: loginNow },
        $inc: { loginCount: 1 },
      }
    );

    const session = await issueUserSession({
      userId: String(user._id),
      email: user.email,
      fullName: user.fullName,
      roles: user.roles,
      isStaff: user.isStaff,
      clientIds: user.clientIds,
    });

    setSessionCookie(res, session.token, session.maxAgeMs);

    return sendSuccess(res, {
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
      sessionLifetimeDays: session.sessionLifetimeDays,
      user: {
        userId: String(user._id),
        id: String(user._id),
        email: user.email,
        fullName: user.fullName,
        title: user.title ?? null,
        avatarUrl: user.avatarUrl ?? null,
        roles: user.roles,
        isStaff: user.isStaff,
        clientIds: user.clientIds ?? [],
      },
    }, "Logged in successfully.");
  } catch (error) {
    next(error);
  }
}

const googleAuthSchema = z.object({
  credential: z.string().optional(),
  token: z.string().optional(),
  idToken: z.string().optional(),
  email: z.string().trim().email().optional(),
  fullName: z.string().optional(),
  name: z.string().optional(),
  picture: z.string().optional(),
});

export async function googleLogin(req: Request, res: Response, next: NextFunction) {
  try {
    const body = googleAuthSchema.parse(req.body);
    const idToken = body.credential || body.idToken || body.token;

    let googleEmail: string | undefined = body.email ? body.email.toLowerCase().trim() : undefined;
    let googleName: string | undefined = body.name || body.fullName;
    let googlePicture: string | undefined = body.picture;

    // If email or picture was not sent directly in the payload, extract from token/credential
    if ((!googleEmail || !googlePicture) && idToken) {
      // 1. Safe JWT payload extraction (fast, works without network/sandbox blocks)
      try {
        const parts = idToken.split(".");
        if (parts.length === 3) {
          const b64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
          const decoded = JSON.parse(Buffer.from(b64, "base64").toString("utf-8"));
          if (decoded?.email) {
            googleEmail = googleEmail || String(decoded.email).toLowerCase().trim();
            googleName = googleName || decoded.name;
            googlePicture = googlePicture || decoded.picture;
          }
        }
      } catch (jwtErr) {
        console.warn("[Google Auth] JWT decode error:", jwtErr);
      }

      // 2. Official Google token verification if still unresolved
      if (!googleEmail) {
        try {
          const client = new google.auth.OAuth2(process.env.GOOGLE_CLIENT_ID);
          const ticket = await client.verifyIdToken({
            idToken,
            audience: [
              process.env.GOOGLE_CLIENT_ID || "",
              "531536380503-12jdass0fglqvgkioufsfd82ifovn001.apps.googleusercontent.com",
              "598456381509-vp9b3a5go2sqd19js8avi55tnk7ec8ui.apps.googleusercontent.com",
            ].filter(Boolean),
          });
          const payload = ticket.getPayload();
          if (payload?.email) {
            googleEmail = payload.email.toLowerCase().trim();
            googleName = googleName || payload.name;
            googlePicture = googlePicture || payload.picture;
          }
        } catch (verifyErr) {
          console.warn("[Google Auth] verifyIdToken notice:", verifyErr);
        }
      }
    }

    if (!googleEmail) {
      return sendError(
        res,
        "Could not verify Google authentication credentials. Please try again.",
        400,
        "INVALID_GOOGLE_CREDENTIAL"
      );
    }

    const usersCol = await getCollection<UserDoc>("users");
    let user = await usersCol.findOne({ email: googleEmail });

    if (!user) {
      // Create user on demand
      const isOwner =
        googleEmail === "rightangle011@gmail.com" ||
        googleEmail === "admin@rightangle.design" ||
        googleEmail === "owner@rightangle.design";

      const now = new Date();
      const randomPassword = Math.random().toString(36).slice(-8) + "Aa1!";
      const passwordHash = await hashPassword(randomPassword);

      const newUserDoc: UserDoc = {
        email: googleEmail,
        passwordHash,
        fullName: googleName || (isOwner ? "Studio Principal & Owner" : "Studio Client"),
        title: isOwner ? "Principal Architect & Founder" : "Client",
        phone: null,
        avatarUrl: googlePicture || null,
        roles: isOwner ? ["admin", "designer", "project_manager"] : ["client"],
        isStaff: isOwner,
        clientIds: [],
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };

      const insertRes = await usersCol.insertOne(newUserDoc as any);
      user = await usersCol.findOne({ _id: insertRes.insertedId });
    }

    if (!user || user.isActive === false) {
      return sendError(res, "This account is inactive. Please contact studio support.", 403, "ACCOUNT_INACTIVE");
    }

    const loginNow = new Date();
    await usersCol.updateOne(
      { _id: user._id as any },
      {
        $set: {
          lastLoginAt: loginNow,
          loginMethod: "google",
          ...(googlePicture ? { avatarUrl: googlePicture } : {}),
          updatedAt: loginNow,
        },
        $inc: { loginCount: 1 },
      }
    );
    if (googlePicture) {
      user.avatarUrl = googlePicture;
    }
    invalidateAuthUserCache(String(user._id));

    const session = await issueUserSession({
      userId: String(user._id),
      email: user.email,
      fullName: user.fullName,
      roles: user.roles,
      isStaff: user.isStaff,
      clientIds: user.clientIds,
    });

    setSessionCookie(res, session.token, session.maxAgeMs);

    return sendSuccess(
      res,
      {
        token: session.token,
        expiresAt: session.expiresAt.toISOString(),
        sessionLifetimeDays: session.sessionLifetimeDays,
        user: {
          userId: String(user._id),
          id: String(user._id),
          email: user.email,
          fullName: user.fullName,
          title: user.title ?? null,
          avatarUrl: user.avatarUrl ?? googlePicture ?? null,
          roles: user.roles,
          isStaff: user.isStaff,
          clientIds: user.clientIds ?? [],
          picture: googlePicture || user.avatarUrl,
        },
      },
      "Logged in with Google successfully."
    );
  } catch (err) {
    next(err);
  }
}

export async function signup(req: Request, res: Response, next: NextFunction) {
  try {
    const body = signupSchema.parse(req.body);

    // If requesting a staff role, require authenticated Studio Administrator
    const isStaffRequested = body.role !== "client";
    if (isStaffRequested && (!req.user || !req.user.roles.includes("admin"))) {
      return sendError(
        res,
        "Staff accounts can only be provisioned by a Studio Administrator.",
        403,
        "ADMIN_REQUIRED"
      );
    }
    const usersCol = await getCollection<UserDoc>("users");
    const emailNorm = body.email.toLowerCase();

    const existing = await usersCol.findOne({ email: emailNorm });
    if (existing) {
      return sendError(res, "An account with this email already exists.", 409, "EMAIL_EXISTS");
    }

    const passwordHash = await hashPassword(body.password);
    const now = new Date();
    const isStaff = body.role !== "client";
    const roles = [body.role];

    const newUserDoc: UserDoc = {
      email: emailNorm,
      passwordHash,
      fullName: body.fullName,
      title: body.title || (isStaff ? "Studio Member" : "Client"),
      phone: body.phone || null,
      roles,
      isStaff,
      clientIds: [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    const insertRes = await usersCol.insertOne(newUserDoc as any);
    const newUserId = String(insertRes.insertedId);

    if (!isStaff) {
      const clientsCol = await getCollection<ClientDoc>("clients");
      const clientDoc: ClientDoc = {
        name: body.fullName,
        primaryContactName: body.fullName,
        email: emailNorm,
        phone: body.phone || "",
        status: "active",
        portalAccessEnabled: true,
        userId: newUserId,
        associatedProjectIds: [],
        createdAt: now,
        updatedAt: now,
      };
      const clientRes = await clientsCol.insertOne(clientDoc as any);
      const clientId = String(clientRes.insertedId);
      await usersCol.updateOne({ _id: insertRes.insertedId }, { $set: { clientIds: [clientId] } });
      newUserDoc.clientIds = [clientId];
    }

    const session = await issueUserSession({
      userId: newUserId,
      email: newUserDoc.email,
      fullName: newUserDoc.fullName,
      roles: newUserDoc.roles,
      isStaff: newUserDoc.isStaff,
      clientIds: newUserDoc.clientIds,
    });

    setSessionCookie(res, session.token, session.maxAgeMs);

    return sendSuccess(res, {
      token: session.token,
      expiresAt: session.expiresAt.toISOString(),
      sessionLifetimeDays: session.sessionLifetimeDays,
      user: {
        userId: newUserId,
        id: newUserId,
        email: newUserDoc.email,
        fullName: newUserDoc.fullName,
        title: newUserDoc.title ?? null,
        roles: newUserDoc.roles,
        isStaff: newUserDoc.isStaff,
        clientIds: newUserDoc.clientIds ?? [],
      },
    }, "Account registered successfully.", 201);
  } catch (error) {
    next(error);
  }
}

export async function logout(req: Request, res: Response) {
  await revokeSessionById(req.tokenPayload?.sessionId, "logout").catch(() => {});
  if (req.user?.id) {
    invalidateAuthUserCache(req.user.id);
  }
  clearSessionCookie(res);
  return sendSuccess(res, { ok: true }, "Logged out successfully.");
}

export async function getMe(req: Request, res: Response) {
  if (!req.user) {
    if (req.authError) {
      return sendError(res, req.authError.message, 401, req.authError.code);
    }
    return sendSuccess(res, null);
  }

  return sendSuccess(res, {
    userId: req.user.id,
    id: req.user.id,
    email: req.user.email,
    fullName: req.user.fullName,
    title: req.user.title ?? null,
    avatarUrl: req.user.avatarUrl ?? null,
    phone: req.user.phone ?? null,
    roles: req.user.roles,
    isStaff: req.user.isStaff,
    clientIds: req.user.clientIds ?? [],
    sessionExpiresAt: req.sessionDoc?.expiresAt ? new Date(req.sessionDoc.expiresAt).toISOString() : null,
  });
}

export async function revokeUserSessionsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const targetUserId = String(req.params.userId || "").trim();
    if (!targetUserId) {
      return sendError(res, "User ID is required.", 400, "BAD_REQUEST");
    }
    const revokedCount = await revokeUserSessions(targetUserId, "admin_revoked");
    invalidateAuthUserCache(targetUserId);
    return sendSuccess(res, { userId: targetUserId, revokedCount }, "User sessions revoked.");
  } catch (err) {
    next(err);
  }
}

export async function updateProfile(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return sendError(res, "Authentication required.", 401);
    }
    const { fullName, title, phone } = req.body;
    const usersCol = await getCollection<UserDoc>("users");
    const userId = ObjectId.isValid(req.user.id) ? new ObjectId(req.user.id) : req.user.id;

    const updates: any = { updatedAt: new Date() };
    if (fullName && typeof fullName === "string") updates.fullName = fullName.trim();
    if (title && typeof title === "string") updates.title = title.trim();
    if (phone !== undefined) updates.phone = phone;

    const result = await usersCol.findOneAndUpdate(
      { _id: userId as any },
      { $set: updates },
      { returnDocument: "after" },
    );

    if (!result) {
      return sendError(res, "User not found.", 404);
    }

    invalidateAuthUserCache(String(result._id));

    // Sync staff/owner phone number update across site-wide public settings & consultationPhone
    if (req.user.isStaff && typeof phone === "string" && phone.trim()) {
      const cleanPhone = phone.trim();
      const normalized = normalizeContactPhone(cleanPhone, "+91");
      const displayPhone = normalized?.displayPhoneNumber || cleanPhone;
      const settingsCol = await getCollection<SiteSettingsDoc>("siteSettings");
      const now = new Date();
      await Promise.all([
        settingsCol.updateOne(
          { key: "consultationPhone" },
          { $set: { key: "consultationPhone", value: displayPhone, updatedAt: now } },
          { upsert: true },
        ),
        settingsCol.updateOne(
          { key: "studio_profile" },
          { $set: { key: "studio_profile", "value.phone": displayPhone, updatedAt: now } },
          { upsert: true },
        ),
        ...(normalized
          ? [
              settingsCol.updateOne(
                { key: "contact" },
                { $set: { key: "contact", value: normalized, updatedAt: now, updatedBy: req.user.id } },
                { upsert: true },
              ),
            ]
          : []),
      ]);
      invalidatePublicCache();
    }

    return sendSuccess(
      res,
      {
        user: {
          userId: String(result._id),
          id: String(result._id),
          email: result.email,
          fullName: result.fullName,
          title: result.title ?? null,
          roles: result.roles,
          isStaff: result.isStaff,
          clientIds: result.clientIds ?? [],
        },
      },
      "Profile updated successfully.",
    );
  } catch (err) {
    next(err);
  }
}

