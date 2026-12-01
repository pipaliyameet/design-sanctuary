import { Router } from "express";
import { login, googleLogin, logout, getMe, updateProfile } from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/role.middleware.js";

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

export default router;


