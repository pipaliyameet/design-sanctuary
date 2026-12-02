import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import fs from "fs";
import path from "path";
import { getCollection } from "../config/database.js";
import { MediaDoc, ActivityLogDoc, CaseStudyDoc } from "../models/types.js";
import {
  uploadFileToDrive,
  deleteFileFromDrive,
  checkGoogleDriveHealth,
  buildDriveDirectUrl,
  buildDriveThumbnailUrl,
  getGoogleDriveClient,
  resetGoogleDriveClient,
  createResumableUploadSession,
  queryResumableUploadStatus,
  finalizeDriveFilePermissions,
} from "../services/googleDrive.service.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { env } from "../config/env.js";
import {
  getOrFetchCachedImage,
  invalidateImageCache,
  preloadDriveImages,
  primeImageCache,
} from "../services/imageCache.service.js";
import { invalidatePublicCache } from "./public.controller.js";
import { resolveCanonicalCategory, normalizeCategorySlug } from "./mediaCategory.controller.js";

const ALLOWED_IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const ALLOWED_VIDEO_MIMES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/3gpp",
  "video/mpeg",
  "video/ogg",
  "video/x-matroska",
  "video/x-msvideo",
];
const VIDEO_EXT_REGEX = /\.(mp4|mov|webm|m4v|3gp|mkv|avi)$/i;
const IMAGE_EXT_REGEX = /\.(jpe?g|png|webp|gif)$/i;
const MAX_IMAGE_SIZE = 50 * 1024 * 1024; // 50MB
const MAX_VIDEO_SIZE = 150 * 1024 * 1024; // 150MB

function isVideoFileInput(file: Express.Multer.File): boolean {
  const mime = (file.mimetype || "").toLowerCase();
  if (ALLOWED_VIDEO_MIMES.includes(mime) || mime.startsWith("video/")) return true;
  return VIDEO_EXT_REGEX.test(file.originalname || "");
}

function isImageFileInput(file: Express.Multer.File): boolean {
  const mime = (file.mimetype || "").toLowerCase();
  if (ALLOWED_IMAGE_MIMES.includes(mime) || mime.startsWith("image/")) return true;
  return IMAGE_EXT_REGEX.test(file.originalname || "");
}

/**
 * Public/Admin Endpoint: Returns current Google Drive integration health status
 */
export async function getDriveStatusHandler(req: Request, res: Response) {
  const status = await checkGoogleDriveHealth();
  return sendSuccess(res, status);
}

/**
 * Normalizes media URLs so local upload fallback URLs always point to the active backend port
 */
function sanitizeMediaUrl(rawUrl?: string | null): string {
  if (!rawUrl) return "";
  const currentPort = env.PORT || 5002;
  const currentBase = process.env.BACKEND_PUBLIC_URL || `http://localhost:${currentPort}`;
  if (rawUrl.includes("/api/media/local/")) {
    const filename = rawUrl.split("/api/media/local/").pop();
    if (filename) {
      return `${currentBase}/api/media/local/${filename}`;
    }
  }
  return rawUrl;
}

/**
 * Public Endpoint: Returns ONLY media marked visible on homepage, sorted by homepageOrder
 */
export async function getHomepageMedia(req: Request, res: Response, next: NextFunction) {
  try {
    const mediaCol = await getCollection<MediaDoc>("media");
    const items = await mediaCol
      .find({
        $or: [
          { isHomepageVisible: true },
          { isFeatured: true, visibility: "website" },
          { visibility: "website" },
        ],
      })
      .sort({ homepageOrder: 1, sortOrder: 1, createdAt: -1 })
      .limit(36)
      .toArray();

    const seenIds = new Set<string>();
    const seenFileNames = new Set<string>();
    const seenUrls = new Set<string>();
    const uniqueItems: any[] = [];

    for (const m of items) {
      const driveId = (m.driveFileId || String(m._id) || "").trim();
      const fn = (m.fileName || "").trim().toLowerCase();
      const u = (m.driveUrl || (m as any).url || "").trim();

      if (driveId && seenIds.has(driveId)) continue;
      if (fn && seenFileNames.has(fn)) continue;
      if (u && seenUrls.has(u)) continue;

      if (driveId) seenIds.add(driveId);
      if (fn) seenFileNames.add(fn);
      if (u) seenUrls.add(u);

      uniqueItems.push(m);
    }

    const formatted = uniqueItems.map((m: any, idx: number) => {
      const isVid = m.mediaType === "video" || (typeof m.mimeType === "string" && m.mimeType.startsWith("video/"));
      return {
        id: String(m._id),
        _id: String(m._id),
        driveFileId: m.driveFileId,
        fileName: m.fileName,
        title: m.title || m.caption || m.fileName || `Architectural Work #${idx + 1}`,
        caption: m.caption || m.description || m.title || "",
        description: m.description || m.alt || m.caption || "",
        category: m.category || (isVid ? "Videos" : "Living & Salon"),
        mediaType: isVid ? "video" : m.mediaType || "image",
        mimeType: m.mimeType,
        url: sanitizeMediaUrl(m.driveUrl || (m as any).url) || (m.driveFileId ? `https://lh3.googleusercontent.com/d/${m.driveFileId}` : ""),
        streamUrl: isVid && m.driveFileId ? `/api/media/stream-video/${m.driveFileId}` : undefined,
        thumbnailUrl:
          sanitizeMediaUrl(m.thumbnailUrl || m.driveUrl || (m as any).url) ||
          (m.driveFileId ? `https://drive.google.com/thumbnail?id=${m.driveFileId}&sz=w800` : ""),
        thumbnail_url:
          sanitizeMediaUrl(m.thumbnailUrl || m.driveUrl || (m as any).url) ||
          (m.driveFileId ? `https://drive.google.com/thumbnail?id=${m.driveFileId}&sz=w800` : ""),
        isHomepageVisible: m.isHomepageVisible ?? m.isFeatured ?? true,
        homepageOrder: m.homepageOrder ?? m.sortOrder ?? idx + 1,
        projectId: m.projectId || "altamount-penthouse",
        projectTitle: m.projectTitle || "The Altamount Penthouse",
        tags: m.tags || [],
        size: m.size || 0,
        createdAt: m.createdAt,
      };
    });

    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    return sendSuccess(res, formatted);
  } catch (err) {
    next(err);
  }
}


/**
 * Register media via Google Drive link or file ID (Owner / Admin)
 */
