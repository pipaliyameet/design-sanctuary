import { Router } from "express";
import { login, googleLogin, logout, getMe, updateProfile, revokeUserSessionsHandler } from "../controllers/auth.controller.js";
import { requireAuth, requireAdmin } from "../middleware/role.middleware.js";

const router = Router();

router.post("/login", login);
router.post("/google", googleLogin);
router.post("/signup", (_req, res) => {
  res.status(403).json({
    success: false,
    message: "Public account registration is disabled. Please sign in with Google.",
    code: "REGISTRATION_DISABLED",
  });
});
router.post("/register", (_req, res) => {
  res.status(403).json({
    success: false,
    message: "Public account registration is disabled. Please sign in with Google.",
    code: "REGISTRATION_DISABLED",
  });
});
router.post("/logout", logout);
router.get("/me", getMe);
router.patch("/profile", requireAuth, updateProfile);
router.post("/revoke-sessions/:userId", requireAuth, requireAdmin, revokeUserSessionsHandler);

export default router;


