import { Router } from "express";
import {
  getSettings,
  updateSettings,
  listActivity,
  getPublicContactSettings,
  updateAdminContactSettings,
} from "../controllers/settings.controller.js";
import { requireAuth, requireStaff, requireAdmin } from "../middleware/role.middleware.js";

export const settingsRouter = Router();
settingsRouter.get("/contact", getPublicContactSettings);
settingsRouter.get("/", requireAuth, requireStaff, getSettings);
settingsRouter.patch("/", requireAuth, requireAdmin, updateSettings);

export const adminSettingsRouter = Router();
adminSettingsRouter.put("/contact", requireAuth, requireAdmin, updateAdminContactSettings);

export const activityRouter = Router();
activityRouter.get("/", requireAuth, requireStaff, listActivity);