export async function createMedia(req: Request, res: Response, next: NextFunction) {
  try {
    const {
      driveLink,
      driveFileId: rawDriveFileId,
      url: customUrl,
      fileName,
      title,
      caption,
      alt,
      category = "Living & Salon",
      projectId,
      projectTitle,
      tags,
      visibility = "website",
      isFeatured = false,
      isHomepageVisible = true,
      homepageOrder = 1,
      sortOrder = 0,
    } = req.body;

    let targetFileId = rawDriveFileId || "";
    if (!targetFileId && driveLink) {
      const match =
        driveLink.match(/\/d\/([a-zA-Z0-9_-]+)/) ||
        driveLink.match(/id=([a-zA-Z0-9_-]+)/) ||
        driveLink.match(/folders\/([a-zA-Z0-9_-]+)/) ||
        driveLink.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
      if (match && match[1]) targetFileId = match[1];
      else if (!driveLink.startsWith("http")) targetFileId = driveLink.trim();
    }

    if (!targetFileId && !customUrl) {
      return sendError(res, "Please provide a valid Google Drive file ID, share link, or media URL.", 400);
    }

    const mediaCol = await getCollection<MediaDoc>("media");
    const activityCol = await getCollection<ActivityLogDoc>("activityLogs");

    const directUrl = customUrl || (targetFileId ? buildDriveDirectUrl(targetFileId) : "");
    const thumbnailUrl = customUrl || (targetFileId ? buildDriveThumbnailUrl(targetFileId, 800) : "");

    const parsedTags = Array.isArray(tags)
      ? tags
      : typeof tags === "string"
        ? tags.split(",").map((t: string) => t.trim()).filter(Boolean)
        : ["Google Drive Vault", "Architectural Work"];

    const now = new Date();
    const mediaDoc: any = {
      projectId: projectId || "altamount-penthouse",
      projectTitle: projectTitle || "The Altamount Penthouse",
      fileName: fileName || `${title || "drive-media"}.jpg`,
      title: title || caption || "Bespoke Architectural Work",
      caption: caption || title || "Architectural Photograph",
      alt: alt || title || "Architectural Interior View",
      driveFileId: targetFileId || `custom-${Date.now()}`,
      driveFolderId: env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
      driveUrl: directUrl,
      thumbnailUrl,
      category,
      tags: parsedTags,
      mimeType: "image/jpeg",
      size: 0,
      mediaType: "image",
      visibility: (visibility || "website") as any,
      isFeatured: isFeatured === true || isFeatured === "true",
      isHomepageVisible: isHomepageVisible === true || isHomepageVisible === "true",
      homepageOrder: Number(homepageOrder) || 1,
      sortOrder: Number(sortOrder) || 0,
      uploadedBy: req.user?.fullName || "Studio Owner",
      status: "active",
      createdAt: now,
      updatedAt: now,
    };

    const insertRes = await mediaCol.insertOne(mediaDoc as any);
    const mediaId = String(insertRes.insertedId);

    await activityCol.insertOne({
      projectId: mediaDoc.projectId || null,
      actorId: req.user?.id || null,
      actorLabel: req.user?.fullName || "Studio Owner",
      action: "Linked Google Drive Photo",
      entity: "media",
      entityId: mediaId,
      entityTitle: mediaDoc.title,
      detail: `Registered Google Drive asset (${mediaDoc.driveFileId}) in media vault`,
      createdAt: now,
    });

    invalidatePublicCache();

    return sendSuccess(
      res,
      {
        ...mediaDoc,
        _id: insertRes.insertedId,
        id: mediaId,
        url: directUrl,
        thumbnail_url: thumbnailUrl,
        title: mediaDoc.caption,
        project_title: mediaDoc.projectTitle,
      },
      "Photo registered in Media Vault & synced to website.",
      201,
    );
  } catch (err) {
    next(err);
  }
}


/**
 * Upload single or multiple files directly to Google Drive permanent storage
 */
export async function uploadMedia(req: Request, res: Response, next: NextFunction) {
  try {
    const rawFiles: Express.Multer.File[] = [];
    if (req.files && Array.isArray(req.files)) {
      rawFiles.push(...req.files);
    } else if (req.file) {
      rawFiles.push(req.file);
    }

    if (rawFiles.length === 0) {
      return sendError(res, "No files provided for upload.", 400, "MISSING_FILE");
    }

    const {
      projectId,
      projectTitle,
      roomId,
      category = "Living & Salon",
      categoryId,
      title,
      caption,
      alt,
      tags,
      visibility = "website",
      isFeatured = "false",
      isHomepageVisible = "true",
      homepageOrder,
      sortOrder = "0",
    } = req.body;

    const mediaCol = await getCollection<MediaDoc>("media");
    const activityCol = await getCollection<ActivityLogDoc>("activityLogs");
    const now = new Date();
    const createdRecords: any[] = [];
    const uploadedDriveIds: string[] = [];

    try {
      for (let i = 0; i < rawFiles.length; i++) {
        const file = rawFiles[i];

        // 1. Validation: MIME Type / File Extension
        const isVideo = isVideoFileInput(file);
        const isImage = !isVideo && isImageFileInput(file);

        if (!isImage && !isVideo) {
          return sendError(
            res,
            `Unsupported file type '${file.mimetype}'. Supported formats: JPG, PNG, WEBP, GIF, MP4, WEBM, MOV.`,
            400,
            "INVALID_FILE_TYPE",
          );
        }

        // 2. Validation: File Size
        if (isImage && file.size > MAX_IMAGE_SIZE) {
          return sendError(res, `Image ${file.originalname} exceeds 50MB limit.`, 400, "FILE_TOO_LARGE");
        }
        if (isVideo && file.size > MAX_VIDEO_SIZE) {
          return sendError(res, `Video ${file.originalname} exceeds 150MB limit.`, 400, "FILE_TOO_LARGE");
        }

        const mediaType = isVideo ? "video" : "image";
        const cleanFileName = `${Date.now()}-${i}-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;

        // 3. Upload directly to Google Drive permanent vault
        const driveResult = await uploadFileToDrive({
          buffer: file.buffer,
          fileName: cleanFileName,
          mimeType: file.mimetype,
          projectTitle: projectTitle || "General",
          mediaType,
          isPublic: visibility === "website" || visibility === "client_only",
        });

        uploadedDriveIds.push(driveResult.fileId);
        if (!isVideo) {
          primeImageCache(driveResult.fileId, file.buffer, file.mimetype);
        }

        const parsedTags = Array.isArray(tags)
          ? tags
          : typeof tags === "string"
            ? tags.split(",").map((t: string) => t.trim()).filter(Boolean)
            : ["Google Drive Vault", "Studio Photography"];

        const itemTitle =
          rawFiles.length === 1 && title
            ? title
            : file.originalname.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

        const mediaDoc: any = {
          projectId: projectId || "altamount-penthouse",
          projectTitle: projectTitle || "The Altamount Penthouse",
          roomId: roomId || null,
          fileName: file.originalname,
          title: itemTitle,
          driveFileId: driveResult.fileId,
          driveFolderId: driveResult.driveFolderId,
          driveUrl: driveResult.directUrl,
          thumbnailUrl: driveResult.thumbnailUrl,
          mimeType: file.mimetype,
          mediaType,
          size: file.size,
          category: category || "Living & Salon",
          caption: caption || itemTitle,
          alt: alt || itemTitle,
          tags: parsedTags,
          visibility: visibility as any,
          isFeatured: isFeatured === "true" || isFeatured === true,
          isHomepageVisible: isHomepageVisible === "true" || isHomepageVisible === true,
          homepageOrder: homepageOrder ? Number(homepageOrder) + i : i + 1,
          sortOrder: parseInt(sortOrder, 10) || 0,
          uploadedBy: req.user?.fullName || "Studio Owner",
          status: "active",
          createdAt: now,
          updatedAt: now,
        };

        const insertRes = await mediaCol.insertOne(mediaDoc as any);
        const mediaId = String(insertRes.insertedId);

        createdRecords.push({
          ...mediaDoc,
          _id: insertRes.insertedId,
          id: mediaId,
          url: driveResult.directUrl,
          thumbnail_url: driveResult.thumbnailUrl,
          title: mediaDoc.title,
          project_title: mediaDoc.projectTitle,
          tags: mediaDoc.tags,
        });
      }

      // Log activity asynchronously so upload response returns immediately after DB save
      activityCol
        .insertOne({
          projectId: projectId || null,
          actorId: req.user?.id || null,
          actorLabel: req.user?.fullName || "Studio Owner",
          action: "Uploaded Media to Google Drive",
          entity: "media",
          entityId: createdRecords[0]?.id || "",
          entityTitle: createdRecords.map((r) => r.fileName).join(", "),
          detail: `Uploaded ${createdRecords.length} file(s) to permanent Google Drive vault`,
          createdAt: now,
        })
        .catch((logErr) => console.warn("[uploadMedia] Activity log warning:", logErr));

      invalidatePublicCache();

      const responseData = createdRecords.length === 1 ? createdRecords[0] : createdRecords;
      return sendSuccess(
        res,
        responseData,
        `Successfully uploaded ${createdRecords.length} file(s) to permanent Google Drive vault.`,
        201,
      );
    } catch (uploadOrDbErr) {
      // Data Consistency: If MongoDB save failed after Drive uploads, clean up Drive orphans
      if (createdRecords.length < uploadedDriveIds.length) {
        const orphanIds = uploadedDriveIds.slice(createdRecords.length);
        for (const orphanId of orphanIds) {
          try {
            await deleteFileFromDrive(orphanId);
          } catch (cleanupErr) {
            console.warn(`[Google Drive Cleanup] Failed to clean orphan ${orphanId}:`, cleanupErr);
          }
        }
      }
      throw uploadOrDbErr;
    }
  } catch (err: any) {
    const errMsg = err?.message || "Google Drive upload failed.";
    return sendError(res, errMsg, 400);
  }
}

/**
 * List media records with filtering & search
 */
export async function listMedia(req: Request, res: Response, next: NextFunction) {
  try {
    const { projectId, roomId, category, visibility, isFeatured, isCover, isHomepageVisible } = req.query;
    const mediaCol = await getCollection<MediaDoc>("media");

    let query: any = {};
    if (projectId) {
      query.projectId = projectId;
    }
    if (roomId) {
      query.roomId = roomId;
    }
    if (category && category !== "all") {
      query.category = category;
    }
    if (visibility) {
      query.visibility = visibility;
    }
    if (!req.user?.isStaff) {
      query.visibility = "website";
    }
    if (isFeatured !== undefined) {
      query.isFeatured = isFeatured === "true";
    }
    if (isHomepageVisible !== undefined) {
      query.isHomepageVisible = isHomepageVisible === "true";
    }
    if (isCover !== undefined) {
      query.isCover = isCover === "true";
    }

    const items = await mediaCol.find(query).sort({ homepageOrder: 1, sortOrder: 1, createdAt: -1 }).toArray();
    const formatted = items.map((m: any, idx: number) => {
      const isVid = m.mediaType === "video" || (typeof m.mimeType === "string" && m.mimeType.startsWith("video/"));
      return {
        ...m,
        id: String(m._id),
        _id: String(m._id),
        driveFileId: m.driveFileId,
        url: sanitizeMediaUrl(m.driveUrl || (m as any).url) || (m.driveFileId ? `https://lh3.googleusercontent.com/d/${m.driveFileId}` : ""),
        streamUrl: isVid && m.driveFileId ? `/api/media/stream-video/${m.driveFileId}` : undefined,
        thumbnail_url:
          sanitizeMediaUrl(m.thumbnailUrl || m.driveUrl || (m as any).url) ||
          (m.driveFileId ? `https://drive.google.com/thumbnail?id=${m.driveFileId}&sz=w800` : ""),
        thumbnailUrl:
          sanitizeMediaUrl(m.thumbnailUrl || m.driveUrl || (m as any).url) ||
          (m.driveFileId ? `https://drive.google.com/thumbnail?id=${m.driveFileId}&sz=w800` : ""),
        title: m.title || m.caption || m.fileName || "Architectural Work",
        caption: m.caption || m.title || "",
        description: m.description || m.alt || m.caption || "",
        project_title: m.projectTitle || "The Altamount Penthouse",
        tags: m.tags || [],
        mediaType: isVid ? "video" : m.mediaType || "image",
        mimeType: m.mimeType,
        isHomepageVisible: m.isHomepageVisible ?? m.isFeatured ?? false,
        homepageOrder: m.homepageOrder ?? m.sortOrder ?? idx + 1,
        uploaded_by: m.uploadedBy || "Owner / Studio Principal",
        upload_date: m.createdAt,
      };
    });
    return sendSuccess(res, formatted);
  } catch (err) {
    next(err);
  }
}


