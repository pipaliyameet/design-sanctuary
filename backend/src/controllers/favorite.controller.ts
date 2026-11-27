import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { getCollection } from "../config/database.js";
import { FavoriteDoc } from "../models/types.js";
import { sendSuccess, sendError } from "../utils/response.js";

export async function getFavorites(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return sendError(res, "Authentication required to view favorites.", 401, "UNAUTHORIZED");
    }

    const userId = req.user.id;
    const favoritesCol = await getCollection<FavoriteDoc>("favorites");

    const favorites = await favoritesCol
      .find({
        $or: [{ userId: userId }, { userEmail: req.user.email.toLowerCase() }],
      })
      .sort({ createdAt: -1 } as any)
      .toArray();

    return sendSuccess(res, favorites, "Favorites retrieved successfully.");
  } catch (error) {
    next(error);
  }
}

export async function getFavoriteIds(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return sendSuccess(res, [], "No user logged in.");
    }

    const userId = req.user.id;
    const favoritesCol = await getCollection<FavoriteDoc>("favorites");

    const favorites = await favoritesCol
      .find({
        $or: [{ userId: userId }, { userEmail: req.user.email.toLowerCase() }],
      })
      .toArray();

    const ids = favorites.map((f) => f.photoId);
    return sendSuccess(res, ids, "Favorite IDs retrieved successfully.");
  } catch (error) {
    next(error);
  }
}

export async function toggleFavorite(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return sendError(res, "Please sign in to save favorite photos.", 401, "UNAUTHORIZED");
    }

    const { photoId, photo } = req.body;
    if (!photoId) {
      return sendError(res, "Photo ID is required.", 400, "BAD_REQUEST");
    }

    const userId = req.user.id;
    const userEmail = req.user.email.toLowerCase();
    const favoritesCol = await getCollection<FavoriteDoc>("favorites");

    // Check if already favorited
    const existing = await favoritesCol.findOne({
      photoId: String(photoId),
      $or: [{ userId }, { userEmail }],
    });

    if (existing) {
      // Remove favorite (unfavorite)
      await favoritesCol.deleteOne({ _id: existing._id });
      const count = await favoritesCol.countDocuments({
        $or: [{ userId }, { userEmail }],
      });
      return sendSuccess(
        res,
        { favorited: false, photoId: String(photoId), favoritesCount: count },
        "Photo removed from favorites."
      );
    } else {
      // Add favorite
      const now = new Date();
      const newFav: FavoriteDoc = {
        userId,
        userEmail,
        photoId: String(photoId),
        photo: {
          id: String(photo?.id || photoId),
          title: photo?.title || "Architectural Inspiration",
          caption: photo?.caption || "",
          category: photo?.category || "Living & Salon",
          projectTitle: photo?.projectTitle || "Right Angle Architectural Studio",
          projectCode: photo?.projectCode || "RA-ARC",
          location: photo?.location || "India",
          url: photo?.url || "",
          thumbnailUrl: photo?.thumbnailUrl || photo?.url || "",
          driveViewUrl: photo?.driveViewUrl || "",
          tags: Array.isArray(photo?.tags) ? photo.tags : [],
        },
        createdAt: now,
        updatedAt: now,
      };

      await favoritesCol.insertOne(newFav as any);
      const count = await favoritesCol.countDocuments({
        $or: [{ userId }, { userEmail }],
      });

      return sendSuccess(
        res,
        { favorited: true, photoId: String(photoId), favoritesCount: count, favorite: newFav },
        "Photo saved to favorites."
      );
    }
  } catch (error) {
    next(error);
  }
}

export async function removeFavorite(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return sendError(res, "Authentication required.", 401, "UNAUTHORIZED");
    }

    const { photoId } = req.params;
    if (!photoId) {
      return sendError(res, "Photo ID is required.", 400, "BAD_REQUEST");
    }

    const userId = req.user.id;
    const userEmail = req.user.email.toLowerCase();
    const favoritesCol = await getCollection<FavoriteDoc>("favorites");

    await favoritesCol.deleteOne({
      photoId: String(photoId),
      $or: [{ userId }, { userEmail }],
    });

    const count = await favoritesCol.countDocuments({
      $or: [{ userId }, { userEmail }],
    });

    return sendSuccess(
      res,
      { favorited: false, photoId: String(photoId), favoritesCount: count },
      "Photo removed from favorites."
    );
  } catch (error) {
    next(error);
  }
}
