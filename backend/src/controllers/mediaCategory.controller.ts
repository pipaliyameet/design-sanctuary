import { Request, Response, NextFunction } from "express";
import { ObjectId } from "mongodb";
import { getCollection } from "../config/database.js";
import { ActivityLogDoc, MediaCategoryDoc, MediaDoc, SiteSettingsDoc } from "../models/types.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { invalidatePublicCache } from "./public.controller.js";

export const DEFAULT_MEDIA_CATEGORIES: Array<{ name: string; label: string; sortOrder: number }> = [
  { name: "Living & Salon", label: "Living & Salon", sortOrder: 1 },
  { name: "Master Bedroom & Suites", label: "Master Bedroom", sortOrder: 2 },
  { name: "Dining & Show Kitchen", label: "Dining & Kitchen", sortOrder: 3 },
  { name: "Foyer & Architectural Joinery", label: "Foyer & Joinery", sortOrder: 4 },
  { name: "Courtyard & Terraces", label: "Courtyard & Terraces", sortOrder: 5 },
  { name: "Bath & Spa Sanctuary", label: "Bath & Spa", sortOrder: 6 },
  { name: "Bespoke Materials & Lighting", label: "Materials & Lighting", sortOrder: 7 },
  { name: "Videos", label: "Videos", sortOrder: 8 },
];

const RESERVED_CATEGORY_NAMES = new Set(["all", "homepage", "uncategorized"]);