/**
 * Get media by ID
 */
export async function getMediaById(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const mediaCol = await getCollection<MediaDoc>("media");
    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };

    const item = await mediaCol.findOne(query as any);
    if (!item) {
      return sendError(res, "Media asset not found.", 404, "NOT_FOUND");
    }
    if (!req.user?.isStaff && item.visibility !== "website") {
      return sendError(res, "Access denied.", 403, "FORBIDDEN");
    }

    return sendSuccess(res, {
      ...item,
      id: String(item._id),
      url: sanitizeMediaUrl(item.driveUrl),
      thumbnail_url: sanitizeMediaUrl(item.thumbnailUrl || item.driveUrl),
      title: item.title || item.caption || item.fileName,
      project_title: (item as any).projectTitle || "Studio Archive",
    });
  } catch (err) {
    next(err);
  }
}


/**
 * Update media metadata (homepage visibility, order, title, etc.)
 */
export async function updateMedia(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const data = req.body;
    const mediaCol = await getCollection<MediaDoc>("media");
    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };

    const updates: Partial<MediaDoc> = {
      ...data,
      updatedAt: new Date(),
    };
    delete (updates as any)._id;
    delete (updates as any).id;

    if (updates.homepageOrder !== undefined) {
      updates.homepageOrder = Number(updates.homepageOrder);
    }
    if (updates.isHomepageVisible !== undefined) {
      updates.isHomepageVisible = updates.isHomepageVisible === true || (updates.isHomepageVisible as any) === "true";
    }

    const result = await mediaCol.findOneAndUpdate(
      query as any,
      { $set: updates as any },
      { returnDocument: "after" },
    );

    if (!result) {
      return sendError(res, "Media asset not found.", 404, "NOT_FOUND");
    }

    invalidatePublicCache();

    return sendSuccess(res, result, "Media metadata updated successfully.");
  } catch (err) {
    next(err);
  }
}


/**
 * Replace media file: Uploads replacement file to Google Drive, updates MongoDB, and removes old file.
 */
export async function replaceMediaFile(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const file = req.file;

    if (!file) {
      return sendError(res, "Replacement file is required.", 400, "MISSING_FILE");
    }

    const mediaCol = await getCollection<MediaDoc>("media");
    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const oldMedia = await mediaCol.findOne(query as any);

    if (!oldMedia) {
      return sendError(res, "Media asset not found.", 404, "NOT_FOUND");
    }

    const isVideo = isVideoFileInput(file);
    const isImage = !isVideo && isImageFileInput(file);
    if (!isImage && !isVideo) {
      return sendError(res, "Unsupported replacement file format.", 400, "INVALID_FILE_TYPE");
    }

    const mediaType = isVideo ? "video" : "image";
    const cleanFileName = `${Date.now()}-repl-${file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_")}`;

    // 1. Upload new file to Drive first
    const newDriveResult = await uploadFileToDrive({
      buffer: file.buffer,
      fileName: cleanFileName,
      mimeType: file.mimetype,
      projectTitle: (oldMedia as any).projectTitle || oldMedia.projectId || "General",
      mediaType,
      isPublic: oldMedia.visibility === "website" || oldMedia.visibility === "client_only",
    });

    // 2. Update MongoDB document
    const oldFileId = oldMedia.driveFileId;
    const now = new Date();
    await mediaCol.updateOne(
      { _id: oldMedia._id },
      {
        $set: {
          driveFileId: newDriveResult.fileId,
          driveFolderId: newDriveResult.driveFolderId,
          driveUrl: newDriveResult.directUrl,
          thumbnailUrl: newDriveResult.thumbnailUrl,
          fileName: file.originalname,
          mimeType: file.mimetype,
          size: file.size,
          mediaType,
          updatedAt: now,
        },
      },
    );

    // 3. Delete old file from Google Drive
    if (oldFileId && oldFileId !== newDriveResult.fileId) {
      try {
        await deleteFileFromDrive(oldFileId);
      } catch (delErr) {
        console.warn(`[Google Drive] Old file cleanup note (${oldFileId}):`, delErr);
      }
    }

    if (oldFileId) invalidateImageCache(oldFileId);
    invalidateImageCache(newDriveResult.fileId);
    invalidatePublicCache();

    return sendSuccess(
      res,
      {
        id: String(oldMedia._id),
        driveFileId: newDriveResult.fileId,
        url: newDriveResult.directUrl,
        thumbnail_url: newDriveResult.thumbnailUrl,
      },
      "Media file replaced successfully in Google Drive and database.",
    );
  } catch (err: any) {
    return sendError(res, err?.message || "Failed to replace media file.", 400);
  }
}

