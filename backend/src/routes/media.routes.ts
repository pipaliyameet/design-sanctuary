import { Router } from "express";
import {
  getHomepageMedia,
  getDriveStatusHandler,
  uploadMedia,
  initResumableUploadHandler,
  resumableUploadStatusHandler,
  completeResumableUploadHandler,
  createMedia,
  listMedia,
  getMediaById,
  updateMedia,
  replaceMediaFile,
  reorderHomepageMedia,
  deleteMedia,
  bulkDeleteMedia,
  proxyDriveImage,
  streamVideo,
  getGoogleOAuthUrlHandler,
  googleOAuthCallbackHandler,
  syncGoogleDriveMediaHandler,
  serveLocalMedia,
} from "../controllers/media.controller.js";
import {
  listMediaCategories,
  createMediaCategory,
  updateMediaCategory,
  deleteMediaCategory,
} from "../controllers/mediaCategory.controller.js";
import { requireAuth, requireStaff } from "../middleware/role.middleware.js";
import { upload } from "../middleware/upload.middleware.js";

const router = Router();

// Public media access
router.get("/homepage", getHomepageMedia);
router.get("/categories", listMediaCategories);
router.get("/drive-status", getDriveStatusHandler);
router.get("/drive-image/:id", proxyDriveImage);
router.get("/local/:filename", serveLocalMedia);
router.get("/stream-video/:id", streamVideo);
router.get("/connect-google-drive", requireAuth, requireStaff, getGoogleOAuthUrlHandler);
router.get("/oauth-callback", googleOAuthCallbackHandler);
router.post("/sync-drive", requireAuth, requireStaff, syncGoogleDriveMediaHandler);
router.get("/sync-drive", requireAuth, requireStaff, syncGoogleDriveMediaHandler);

// Authenticated owner category management
router.post("/categories", requireAuth, requireStaff, createMediaCategory);
router.patch("/categories/:id", requireAuth, requireStaff, updateMediaCategory);
router.delete("/categories/:id", requireAuth, requireStaff, deleteMediaCategory);

// Authenticated owner media management
router.post("/resumable-session", requireAuth, requireStaff, initResumableUploadHandler);
router.post("/resumable-status", requireAuth, requireStaff, resumableUploadStatusHandler);
router.post("/resumable-complete", requireAuth, requireStaff, completeResumableUploadHandler);
router.post("/upload", requireAuth, requireStaff, upload.any(), uploadMedia);
router.post("/bulk-delete", requireAuth, requireStaff, bulkDeleteMedia);
router.post("/", requireAuth, requireStaff, createMedia);
router.get("/", listMedia);
router.get("/:id", getMediaById);
router.put("/:id/replace", requireAuth, requireStaff, upload.single("file"), replaceMediaFile);
router.patch("/reorder", requireAuth, requireStaff, reorderHomepageMedia);
router.patch("/:id", requireAuth, requireStaff, updateMedia);
router.delete("/:id", requireAuth, requireStaff, deleteMedia);

export default router;
