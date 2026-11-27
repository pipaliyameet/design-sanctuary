import { Router } from "express";
import {
  getFavorites,
  getFavoriteIds,
  toggleFavorite,
  removeFavorite,
} from "../controllers/favorite.controller.js";
import { requireAuth } from "../middleware/role.middleware.js";

const router = Router();

router.get("/", requireAuth, getFavorites);
router.get("/ids", requireAuth, getFavoriteIds);
router.post("/toggle", requireAuth, toggleFavorite);
router.delete("/:photoId", requireAuth, removeFavorite);

export default router;