/**
 * Bulk reorder homepage media
 */
export async function reorderHomepageMedia(req: Request, res: Response, next: NextFunction) {
  try {
    const { items } = req.body;
    if (!Array.isArray(items)) {
      return sendError(res, "Invalid items payload. Array required.", 400);
    }

    const mediaCol = await getCollection<MediaDoc>("media");
    const bulkOps = items.map((item) => {
      const query = ObjectId.isValid(item.id) ? { _id: new ObjectId(item.id) } : { _id: item.id };
      return {
        updateOne: {
          filter: query,
          update: {
            $set: {
              homepageOrder: Number(item.homepageOrder) || 0,
              updatedAt: new Date(),
            },
          },
        },
      };
    });

    if (bulkOps.length > 0) {
      await mediaCol.bulkWrite(bulkOps as any);
    }

    invalidatePublicCache();
    return sendSuccess(res, { reordered: true, count: bulkOps.length }, "Homepage media order updated successfully.");
  } catch (err) {
    next(err);
  }
}


/**
 * Shared helper to permanently remove a media asset from Google Drive, MongoDB, case studies, and cache.
 */
async function deleteSingleMediaCore(
  item: MediaDoc,
  rawId: string,
  mediaCol: Awaited<ReturnType<typeof getCollection<MediaDoc>>>,
): Promise<{ id: string; driveDeleted: boolean; driveErrorMsg: string | null }> {
  let driveDeleteSuccess = true;
  let driveErrorMsg: string | null = null;

  if (item.driveFileId) {
    try {
      await deleteFileFromDrive(item.driveFileId);
    } catch (driveErr: any) {
      driveDeleteSuccess = false;
      driveErrorMsg = driveErr?.message || "Could not delete from Google Drive";
      console.warn(`[Google Drive] Could not delete file ${item.driveFileId} from Drive:`, driveErrorMsg);
    }
  }

  // Delete ALL duplicates and metadata for this media asset from MongoDB
  const deleteFilters: any[] = [{ _id: item._id }];
  if (ObjectId.isValid(rawId)) {
    deleteFilters.push({ _id: new ObjectId(rawId) });
  }
  deleteFilters.push({ _id: rawId });
  if (item.driveFileId) {
    deleteFilters.push({ driveFileId: item.driveFileId });
  }
  await mediaCol.deleteMany({ $or: deleteFilters });

  // Clean up references in case studies if photo was in a gallery
  try {
    const caseStudiesCol = await getCollection<CaseStudyDoc>("caseStudies");
    if (item.driveFileId) {
      await caseStudiesCol.updateMany(
        {},
        {
          $pull: {
            gallery: {
              $or: [
                { url: { $regex: item.driveFileId, $options: "i" } },
                { driveFileId: item.driveFileId },
              ],
            },
          } as any,
        },
      );
    }
  } catch (cleanErr) {
    console.warn("[deleteMedia] Case study gallery clean note:", cleanErr);
  }

  if (item.driveFileId) {
    invalidateImageCache(item.driveFileId);
  }

  return {
    id: String(item._id),
    driveDeleted: driveDeleteSuccess,
    driveErrorMsg,
  };
}

async function resolveMediaByAnyId(
  id: string,
  mediaCol: Awaited<ReturnType<typeof getCollection<MediaDoc>>>,
): Promise<MediaDoc | null> {
  const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
  let item = await mediaCol.findOne(query as any);
  if (!item && ObjectId.isValid(id)) {
    item = await mediaCol.findOne({ _id: id } as any);
  }
  if (!item) {
    item = await mediaCol.findOne({ driveFileId: id } as any);
  }
  return item;
}

/**
 * Permanent Delete Media: Deletes from Google Drive first, then deletes from MongoDB Atlas
 */
export async function deleteMedia(req: Request, res: Response, next: NextFunction) {
  try {
    const { id } = req.params;
    const mediaCol = await getCollection<MediaDoc>("media");
    const activityCol = await getCollection<ActivityLogDoc>("activityLogs");

    const item = await resolveMediaByAnyId(id, mediaCol);
    if (!item) {
      return sendError(res, "Media asset not found in database.", 404, "NOT_FOUND");
    }

    const result = await deleteSingleMediaCore(item, id, mediaCol);

    await activityCol.insertOne({
      projectId: item.projectId || null,
      actorId: req.user?.id || null,
      actorLabel: req.user?.fullName || "Owner / Studio Admin",
      action: "Permanently Deleted Media Asset",
      entity: "media",
      entityId: result.id,
      entityTitle: item.fileName,
      detail: result.driveDeleted
        ? `Deleted photo (${item.caption || item.driveFileId}) permanently from Google Drive & database`
        : `Removed photo (${item.caption || item.driveFileId}) from studio database. Note: Drive file could not be deleted (${result.driveErrorMsg}).`,
      createdAt: new Date(),
    });

    invalidatePublicCache();

    return sendSuccess(
      res,
      {
        deleted: true,
        id: result.id,
        driveDeleted: result.driveDeleted,
        warning: result.driveDeleted
          ? undefined
          : `Removed from studio website, but original Google Drive file could not be deleted due to permissions (${result.driveErrorMsg}).`,
      },
      result.driveDeleted
        ? "Media asset deleted permanently from Google Drive and database."
        : "Media asset removed from studio database and website.",
    );
  } catch (err) {
    next(err);
  }
}

/**
 * Bulk Permanent Delete Media: Deletes many photos at once from Google Drive and MongoDB
 */
export async function bulkDeleteMedia(req: Request, res: Response, next: NextFunction) {
  try {
    const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = Array.from(
      new Set(
        rawIds
          .map((v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : ""))
          .filter(Boolean),
      ),
    ) as string[];

    if (ids.length === 0) {
      return sendError(res, "Please select at least one photo to delete.", 400, "MISSING_IDS");
    }

    const mediaCol = await getCollection<MediaDoc>("media");
    const activityCol = await getCollection<ActivityLogDoc>("activityLogs");

    // Resolve all distinct target items first
    const resolvedItemsMap = new Map<string, { item: MediaDoc; rawId: string }>();
    for (const rawId of ids) {
      const item = await resolveMediaByAnyId(rawId, mediaCol);
      if (item) {
        const canonicalKey = String(item._id);
        if (!resolvedItemsMap.has(canonicalKey)) {
          resolvedItemsMap.set(canonicalKey, { item, rawId });
        }
      }
    }

    const targets = Array.from(resolvedItemsMap.values());
    if (targets.length === 0) {
      return sendError(res, "None of the selected media assets were found.", 404, "NOT_FOUND");
    }

    // Delete in bounded concurrent batches of 5 to balance speed & Drive API limits
    const BATCH_SIZE = 5;
    const deletedIds: string[] = [];
    const driveWarnings: string[] = [];
    let driveDeletedCount = 0;

    for (let i = 0; i < targets.length; i += BATCH_SIZE) {
      const batch = targets.slice(i, i + BATCH_SIZE);
      const batchResults = await Promise.all(
        batch.map(({ item, rawId }) => deleteSingleMediaCore(item, rawId, mediaCol)),
      );
      for (const r of batchResults) {
        deletedIds.push(r.id);
        if (r.driveDeleted) {
          driveDeletedCount++;
        } else if (r.driveErrorMsg) {
          driveWarnings.push(`${r.id}: ${r.driveErrorMsg}`);
        }
      }
    }

    await activityCol.insertOne({
      projectId: null,
      actorId: req.user?.id || null,
      actorLabel: req.user?.fullName || "Owner / Studio Admin",
      action: "Bulk Deleted Media Assets",
      entity: "media",
      entityId: deletedIds[0] || "",
      entityTitle: `${deletedIds.length} media assets`,
      detail: `Bulk deleted ${deletedIds.length} photo(s) (${driveDeletedCount} removed from Google Drive).`,
      createdAt: new Date(),
    });

    invalidatePublicCache();

    return sendSuccess(
      res,
      {
        deleted: true,
        deletedCount: deletedIds.length,
        requestedCount: ids.length,
        driveDeletedCount,
        deletedIds,
        driveWarnings: driveWarnings.length > 0 ? driveWarnings : undefined,
      },
      `Successfully deleted ${deletedIds.length} photo(s).`,
    );
  } catch (err) {
    next(err);
  }
}