export function normalizeCategorySlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeSlug(name: string): string {
  return normalizeCategorySlug(name);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Resolves a canonical category record by ID, slug, or case-insensitive trimmed name.
 */
export async function resolveCanonicalCategory(input: {
  categoryId?: string | null;
  category?: string | null;
}): Promise<{ categoryId: string; categoryName: string; categorySlug: string } | null> {
  const catCol = await getCollection<MediaCategoryDoc>("mediaCategories");
  const rawId = typeof input.categoryId === "string" ? input.categoryId.trim() : "";
  const rawName = typeof input.category === "string" ? input.category.trim() : "";

  if (rawId) {
    const query = ObjectId.isValid(rawId) ? { _id: new ObjectId(rawId) } : { _id: rawId };
    const byId = await catCol.findOne(query as any);
    if (byId) {
      return {
        categoryId: String(byId._id),
        categoryName: byId.name,
        categorySlug: byId.slug || normalizeCategorySlug(byId.name),
      };
    }
  }

  if (rawName && !RESERVED_CATEGORY_NAMES.has(rawName.toLowerCase())) {
    const slug = normalizeCategorySlug(rawName);
    const byNameOrSlug = await catCol.findOne({
      $or: [
        { name: { $regex: `^\\s*${escapeRegex(rawName)}\\s*$`, $options: "i" } },
        ...(slug ? [{ slug }] : []),
      ],
    } as any);
    if (byNameOrSlug) {
      return {
        categoryId: String(byNameOrSlug._id),
        categoryName: byNameOrSlug.name,
        categorySlug: byNameOrSlug.slug || normalizeCategorySlug(byNameOrSlug.name),
      };
    }
  }

  return null;
}

/**
 * Ensures initial default categories (plus any existing media categories) are seeded once.
 */
export async function ensureMediaCategoriesSeeded(): Promise<void> {
  const catCol = await getCollection<MediaCategoryDoc>("mediaCategories");
  const settingsCol = await getCollection<SiteSettingsDoc>("siteSettings");

  const existingCount = await catCol.countDocuments({});
  if (existingCount > 0) {
    // Ensure a built-in "Videos" category is seeded once on existing installations
    const videosSeedFlag = await settingsCol.findOne({ key: "videosCategorySeeded" });
    if (videosSeedFlag?.value !== true) {
      const existingVideos = await catCol.findOne({
        name: { $regex: "^videos?$", $options: "i" },
      } as any);
      const now = new Date();
      if (!existingVideos) {
        const lastCat = await catCol.find({}).sort({ sortOrder: -1 }).limit(1).toArray();
        const maxOrder = lastCat[0]?.sortOrder ?? 0;
        await catCol.insertOne({
          name: "Videos",
          label: "Videos",
          slug: "videos",
          sortOrder: maxOrder + 1,
          createdAt: now,
          updatedAt: now,
        } as any);
      }
      await settingsCol.updateOne(
        { key: "videosCategorySeeded" },
        { $set: { key: "videosCategorySeeded", value: true, updatedAt: now } },
        { upsert: true },
      );
    }
    return;
  }

  const initFlag = await settingsCol.findOne({ key: "mediaCategoriesInitialized" });
  if (initFlag?.value === true) {
    return;
  }

  const now = new Date();
  const seedDocs: MediaCategoryDoc[] = DEFAULT_MEDIA_CATEGORIES.map((c) => ({
    name: c.name,
    label: c.label,
    slug: normalizeSlug(c.name),
    sortOrder: c.sortOrder,
    createdAt: now,
    updatedAt: now,
  }));

  const seenNames = new Set(seedDocs.map((c) => c.name.toLowerCase()));

  // Include any non-standard categories already present on media documents
  try {
    const mediaCol = await getCollection<MediaDoc>("media");
    const mediaDocs = await mediaCol.find({}, { projection: { category: 1 } }).toArray();
    let nextOrder = seedDocs.length + 1;
    for (const m of mediaDocs) {
      const rawName = typeof m.category === "string" ? m.category.trim() : "";
      if (!rawName || RESERVED_CATEGORY_NAMES.has(rawName.toLowerCase())) continue;
      if (!seenNames.has(rawName.toLowerCase())) {
        seenNames.add(rawName.toLowerCase());
        seedDocs.push({
          name: rawName,
          label: rawName,
          slug: normalizeSlug(rawName),
          sortOrder: nextOrder++,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
  } catch {
    // Non-fatal if media scan fails during seed
  }

  if (seedDocs.length > 0) {
    await catCol.insertMany(seedDocs as any);
  }
  await settingsCol.updateOne(
    { key: "mediaCategoriesInitialized" },
    { $set: { key: "mediaCategoriesInitialized", value: true, updatedAt: now } },
    { upsert: true },
  );
  await settingsCol.updateOne(
    { key: "videosCategorySeeded" },
    { $set: { key: "videosCategorySeeded", value: true, updatedAt: now } },
    { upsert: true },
  );
}

/**
 * Returns managed categories ordered by sortOrder along with live photo & video counts.
 */
export async function getManagedMediaCategories(): Promise<{
  categories: Array<MediaCategoryDoc & { id: string; photoCount: number }>;
  uncategorizedCount: number;
}> {
  await ensureMediaCategoriesSeeded();

  const [catCol, mediaCol] = await Promise.all([
    getCollection<MediaCategoryDoc>("mediaCategories"),
    getCollection<MediaDoc>("media"),
  ]);

  const [categoryDocs, mediaDocs] = await Promise.all([
    catCol.find({}).sort({ sortOrder: 1, createdAt: 1 }).toArray(),
    mediaCol.find({}, { projection: { category: 1, categoryId: 1, mediaType: 1, mimeType: 1 } }).toArray(),
  ]);

  const countsById = new Map<string, number>();
  const countsByCategory = new Map<string, number>();
  const managedIds = new Set(categoryDocs.map((c) => String(c._id)));
  const managedNamesLower = new Set(categoryDocs.map((c) => c.name.trim().toLowerCase()));
  const hasVideosCategory = managedNamesLower.has("videos");
  let uncategorizedCount = 0;

  for (const m of mediaDocs) {
    const rawCatId = typeof (m as any).categoryId === "string" ? (m as any).categoryId.trim() : "";
    const rawCat = typeof m.category === "string" ? m.category.trim() : "";
    const isVideoAsset =
      m.mediaType === "video" ||
      (typeof m.mimeType === "string" && m.mimeType.startsWith("video/"));

    if (isVideoAsset && hasVideosCategory) {
      countsByCategory.set("videos", (countsByCategory.get("videos") || 0) + 1);
      if (rawCatId && managedIds.has(rawCatId)) {
        const catDoc = categoryDocs.find((c) => String(c._id) === rawCatId);
        if (catDoc && catDoc.name.trim().toLowerCase() !== "videos") {
          countsById.set(rawCatId, (countsById.get(rawCatId) || 0) + 1);
        }
      } else {
        const key = rawCat.toLowerCase();
        if (rawCat && key !== "videos" && key !== "uncategorized" && managedNamesLower.has(key)) {
          countsByCategory.set(key, (countsByCategory.get(key) || 0) + 1);
        }
      }
      continue;
    }

    if (rawCatId && managedIds.has(rawCatId)) {
      countsById.set(rawCatId, (countsById.get(rawCatId) || 0) + 1);
      continue;
    }

    if (!rawCat || rawCat.toLowerCase() === "uncategorized" || !managedNamesLower.has(rawCat.toLowerCase())) {
      uncategorizedCount++;
      continue;
    }
    const key = rawCat.toLowerCase();
    countsByCategory.set(key, (countsByCategory.get(key) || 0) + 1);
  }

  const categories = categoryDocs.map((c) => ({
    ...c,
    id: String(c._id),
    _id: String(c._id),
    photoCount: (countsById.get(String(c._id)) || 0) + (countsByCategory.get(c.name.trim().toLowerCase()) || 0),
  }));

  return { categories, uncategorizedCount };
}

/**
 * GET /api/media/categories
 */
export async function listMediaCategories(_req: Request, res: Response, next: NextFunction) {
  try {
    const data = await getManagedMediaCategories();
    return sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/media/categories
 */
export async function createMediaCategory(req: Request, res: Response, next: NextFunction) {
  try {
    await ensureMediaCategoriesSeeded();

    const rawName = typeof req.body?.name === "string" ? req.body.name.trim() : "";
    const rawLabel = typeof req.body?.label === "string" ? req.body.label.trim() : "";

    if (!rawName) {
      return sendError(res, "Category name is required.", 400, "INVALID_CATEGORY_NAME");
    }
    if (RESERVED_CATEGORY_NAMES.has(rawName.toLowerCase())) {
      return sendError(res, `"${rawName}" is a reserved filter name.`, 400, "RESERVED_CATEGORY_NAME");
    }

    const catCol = await getCollection<MediaCategoryDoc>("mediaCategories");
    const existing = await catCol.findOne({
      name: { $regex: `^${escapeRegex(rawName)}$`, $options: "i" },
    } as any);

    if (existing) {
      return sendError(res, `Category "${rawName}" already exists.`, 400, "DUPLICATE_CATEGORY");
    }

    const allCats = await catCol.find({}).sort({ sortOrder: -1 }).limit(1).toArray();
    const maxOrder = allCats[0]?.sortOrder ?? 0;

    const now = new Date();
    const doc: MediaCategoryDoc = {
      name: rawName,
      label: rawLabel || rawName,
      slug: normalizeSlug(rawName) || `cat-${Date.now()}`,
      sortOrder: maxOrder + 1,
      createdAt: now,
      updatedAt: now,
    };

    const insertRes = await catCol.insertOne(doc as any);
    const id = String(insertRes.insertedId);

    const activityCol = await getCollection<ActivityLogDoc>("activityLogs");
    await activityCol.insertOne({
      projectId: null,
      actorId: req.user?.id || null,
      actorLabel: req.user?.fullName || "Studio Admin",
      action: "Created Media Category",
      entity: "media_category",
      entityId: id,
      entityTitle: doc.name,
      detail: `Added media vault category "${doc.name}"`,
      createdAt: now,
    });

    invalidatePublicCache();

    return sendSuccess(
      res,
      { ...doc, _id: id, id, photoCount: 0 },
      `Category "${doc.name}" created.`,
      201,
    );
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/media/categories/:id
 * Renaming updates all existing media documents in that category so zero photos are lost.
 */
export async function updateMediaCategory(req: Request, res: Response, next: NextFunction) {
  try {
    await ensureMediaCategoriesSeeded();

    const { id } = req.params;
    const catCol = await getCollection<MediaCategoryDoc>("mediaCategories");
    const mediaCol = await getCollection<MediaDoc>("media");

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const existing = await catCol.findOne(query as any);

    if (!existing) {
      return sendError(res, "Category not found.", 404, "NOT_FOUND");
    }

    const nextName =
      typeof req.body?.name === "string" ? req.body.name.trim() : existing.name;
    const hasExplicitLabel = typeof req.body?.label === "string" && req.body.label.trim().length > 0;
    const nextLabel = hasExplicitLabel
      ? req.body.label.trim()
      : nextName !== existing.name
        ? nextName
        : existing.label;

    if (!nextName) {
      return sendError(res, "Category name cannot be empty.", 400, "INVALID_CATEGORY_NAME");
    }
    if (RESERVED_CATEGORY_NAMES.has(nextName.toLowerCase())) {
      return sendError(res, `"${nextName}" is a reserved filter name.`, 400, "RESERVED_CATEGORY_NAME");
    }

    // Prevent collision with a different category
    const duplicate = await catCol.findOne({
      name: { $regex: `^${escapeRegex(nextName)}$`, $options: "i" },
    } as any);
    if (duplicate && String(duplicate._id) !== String(existing._id)) {
      return sendError(res, `Another category named "${nextName}" already exists.`, 400, "DUPLICATE_CATEGORY");
    }

    const now = new Date();
    const updates: Partial<MediaCategoryDoc> = {
      name: nextName,
      label: nextLabel,
      slug: normalizeSlug(nextName) || existing.slug,
      updatedAt: now,
    };
    if (req.body?.sortOrder !== undefined) {
      updates.sortOrder = Number(req.body.sortOrder);
    }

    const updated = await catCol.findOneAndUpdate(
      query as any,
      { $set: updates as any },
      { returnDocument: "after" },
    );

    let updatedPhotosCount = 0;
    const canonicalSlug = updates.slug || existing.slug || normalizeCategorySlug(nextName);
    const updateMediaRes = await mediaCol.updateMany(
      {
        $or: [
          { categoryId: String(existing._id) },
          { category: { $regex: `^\\s*${escapeRegex(existing.name)}\\s*$`, $options: "i" } },
        ],
      } as any,
      {
        $set: {
          category: nextName,
          categoryId: String(existing._id),
          categorySlug: canonicalSlug,
          updatedAt: now,
        },
      } as any,
    );
    updatedPhotosCount = updateMediaRes.modifiedCount || 0;

    const activityCol = await getCollection<ActivityLogDoc>("activityLogs");
    await activityCol.insertOne({
      projectId: null,
      actorId: req.user?.id || null,
      actorLabel: req.user?.fullName || "Studio Admin",
      action: "Updated Media Category",
      entity: "media_category",
      entityId: String(existing._id),
      entityTitle: nextName,
      detail:
        existing.name !== nextName
          ? `Renamed category "${existing.name}" → "${nextName}" (${updatedPhotosCount} photos updated)`
          : `Updated category "${nextName}"`,
      createdAt: now,
    });

    invalidatePublicCache();

    const photoCount = await mediaCol.countDocuments({ category: nextName } as any);

    return sendSuccess(
      res,
      {
        category: {
          ...(updated || existing),
          ...updates,
          id: String(existing._id),
          _id: String(existing._id),
          photoCount,
        },
        updatedPhotosCount,
      },
      existing.name !== nextName
        ? `Category renamed to "${nextName}" and ${updatedPhotosCount} photo(s) updated.`
        : `Category "${nextName}" updated.`,
    );
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/media/categories/:id
 * Removes ONLY the category; never deletes images/photos.
 * Photos in the removed category are preserved and moved to `reassignTo` (default "Uncategorized").
 */
export async function deleteMediaCategory(req: Request, res: Response, next: NextFunction) {
  try {
    await ensureMediaCategoriesSeeded();

    const { id } = req.params;
    const rawReassign =
      (typeof req.query?.reassignTo === "string" && req.query.reassignTo.trim()) ||
      (typeof req.body?.reassignTo === "string" && req.body.reassignTo.trim()) ||
      "Uncategorized";

    const catCol = await getCollection<MediaCategoryDoc>("mediaCategories");
    const mediaCol = await getCollection<MediaDoc>("media");

    const query = ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { _id: id };
    const existing = await catCol.findOne(query as any);

    if (!existing) {
      return sendError(res, "Category not found.", 404, "NOT_FOUND");
    }

    let targetCategory = rawReassign;
    if (targetCategory.toLowerCase() === existing.name.toLowerCase()) {
      targetCategory = "Uncategorized";
    }

    const now = new Date();
    // Preserve every photo in this category: reassign category instead of deleting any media!
    const reassignRes = await mediaCol.updateMany(
      { category: existing.name } as any,
      { $set: { category: targetCategory, updatedAt: now } } as any,
    );
    const movedPhotosCount = reassignRes.modifiedCount || 0;

    await catCol.deleteOne(query as any);

    const activityCol = await getCollection<ActivityLogDoc>("activityLogs");
    await activityCol.insertOne({
      projectId: null,
      actorId: req.user?.id || null,
      actorLabel: req.user?.fullName || "Studio Admin",
      action: "Removed Media Category",
      entity: "media_category",
      entityId: String(existing._id),
      entityTitle: existing.name,
      detail: `Removed category "${existing.name}". Preserved ${movedPhotosCount} photo(s) under "${targetCategory}".`,
      createdAt: now,
    });

    invalidatePublicCache();

    return sendSuccess(
      res,
      {
        deleted: true,
        id: String(existing._id),
        name: existing.name,
        movedPhotosCount,
        reassignedTo: targetCategory,
      },
      `Category "${existing.name}" removed. ${movedPhotosCount} photo(s) safely kept under "${targetCategory}".`,
    );
  } catch (err) {
    next(err);
  }
}
