import assert from "node:assert/strict";
import {
  ADMIN_SESSION_DAYS,
  ADMIN_SESSION_MS,
  CLIENT_SESSION_DAYS,
  CLIENT_SESSION_MS,
  getSessionDurationMs,
  getSessionLifetimeDays,
  issueUserSession,
  revokeSessionById,
  revokeUserSessions,
  validateSessionRecord,
} from "../dist/src/utils/session.js";
import { verifyToken } from "../dist/src/utils/jwt.js";
import { authenticate, invalidateAuthUserCache } from "../dist/src/middleware/auth.middleware.js";
import { requireAuth, requireAdmin } from "../dist/src/middleware/role.middleware.js";
import { getMe, logout } from "../dist/src/controllers/auth.controller.js";
import { getCollection } from "../dist/src/config/database.js";

function mockRes() {
  const cookies = {};
  const cleared = [];
  let statusCode = 200;
  let body = null;
  return {
    cookies,
    cleared,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
    cookie(name, val, opts) {
      cookies[name] = { val, opts };
    },
    clearCookie(name, opts) {
      cleared.push({ name, opts });
      delete cookies[name];
    },
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };
}

async function runTests() {
  const usersCol = await getCollection("users");
  const sessionsCol = await getCollection("sessions");

  const clientUser = {
    _id: "usr_test_client_1",
    email: "client.test@example.com",
    passwordHash: "hash",
    fullName: "Test Client",
    roles: ["client"],
    isStaff: false,
    isActive: true,
    clientIds: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const adminUser = {
    _id: "usr_test_admin_1",
    email: "admin.test@example.com",
    passwordHash: "hash",
    fullName: "Test Admin",
    roles: ["admin"],
    isStaff: true,
    isActive: true,
    clientIds: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  await usersCol.insertOne(clientUser);
  await usersCol.insertOne(adminUser);

  const t0 = new Date("2026-01-01T00:00:00.000Z");

  // 1. Role-based lifetime calculation (client = 7d, admin = 15d)
  assert.equal(getSessionLifetimeDays(clientUser), CLIENT_SESSION_DAYS);
  assert.equal(getSessionDurationMs(clientUser), CLIENT_SESSION_MS);
  assert.equal(getSessionLifetimeDays(adminUser), ADMIN_SESSION_DAYS);
  assert.equal(getSessionDurationMs(adminUser), ADMIN_SESSION_MS);

  // 2. Client session creation & persistence
  const clientSession = await issueUserSession(
    {
      userId: clientUser._id,
      email: clientUser.email,
      fullName: clientUser.fullName,
      roles: clientUser.roles,
      isStaff: clientUser.isStaff,
    },
    t0,
  );
  assert.equal(clientSession.sessionLifetimeDays, 7);
  assert.equal(clientSession.expiresAt.getTime() - t0.getTime(), CLIENT_SESSION_MS);
  const clientPayload = verifyToken(clientSession.token);
  assert.equal(clientPayload.sessionId, clientSession.sessionId);

  // 3. Admin session creation & persistence
  const adminSession = await issueUserSession(
    {
      userId: adminUser._id,
      email: adminUser.email,
      fullName: adminUser.fullName,
      roles: adminUser.roles,
      isStaff: adminUser.isStaff,
    },
    t0,
  );
  assert.equal(adminSession.sessionLifetimeDays, 15);
  assert.equal(adminSession.expiresAt.getTime() - t0.getTime(), ADMIN_SESSION_MS);

  // 4. Client session valid at 6 days 23 hours, expired at 7 days + 1 second
  const before7d = new Date(t0.getTime() + CLIENT_SESSION_MS - 1000);
  const after7d = new Date(t0.getTime() + CLIENT_SESSION_MS + 1000);
  assert.equal((await validateSessionRecord(clientSession.sessionId, { userId: clientUser._id, roles: clientUser.roles, isStaff: false }, before7d)).valid, true);
  const clientExpiredRes = await validateSessionRecord(clientSession.sessionId, { userId: clientUser._id, roles: clientUser.roles, isStaff: false }, after7d);
  assert.equal(clientExpiredRes.valid, false);
  assert.equal(clientExpiredRes.reason, "expired");

  // 5. Admin session valid at 14 days 23 hours, expired at 15 days + 1 second
  const before15d = new Date(t0.getTime() + ADMIN_SESSION_MS - 1000);
  const after15d = new Date(t0.getTime() + ADMIN_SESSION_MS + 1000);
  assert.equal((await validateSessionRecord(adminSession.sessionId, { userId: adminUser._id, roles: adminUser.roles, isStaff: true }, before15d)).valid, true);
  const adminExpiredRes = await validateSessionRecord(adminSession.sessionId, { userId: adminUser._id, roles: adminUser.roles, isStaff: true }, after15d);
  assert.equal(adminExpiredRes.valid, false);
  assert.equal(adminExpiredRes.reason, "expired");

  // 6. Live middleware + getMe + requireAuth with active session
  const activeClient = await issueUserSession({
    userId: clientUser._id,
    email: clientUser.email,
    fullName: clientUser.fullName,
    roles: clientUser.roles,
    isStaff: clientUser.isStaff,
  });
  const req1 = { cookies: { studio_auth_token: activeClient.token }, headers: {} };
  const res1 = mockRes();
  await authenticate(req1, res1, () => {});
  assert.equal(req1.user.email, clientUser.email);
  await getMe(req1, res1);
  assert.equal(res1.statusCode, 200);
  assert.equal(res1.body.data.email, clientUser.email);

  // 7. Manual logout revokes session in DB so old token is immediately rejected
  await logout(req1, res1);
  assert.ok(res1.cleared.some((c) => c.name === "studio_auth_token"));

  const reqAfterLogout = { cookies: { studio_auth_token: activeClient.token }, headers: {} };
  const resAfterLogout = mockRes();
  await authenticate(reqAfterLogout, resAfterLogout, () => {});
  assert.equal(reqAfterLogout.user, undefined);
  assert.equal(reqAfterLogout.authError.code, "SESSION_EXPIRED");
  requireAuth(reqAfterLogout, resAfterLogout, () => {});
  assert.equal(resAfterLogout.statusCode, 401);
  assert.equal(resAfterLogout.body.code, "SESSION_EXPIRED");

  // 8. Expired DB session rejected even if JWT signature is still valid
  const activeAdmin = await issueUserSession({
    userId: adminUser._id,
    email: adminUser.email,
    fullName: adminUser.fullName,
    roles: adminUser.roles,
    isStaff: adminUser.isStaff,
  });
  await sessionsCol.updateOne(
    { sessionId: activeAdmin.sessionId },
    { $set: { expiresAt: new Date(Date.now() - 5000) } },
  );
  const reqExpiredAdmin = { cookies: { studio_auth_token: activeAdmin.token }, headers: {} };
  const resExpiredAdmin = mockRes();
  await authenticate(reqExpiredAdmin, resExpiredAdmin, () => {});
  assert.equal(reqExpiredAdmin.user, undefined);
  assert.equal(reqExpiredAdmin.authError.code, "SESSION_EXPIRED");
  requireAdmin(reqExpiredAdmin, resExpiredAdmin, () => {});
  assert.equal(resExpiredAdmin.statusCode, 401);

  // 9. Role change invalidates session immediately
  const activeClient2 = await issueUserSession({
    userId: clientUser._id,
    email: clientUser.email,
    fullName: clientUser.fullName,
    roles: clientUser.roles,
    isStaff: clientUser.isStaff,
  });
  await usersCol.updateOne({ _id: clientUser._id }, { $set: { roles: ["admin"], isStaff: true } });
  invalidateAuthUserCache(clientUser._id);
  const reqRoleChanged = { cookies: { studio_auth_token: activeClient2.token }, headers: {} };
  const resRoleChanged = mockRes();
  await authenticate(reqRoleChanged, resRoleChanged, () => {});
  assert.equal(reqRoleChanged.user, undefined);
  assert.equal(reqRoleChanged.authError.code, "SESSION_EXPIRED");

  // 10. Admin revokeUserSessions revokes all active sessions for user
  await usersCol.updateOne({ _id: clientUser._id }, { $set: { roles: ["client"], isStaff: false } });
  invalidateAuthUserCache(clientUser._id);
  const sA = await issueUserSession({
    userId: clientUser._id,
    email: clientUser.email,
    fullName: clientUser.fullName,
    roles: ["client"],
    isStaff: false,
  });
  const sB = await issueUserSession({
    userId: clientUser._id,
    email: clientUser.email,
    fullName: clientUser.fullName,
    roles: ["client"],
    isStaff: false,
  });
  const revokedCount = await revokeUserSessions(clientUser._id, "admin_revoked");
  assert.ok(revokedCount >= 2);
  assert.equal((await validateSessionRecord(sA.sessionId, { userId: clientUser._id, roles: ["client"], isStaff: false })).valid, false);
  assert.equal((await validateSessionRecord(sB.sessionId, { userId: clientUser._id, roles: ["client"], isStaff: false })).valid, false);

  console.log("ALL 10 ROLE-BASED SESSION PERSISTENCE & REVOCATION TESTS PASSED!");
}

runTests().catch((err) => {
  console.error("SESSION TEST FAILED:", err);
  process.exit(1);
});