/**
 * High-Speed Cached Proxy for Google Drive Images with Disk/Memory LRU & 304 Support
 */
export async function proxyDriveImage(req: Request, res: Response, next: NextFunction) {
  try {
    let { id } = req.params;
    if (!id || typeof id !== "string") {
      return sendError(res, "Invalid file ID", 400);
    }
    id = id.trim().replace(/^drive_media_/, "");

    const sz = (req.query.sz as string) || "orig";
    const cached = await getOrFetchCachedImage(id, sz);

    if (!cached) {
      return sendError(res, "Unable to load image from Google Drive source.", 404);
    }

    // Check ETag for 304 Not Modified
    if (req.headers["if-none-match"] && req.headers["if-none-match"] === cached.etag) {
      return res.status(304).end();
    }

    res.setHeader("Content-Type", cached.contentType);
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("ETag", cached.etag);
    res.setHeader("Last-Modified", cached.lastModified.toUTCString());
    res.setHeader("X-Cache-Status", cached.from);
    res.setHeader("Content-Length", cached.buffer.length.toString());

    return res.send(cached.buffer);
  } catch (err) {
    next(err);
  }
}


function streamLocalVideoFile(filePath: string, req: Request, res: Response): boolean {
  try {
    if (!fs.existsSync(filePath)) return false;
    const stat = fs.statSync(filePath);
    const fileSize = stat.size;
    const range = req.headers.range;

    if (range) {
      const parts = range.replace(/bytes=/, "").split("-");
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      const chunksize = end - start + 1;
      const file = fs.createReadStream(filePath, { start, end });
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${fileSize}`,
        "Accept-Ranges": "bytes",
        "Content-Length": chunksize,
        "Content-Type": "video/mp4",
        "Content-Disposition": "inline",
        "Cache-Control": "public, max-age=86400",
      });
      file.pipe(res);
    } else {
      res.writeHead(200, {
        "Content-Length": fileSize,
        "Content-Type": "video/mp4",
        "Content-Disposition": "inline",
        "Accept-Ranges": "bytes",
        "Cache-Control": "public, max-age=86400",
      });
      fs.createReadStream(filePath).pipe(res);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Stream Google Drive Video with Byte-Range & Inline Playback support
 */
export async function streamVideo(req: Request, res: Response, next: NextFunction) {
  try {
    let { id } = req.params;
    if (!id || typeof id !== "string") {
      return sendError(res, "Invalid video ID", 400);
    }
    id = id.trim().replace(/^drive_media_/, "");

    const localMap: Record<string, string> = {
      "11E8B_lIp0tP7p19agB-AE7cg499W7nWc": "architectural-film-01.mp4",
      "12S56ct9HKchc4qP44WfHlu7itB58qUm_": "architectural-film-02.mp4",
      "1DMaemNi3O0jRhHrDVJO8VCpahlIwk9mt": "architectural-film-03.mp4",
    };

    const localFileName = localMap[id];
    if (localFileName) {
      const candidates = [
        path.resolve(process.cwd(), "frontend/public/videos", localFileName),
        path.resolve(process.cwd(), "../frontend/public/videos", localFileName),
        path.resolve(process.cwd(), "public/videos", localFileName),
      ];
      for (const p of candidates) {
        if (streamLocalVideoFile(p, req, res)) {
          return;
        }
      }
    }

    const drive = getGoogleDriveClient();
    if (!drive) {
      // Fall back to primary architectural film if available
      const fallbackCandidates = [
        path.resolve(process.cwd(), "frontend/public/videos/architectural-film-01.mp4"),
        path.resolve(process.cwd(), "../frontend/public/videos/architectural-film-01.mp4"),
      ];
      for (const fb of fallbackCandidates) {
        if (streamLocalVideoFile(fb, req, res)) return;
      }
      return sendError(res, "Video service unavailable.", 503);
    }

    const headers: Record<string, string> = {};
    if (req.headers.range) {
      headers.Range = req.headers.range;
    }

    try {
      const auth = (drive.context._options.auth as any);
      let token = "";
      if (auth && typeof auth.getAccessToken === "function") {
        const tokenRes = await auth.getAccessToken();
        token = tokenRes?.token || "";
      }

      const driveRes = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...headers,
        },
      });

      if (!driveRes.ok) {
        return sendError(res, "Unable to stream upstream Google Drive video.", driveRes.status === 404 ? 404 : 502);
      }

      const status = driveRes.status;
      res.status(status);

      for (const [key, val] of driveRes.headers.entries()) {
        if (["content-type", "content-length", "content-range", "accept-ranges"].includes(key.toLowerCase())) {
          res.setHeader(key, val);
        }
      }
      if (!driveRes.headers.get("accept-ranges")) {
        res.setHeader("Accept-Ranges", "bytes");
      }
      res.setHeader("Content-Disposition", "inline");
      res.setHeader("Cache-Control", "public, max-age=3600");

      if (driveRes.body) {
        const reader = driveRes.body.getReader();
        let clientClosed = false;
        const onClose = () => {
          clientClosed = true;
          reader.cancel().catch(() => {});
        };
        req.on("close", onClose);
        try {
          while (!clientClosed) {
            const { done, value } = await reader.read();
            if (done || clientClosed) break;
            res.write(value);
          }
          if (!res.writableEnded) res.end();
        } finally {
          req.off("close", onClose);
        }
      } else {
        res.end();
      }
    } catch {
      if (!res.headersSent) {
        return sendError(res, "Video playback error.", 500);
      }
      if (!res.writableEnded) res.end();
    }
  } catch (err) {
    next(err);
  }
}


/**
 * 1-Click Connect Google Drive OAuth: Generates Google OAuth authorization URL
 */
export async function getGoogleOAuthUrlHandler(req: Request, res: Response) {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
    return sendError(
      res,
      "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in backend/.env before connecting.",
      400,
    );
  }

  const redirectUri = env.GOOGLE_REDIRECT_URI || `${req.protocol}://${req.get("host")}/api/media/oauth-callback`;
  const { google } = await import("googleapis");
  const oauth2Client = new google.auth.OAuth2(
    GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET,
    redirectUri,
  );

  const authUrl = oauth2Client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: ["https://www.googleapis.com/auth/drive"],
  });

  if (req.query.redirect === "true" || req.query.direct === "true") {
    return res.redirect(authUrl);
  }

  return sendSuccess(res, { authUrl, redirectUri });
}

/**
 * Google Drive OAuth Callback: Captures refresh token and writes to backend/.env
 */
