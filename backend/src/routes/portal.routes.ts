import { Router } from "express";
import {
  getClientPortalData,
  getPortalProject,
  decideApproval,
  addApprovalComment,
} from "../controllers/portal.controller.js";
import { requireAuth } from "../middleware/role.middleware.js";

const router = Router();

router.use(requireAuth);

router.get("/me", getClientPortalData);
router.get("/projects/:id", getPortalProject);
router.post("/approvals/:id/decide", decideApproval);
router.post("/approvals/:id/comments", addApprovalComment);

export default router;