export async function googleOAuthCallbackHandler(req: Request, res: Response) {
  try {
    const code = req.query.code as string;
    if (!code) {
      return res.status(400).send("<h3>Authorization code missing. Please try connecting again.</h3>");
    }

    const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = env;
    const redirectUri = env.GOOGLE_REDIRECT_URI || `${req.protocol}://${req.get("host")}/api/media/oauth-callback`;
    const { google } = await import("googleapis");

    let oauth2Client = new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, redirectUri);
    let tokens: any = null;

    try {
      const tokenRes = await oauth2Client.getToken(code);
      tokens = tokenRes.tokens;
    } catch (tokenErr: any) {
      // If error is invalid_client, test alternative I/l capitalization in secret
      const altSecret = GOOGLE_CLIENT_SECRET.includes("snle")
        ? GOOGLE_CLIENT_SECRET.replace("snle", "snIe")
        : GOOGLE_CLIENT_SECRET.replace("snIe", "snle");

      if (altSecret !== GOOGLE_CLIENT_SECRET) {
        try {
          const altOauth = new google.auth.OAuth2(GOOGLE_CLIENT_ID, altSecret, redirectUri);
          const altRes = await altOauth.getToken(code);
          tokens = altRes.tokens;
          // Update env with working secret
          (env as any).GOOGLE_CLIENT_SECRET = altSecret;
          const fs = await import("fs");
          const path = await import("path");
          const envPath = path.resolve(process.cwd(), ".env");
          let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";
          envContent = envContent.replace(/^GOOGLE_CLIENT_SECRET=.*$/m, `GOOGLE_CLIENT_SECRET=${altSecret}`);
          fs.writeFileSync(envPath, envContent.trim() + "\n", "utf-8");
        } catch {
          throw tokenErr;
        }
      } else {
        throw tokenErr;
      }
    }

    const refreshToken = tokens?.refresh_token;

    if (!refreshToken) {
      return res.send(`
        <div style="font-family: sans-serif; text-align: center; padding: 40px;">
          <h2>Drive Connected!</h2>
          <p>Account already authorized. If you need a new token, revoke access in Google Account Settings and retry.</p>
          <a href="${env.FRONTEND_URL}/studio/media" style="padding: 10px 20px; background: #000; color: #fff; text-decoration: none; border-radius: 6px;">Return to Media Studio</a>
        </div>
      `);
    }

    // Persist to .env
    const fs = await import("fs");
    const path = await import("path");
    const envPath = path.resolve(process.cwd(), ".env");
    let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";

    const updateOrAppend = (key: string, val: string) => {
      const regex = new RegExp(`^${key}=.*$`, "m");
      if (regex.test(envContent)) {
        envContent = envContent.replace(regex, `${key}=${val}`);
      } else {
        envContent += `\n${key}=${val}`;
      }
    };

    updateOrAppend("GOOGLE_REFRESH_TOKEN", refreshToken);
    fs.writeFileSync(envPath, envContent.trim() + "\n", "utf-8");

    // Update in-memory env
    (env as any).GOOGLE_REFRESH_TOKEN = refreshToken;

    // Reset drive client to immediately pick up fresh token
    resetGoogleDriveClient();

    console.log("✅ [Google Drive OAuth] Permanent refresh token received and saved to backend/.env!");

    return res.redirect(`${env.FRONTEND_URL}/studio/media?drive_connected=true`);
  } catch (err: any) {
    console.error("[Google Drive OAuth Callback Error]:", err?.response?.data || err?.message || err);
    return res.status(500).send(`
      <div style="font-family: sans-serif; max-width: 600px; margin: 50px auto; padding: 30px; border: 1px solid #ddd; border-radius: 8px;">
        <h3 style="color: #d32f2f;">Failed to complete Google Drive connection</h3>
        <p><strong>Error:</strong> ${err?.message || "invalid_client"}</p>
        <p style="font-size: 13px; color: #666;">Make sure the Client Secret in backend/.env matches the OAuth 2.0 Client in Google Cloud Console.</p>
        <a href="${env.FRONTEND_URL}/studio/media" style="display: inline-block; margin-top: 15px; padding: 8px 16px; background: #333; color: #fff; text-decoration: none; border-radius: 4px;">Back to Media Vault</a>
      </div>
    `);
  }
}

/**
 * Sync / Import All Photos from Google Drive Folder into MongoDB Database
 */
export async function syncGoogleDriveMediaHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const drive = getGoogleDriveClient();
    if (!drive) {
      return sendError(res, "Google Drive is not authenticated. Please connect Google Drive first.", 400);
    }

    // Build list of active Google Drive clients (OAuth + Service Account)
    const clients: Array<{ name: string; client: any }> = [{ name: "OAuth Client", client: drive }];

    if (env.GOOGLE_CLIENT_EMAIL && env.GOOGLE_PRIVATE_KEY) {
      try {
        let key = env.GOOGLE_PRIVATE_KEY;
        if (key.startsWith('"') && key.endsWith('"')) {
          try { key = JSON.parse(key); } catch {}
        }
        key = key.replace(/\\n/g, "\n");
        const { google } = await import("googleapis");
        const saAuth = new google.auth.JWT({
          email: env.GOOGLE_CLIENT_EMAIL,
          key,
          scopes: ["https://www.googleapis.com/auth/drive"],
        });
        const saDrive = google.drive({ version: "v3", auth: saAuth });
        clients.push({ name: "Service Account", client: saDrive });
      } catch (saInitErr) {
        console.warn("[Sync Drive] Service Account init note:", saInitErr);
      }
    }

    const mediaCol = await getCollection<MediaDoc>("media");

    const foldersToScan = Array.from(
      new Set([
        "1ix9RDbXHK0JVqsxPyfxYL8M1bCdHdBze",
        "1mJeS8ys-QKNeKHkIjkkXV13d8WfwmDmz",
        env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
      ].filter(Boolean)),
    );

    const CATEGORY_CYCLE = [
      "Living & Salon",
      "Master Bedroom & Suites",
      "Dining & Show Kitchen",
      "Foyer & Architectural Joinery",
      "Courtyard & Terraces",
      "Bath & Spa Sanctuary",
    ];

    const allDriveFilesMap = new Map<string, any>();

    for (const { name, client } of clients) {
      // 1. Scan explicit and nested folders
      for (const folderId of foldersToScan) {
        if (!folderId) continue;
        try {
          let pageToken: string | undefined = undefined;
          do {
            const listRes: any = await client.files.list({
              q: `'${folderId}' in parents and trashed = false`,
              fields: "nextPageToken, files(id, name, mimeType, size, webViewLink, webContentLink, createdTime, parents)",
              supportsAllDrives: true,
              includeItemsFromAllDrives: true,
              pageSize: 100,
              pageToken,
            });

            if (listRes.data.files) {
              for (const file of listRes.data.files) {
                if (file.mimeType === "application/vnd.google-apps.folder") {
                  if (!foldersToScan.includes(file.id)) {
                    foldersToScan.push(file.id);
                  }
                } else if (
                  file.mimeType &&
                  (file.mimeType.startsWith("image/") || file.mimeType.startsWith("video/"))
                ) {
                  if (!allDriveFilesMap.has(file.id)) {
                    allDriveFilesMap.set(file.id, { ...file, parentFolderId: folderId });
                  }
                }
              }
            }
            pageToken = listRes.data.nextPageToken || undefined;
          } while (pageToken);
        } catch (scanErr: any) {
          console.warn(`[Sync Drive] Scan note for folder ${folderId} with ${name}:`, scanErr?.message);
        }
      }

      // 2. Global search for all reachable image and video assets
      try {
        let pageToken: string | undefined = undefined;
        do {
          const listRes: any = await client.files.list({
            q: "trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')",
            fields: "nextPageToken, files(id, name, mimeType, size, webViewLink, webContentLink, createdTime, parents)",
            supportsAllDrives: true,
            includeItemsFromAllDrives: true,
            pageSize: 100,
            pageToken,
          });

          if (listRes.data.files) {
            for (const file of listRes.data.files) {
              if (!allDriveFilesMap.has(file.id)) {
                allDriveFilesMap.set(file.id, {
                  ...file,
                  parentFolderId: file.parents?.[0] || env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
                });
              }
            }
          }
          pageToken = listRes.data.nextPageToken || undefined;
        } while (pageToken);
      } catch (globalErr: any) {
        console.warn(`[Sync Drive] Global media search note with ${name}:`, globalErr?.message);
      }
    }

    const allDriveFiles = Array.from(allDriveFilesMap.values());
    let addedCount = 0;
    let existingCount = 0;

    for (let i = 0; i < allDriveFiles.length; i++) {
      const file = allDriveFiles[i];
      const existing = await mediaCol.findOne({ driveFileId: file.id });

      if (existing) {
        existingCount++;
        continue;
      }

      const assignedCategory = CATEGORY_CYCLE[i % CATEGORY_CYCLE.length];
      const cleanTitle = file.name
        .replace(/\.[^/.]+$/, "")
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (c: string) => c.toUpperCase());

      const isVideo = file.mimeType.startsWith("video/");
      const mediaDoc: any = {
        projectId: "altamount-penthouse",
        projectTitle: "The Altamount Penthouse",
        roomId: null,
        fileName: file.name,
        title: cleanTitle || `Architectural Work #${i + 1}`,
        driveFileId: file.id,
        driveFolderId: file.parentFolderId,
        driveUrl: `https://lh3.googleusercontent.com/d/${file.id}`,
        thumbnailUrl: `https://drive.google.com/thumbnail?id=${file.id}&sz=w1600`,
        mimeType: file.mimeType,
        mediaType: isVideo ? "video" : "image",
        size: parseInt(file.size || "0", 10),
        category: assignedCategory,
        caption: cleanTitle,
        alt: cleanTitle,
        tags: ["Google Drive Vault", assignedCategory, "Bespoke Architecture"],
        visibility: "website",
        isFeatured: i < 12,
        isHomepageVisible: true,
        homepageOrder: i + 1,
        sortOrder: i,
        uploadedBy: "Google Drive Sync",
        status: "active",
        createdAt: file.createdTime ? new Date(file.createdTime) : new Date(),
        updatedAt: new Date(),
      };

      await mediaCol.insertOne(mediaDoc);
      addedCount++;
    }

    const totalNow = await mediaCol.countDocuments({});

    return sendSuccess(
      res,
      {
        totalDriveFiles: allDriveFiles.length,
        newlyAdded: addedCount,
        existing: existingCount,
        totalInDatabase: totalNow,
      },
      `Synchronized ${allDriveFiles.length} files from Google Drive vault. ${addedCount} new photo(s) added!`,
    );
  } catch (err) {
    next(err);
  }
}

/**
 * Serves locally stored fallback media files with caching
 */
export async function serveLocalMedia(req: Request, res: Response) {
  try {
    const { filename } = req.params;
    if (!filename || filename.includes("..")) {
      return res.status(400).send("Invalid filename");
    }

    const fs = await import("fs");
    const path = await import("path");

    // Search across possible uploads directories
    const candidatePaths = [
      path.resolve(process.cwd(), "uploads", filename),
      path.resolve(process.cwd(), "backend", "uploads", filename),
      path.resolve(process.cwd(), "..", "backend", "uploads", filename),
    ];

    let foundPath: string | null = null;
    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        foundPath = p;
        break;
      }
    }

    if (!foundPath) {
      return res.status(404).send("File not found");
    }

    const ext = path.extname(filename).toLowerCase();
    const mimeMap: Record<string, string> = {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".gif": "image/gif",
      ".mp4": "video/mp4",
      ".webm": "video/webm",
      ".mov": "video/quicktime",
    };

    res.setHeader("Content-Type", mimeMap[ext] || "application/octet-stream");
    res.setHeader("Cache-Control", "public, max-age=86400, immutable");
    return fs.createReadStream(foundPath).pipe(res);
  } catch (err: any) {
    return res.status(500).send(err?.message || "Internal server error");
  }
}

/**
 * Step A: Initiate Google Drive Resumable Upload Session (Admin only)
 */
export async function initResumableUploadHandler(req: Request, res: Response, next: NextFunction) {
  const opId = crypto.randomUUID().slice(0, 8);
  const tStart = Date.now();
  try {
    const { fileName, mimeType, fileSize, projectTitle, visibility = "website" } = req.body || {};

    if (!fileName || typeof fileName !== "string") {
      return sendError(res, "File name is required.", 400, "MISSING_FILE_NAME");
    }

    const sizeNum = Number(fileSize || 0);
    if (!Number.isFinite(sizeNum) || sizeNum <= 0) {
      return sendError(res, "Valid file size is required.", 400, "INVALID_FILE_SIZE");
    }

    const rawMime = typeof mimeType === "string" ? mimeType.toLowerCase().trim() : "";
    const isVideo = ALLOWED_VIDEO_MIMES.includes(rawMime) || rawMime.startsWith("video/") || VIDEO_EXT_REGEX.test(fileName);
    const isImage = !isVideo && (ALLOWED_IMAGE_MIMES.includes(rawMime) || rawMime.startsWith("image/") || IMAGE_EXT_REGEX.test(fileName));

    if (!isImage && !isVideo) {
      return sendError(
        res,
        `Unsupported file type '${rawMime || "unknown"}'. Supported: JPG, PNG, WEBP, GIF, MP4, WEBM, MOV.`,
        400,
        "INVALID_FILE_TYPE",
      );
    }

    if (isImage && sizeNum > MAX_IMAGE_SIZE) {
      return sendError(res, `Image ${fileName} exceeds 50MB limit.`, 400, "FILE_TOO_LARGE");
    }
    if (isVideo && sizeNum > MAX_VIDEO_SIZE) {
      return sendError(res, `Video ${fileName} exceeds 150MB limit.`, 400, "FILE_TOO_LARGE");
    }

    const sanitizedName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const cleanFileName = `${Date.now()}-${sanitizedName}`;
    const mediaType: "image" | "video" = isVideo ? "video" : "image";
    const resolvedMime = rawMime || (isVideo ? "video/mp4" : "image/jpeg");

    const originHeader = typeof req.headers.origin === "string" ? req.headers.origin : env.FRONTEND_URL;

    const tDrive = Date.now();
    const session = await createResumableUploadSession({
      fileName: cleanFileName,
      mimeType: resolvedMime,
      fileSize: sizeNum,
      projectTitle: projectTitle || "General",
      mediaType,
      origin: originHeader,
    });
    const driveSessionMs = Date.now() - tDrive;

    console.info(
      JSON.stringify({
        event: "UPLOAD_TIMING",
        opId,
        stage: "resumable-session",
        mediaType,
        fileSize: sizeNum,
        driveSessionMs,
        totalMs: Date.now() - tStart,
      }),
    );

    return sendSuccess(res, {
      sessionUrl: session.sessionUrl,
      cleanFileName: session.cleanFileName,
      targetFolderId: session.targetFolderId,
      mediaType,
      isPublic: visibility === "website" || visibility === "client_only",
    });
  } catch (err: any) {
    console.warn(
      JSON.stringify({
        event: "UPLOAD_TIMING_ERROR",
        opId,
        stage: "resumable-session",
        totalMs: Date.now() - tStart,
        message: err?.message,
      }),
    );
    const msg = err?.message || "Failed to initialize Google Drive upload session.";
    if (msg.includes("quota") || msg.includes("storageQuotaExceeded")) {
      return sendError(res, "Google Drive quota exceeded.", 507, "DRIVE_QUOTA_EXCEEDED");
    }
    if (msg.includes("invalid_grant") || msg.includes("401")) {
      return sendError(res, "Google Drive authentication expired.", 401, "DRIVE_AUTH_EXPIRED");
    }
    return next(err);
  }
}

/**
 * Step B helper: Query last confirmed byte offset from Google Drive resumable session
 */
export async function resumableUploadStatusHandler(req: Request, res: Response, next: NextFunction) {
  const opId = crypto.randomUUID().slice(0, 8);
  const tStart = Date.now();
  try {
    const { sessionUrl, totalSize } = req.body || {};
    if (!sessionUrl || typeof sessionUrl !== "string") {
      return sendError(res, "sessionUrl is required.", 400, "MISSING_SESSION_URL");
    }
    const totalNum = Number(totalSize || 0);
    if (!Number.isFinite(totalNum) || totalNum <= 0) {
      return sendError(res, "Valid totalSize is required.", 400, "INVALID_FILE_SIZE");
    }

    const status = await queryResumableUploadStatus(sessionUrl, totalNum);
    console.info(
      JSON.stringify({
        event: "UPLOAD_TIMING",
        opId,
        stage: "resumable-status",
        completed: status.completed,
        expired: status.expired,
        uploadedBytes: status.uploadedBytes,
        totalMs: Date.now() - tStart,
      }),
    );
    return sendSuccess(res, status);
  } catch (err) {
    next(err);
  }
}

/**
 * Step D: Idempotent finalization — set Drive permissions and save MongoDB metadata
 */
export async function completeResumableUploadHandler(req: Request, res: Response, next: NextFunction) {
  const opId = crypto.randomUUID().slice(0, 8);
  const tStart = Date.now();
  try {
    const {
      driveFileId,
      driveFolderId,
      fileName,
      mimeType,
      size,
      projectId,
      projectTitle,
      roomId,
      category = "Living & Salon",
      categoryId,
      title,
      caption,
      alt,
      tags,
      visibility = "website",
      isFeatured = false,
      isHomepageVisible = true,
      homepageOrder,
      sortOrder = 0,
    } = req.body || {};

    if (!driveFileId || typeof driveFileId !== "string") {
      return sendError(res, "driveFileId is required.", 400, "MISSING_DRIVE_FILE_ID");
    }

    const cleanId = driveFileId.trim();
    const cleanFolderId =
      typeof driveFolderId === "string" && driveFolderId.trim() ? driveFolderId.trim() : undefined;

    const tDbGet = Date.now();
    const mediaCol = await getCollection<MediaDoc>("media");
    const existing = await mediaCol.findOne({ driveFileId: cleanId });
    const dbCheckMs = Date.now() - tDbGet;

    // Idempotency guard: never create duplicate MongoDB records for the same Drive file
    if (existing) {
      console.info(
        JSON.stringify({
          event: "UPLOAD_TIMING",
          opId,
          stage: "resumable-complete",
          driveFileId: cleanId,
          idempotentHit: true,
          dbCheckMs,
          totalMs: Date.now() - tStart,
        }),
      );
      return sendSuccess(
        res,
        {
          ...existing,
          id: String(existing._id),
          _id: String(existing._id),
        },
        "Media metadata already recorded.",
        200,
      );
    }

    const isVideo =
      (typeof mimeType === "string" && mimeType.toLowerCase().startsWith("video/")) ||
      (typeof fileName === "string" && VIDEO_EXT_REGEX.test(fileName));
    const mediaType: "image" | "video" = isVideo ? "video" : "image";
    const isPublic = visibility === "website" || visibility === "client_only";

    const [driveMeta, canonicalCat] = await Promise.all([
      finalizeDriveFilePermissions(cleanId, isPublic, cleanFolderId),
      resolveCanonicalCategory({
        categoryId: typeof categoryId === "string" ? categoryId : undefined,
        category: typeof category === "string" ? category : undefined,
      }).catch(() => null),
    ]);

    const resolvedCategory =
      canonicalCat?.categoryName ||
      (typeof category === "string" && category.trim() ? category.trim() : isVideo ? "Videos" : "Living & Salon");
    const resolvedCategoryId = canonicalCat?.categoryId || (typeof categoryId === "string" && categoryId.trim() ? categoryId.trim() : null);
    const resolvedCategorySlug = canonicalCat?.categorySlug || normalizeCategorySlug(resolvedCategory);

    const parsedTags = Array.isArray(tags)
      ? tags
      : typeof tags === "string"
        ? tags.split(",").map((t: string) => t.trim()).filter(Boolean)
        : ["Google Drive Vault", "Studio Photography"];

    const displayName = typeof fileName === "string" && fileName.trim() ? fileName.trim() : `Media-${cleanId}`;
    const itemTitle =
      typeof title === "string" && title.trim()
        ? title.trim()
        : displayName.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");

    const now = new Date();
    const mediaDoc: any = {
      projectId: projectId || "altamount-penthouse",
      projectTitle: projectTitle || "The Altamount Penthouse",
      roomId: roomId || null,
      fileName: displayName,
      title: itemTitle,
      caption: caption || itemTitle,
      alt: alt || caption || itemTitle,
      category: resolvedCategory,
      categoryId: resolvedCategoryId,
      categorySlug: resolvedCategorySlug,
      mediaType,
      mimeType: mimeType || (isVideo ? "video/mp4" : "image/jpeg"),
      size: Number(size || 0),
      driveFileId: cleanId,
      driveFolderId: driveMeta.driveFolderId || env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
      driveUrl: driveMeta.directUrl,
      thumbnailUrl: driveMeta.thumbnailUrl,
      webViewLink: driveMeta.webViewLink,
      webContentLink: driveMeta.webContentLink,
      tags: parsedTags,
      visibility,
      isFeatured: isFeatured === true || isFeatured === "true",
      isHomepageVisible: isHomepageVisible !== false && isHomepageVisible !== "false",
      homepageOrder: homepageOrder !== undefined ? Number(homepageOrder) : 999,
      sortOrder: Number(sortOrder || 0),
      createdAt: now,
      updatedAt: now,
    };

    const tInsert = Date.now();
    let created: any;
    try {
      const insertRes = await mediaCol.insertOne(mediaDoc);
      created = {
        ...mediaDoc,
        _id: String(insertRes.insertedId),
        id: String(insertRes.insertedId),
      };
    } catch (insertErr: any) {
      if (insertErr?.code === 11000) {
        const dup = await mediaCol.findOne({ driveFileId: cleanId });
        if (dup) {
          created = { ...dup, _id: String(dup._id), id: String(dup._id) };
        } else {
          throw insertErr;
        }
      } else {
        throw insertErr;
      }
    }
    const dbInsertMs = Date.now() - tInsert;

    const tCache = Date.now();
    invalidatePublicCache();
    const cacheMs = Date.now() - tCache;

    console.info(
      JSON.stringify({
        event: "UPLOAD_TIMING",
        opId,
        stage: "resumable-complete",
        driveFileId: cleanId,
        idempotentHit: false,
        skippedDriveMeta: Boolean(cleanFolderId),
        dbCheckMs,
        drivePermMs: driveMeta.timings.drivePermMs,
        driveMetaMs: driveMeta.timings.driveMetaMs,
        dbInsertMs,
        cacheMs,
        totalMs: Date.now() - tStart,
      }),
    );

    return sendSuccess(res, created, "Uploaded to Google Drive and saved to MongoDB.", 201);
  } catch (err: any) {
    console.warn(
      JSON.stringify({
        event: "UPLOAD_TIMING_ERROR",
        opId,
        stage: "resumable-complete",
        totalMs: Date.now() - tStart,
        message: err?.message,
      }),
    );
    next(err);
  }
}




