import rawDriveData from "./google-drive-photos-data.json";
import { publicService } from "../services/public.service";
import { getVideoStreamUrl, resolveVideoStreamUrl } from "./google-drive-videos";

export interface GoogleDrivePhoto {
  id: string;
  index: number;
  fileName: string;
  title: string;
  caption: string;
  category: string;
  projectId: string;
  projectTitle: string;
  projectCode: string;
  location: string;
  url: string;
  thumbnailUrl: string;
  driveViewUrl: string;
  tags: string[];
  size?: number;
  uploadedAt?: string;
  mediaType?: "image" | "video" | string;
  mimeType?: string;
  streamUrl?: string;
}

const VIDEO_EXTENSION_REGEX = /\.(mp4|mov|webm|m4v|3gp|mkv|avi)(\?|#|$)/i;

export function isVideoMedia(item?: {
  mediaType?: string | null;
  mimeType?: string | null;
  fileName?: string | null;
  url?: string | null;
  streamUrl?: string | null;
  category?: string | null;
} | null): boolean {
  if (!item) return false;
  if (item.mediaType === "video") return true;
  if (typeof item.mimeType === "string" && item.mimeType.toLowerCase().startsWith("video/")) return true;
  if (typeof item.streamUrl === "string" && item.streamUrl.includes("/stream-video/")) return true;
  if (typeof item.fileName === "string" && VIDEO_EXTENSION_REGEX.test(item.fileName)) return true;
  if (typeof item.url === "string" && VIDEO_EXTENSION_REGEX.test(item.url)) return true;
  return false;
}

export function resolveMediaVideoUrl(item?: {
  id?: string | null;
  driveFileId?: string | null;
  streamUrl?: string | null;
  url?: string | null;
} | null): string {
  if (!item) return "";
  if (item.streamUrl) {
    if (item.streamUrl.startsWith("/api/media/stream-video/")) {
      const id = item.streamUrl.split("/stream-video/").pop() || "";
      return getVideoStreamUrl(id);
    }
    return item.streamUrl;
  }
  const driveId = (item.driveFileId || item.id || "").replace(/^drive_media_/, "").trim();
  if (item.url && (item.url.includes("/api/media/local/") || item.url.startsWith("/videos/"))) {
    return item.url;
  }
  return resolveVideoStreamUrl(driveId || undefined, item.url || undefined);
}

export const PUBLIC_DRIVE_FOLDER_ID = "1ix9RDbXHK0JVqsxPyfxYL8M1bCdHdBze";
export const PUBLIC_DRIVE_FOLDER_URL = `https://drive.google.com/drive/folders/${PUBLIC_DRIVE_FOLDER_ID}`;

export function deduplicatePhotos<T extends { id?: string; _id?: string; driveFileId?: string; fileName?: string; url?: string; title?: string }>(
  list: T[],
): T[] {
  if (!Array.isArray(list)) return [];
  const seenIds = new Set<string>();
  const seenFiles = new Set<string>();
  const seenUrls = new Set<string>();
  const results: T[] = [];

  for (const item of list) {
    if (!item) continue;
    const id = (item.id || item._id || item.driveFileId || "").trim();
    const fileName = (item.fileName || "").trim().toLowerCase();
    const url = (item.url || "").trim();

    if (id && seenIds.has(id)) continue;
    if (fileName && seenFiles.has(fileName)) continue;
    if (url && seenUrls.has(url)) continue;

    if (id) seenIds.add(id);
    if (fileName) seenFiles.add(fileName);
    if (url) seenUrls.add(url);

    results.push(item);
  }

  return results;
}

const LOCAL_STORAGE_DELETED_KEY = "studio_deleted_photos";

function getPersistedDeletedIds(): Set<string> {
  const set = new Set<string>();
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_DELETED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((id) => set.add(String(id)));
        }
      }
    } catch {}
  }
  return set;
}

export const deletedPhotoIds: Set<string> = getPersistedDeletedIds();

export function markPhotoDeleted(idOrDriveIdOrUrl: string): void {
  if (!idOrDriveIdOrUrl) return;
  const val = String(idOrDriveIdOrUrl).trim();
  deletedPhotoIds.add(val);
  const driveIdMatch = val.match(/(?:d\/|id=)([a-zA-Z0-9_-]{20,})/);
  if (driveIdMatch?.[1]) {
    deletedPhotoIds.add(driveIdMatch[1]);
  }
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.setItem(LOCAL_STORAGE_DELETED_KEY, JSON.stringify(Array.from(deletedPhotoIds)));
    } catch {}
  }
}

export function isPhotoDeleted(idOrDriveIdOrUrl?: string): boolean {
  if (!idOrDriveIdOrUrl) return false;
  const clean = String(idOrDriveIdOrUrl).trim();
  if (deletedPhotoIds.has(clean)) return true;
  for (const delId of deletedPhotoIds) {
    if (delId && delId.length > 5 && clean.includes(delId)) {
      return true;
    }
  }
  return false;
}

export const RAW_GOOGLE_DRIVE_PHOTOS: GoogleDrivePhoto[] = (rawDriveData as GoogleDrivePhoto[]).filter(
  (p) => !isPhotoDeleted(p.id) && !isPhotoDeleted(p.url)
);

export const GOOGLE_DRIVE_PHOTOS: GoogleDrivePhoto[] = deduplicatePhotos(RAW_GOOGLE_DRIVE_PHOTOS)
  .filter((p) => !isPhotoDeleted(p.id) && !isPhotoDeleted(p.url))
  .map((p, idx) => ({
    ...p,
    index: idx + 1,
  }));

export const PHOTO_CATEGORIES = [
  "All",
  "Living & Salon",
  "Master Bedroom & Suites",
  "Dining & Show Kitchen",
  "Foyer & Architectural Joinery",
  "Courtyard & Terraces",
  "Bath & Spa Sanctuary",
  "Bespoke Materials & Lighting",
  "Videos",
] as const;

export interface PhotoFilterParams {
  category?: string;
  tag?: string;
  search?: string;
  page?: number;
  limit?: number;
  sortBy?: "default" | "newest" | "title" | "project";
}

export interface PaginatedPhotosResult {
  items: GoogleDrivePhoto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
  allCategories: string[];
  allTags: string[];
  totalDriveAssets: number;
}

export function getPaginatedGoogleDrivePhotos(
  params: PhotoFilterParams = {},
  customPhotos?: GoogleDrivePhoto[],
): PaginatedPhotosResult {
  const {
    category = "All",
    tag = "All",
    search = "",
    page = 1,
    limit = 12,
    sortBy = "default",
  } = params;

  const rawSource = customPhotos && customPhotos.length > 0 ? customPhotos : GOOGLE_DRIVE_PHOTOS;
  const sourceList = deduplicatePhotos(rawSource)
    .filter((p) => !isPhotoDeleted(p.id) && !isPhotoDeleted(p.url))
    .map((p, idx) => ({ ...p, index: idx + 1 }));

  const allCategories = ["All", ...Array.from(new Set(sourceList.map((p) => p.category)))];
  const allTags = [
    "All",
    ...Array.from(new Set(sourceList.flatMap((p) => p.tags || []))).filter(
      (t) => t !== "Google Drive Vault",
    ),
  ];

  let filtered = sourceList.filter((photo) => {
    // Category match
    if (category && category !== "All") {
      if (category.toLowerCase() === "videos" || category.toLowerCase() === "video") {
        if (!isVideoMedia(photo) && photo.category.toLowerCase() !== "videos") {
          return false;
        }
      } else if (photo.category !== category) {
        return false;
      }
    }

    // Tag match
    if (tag && tag !== "All" && !photo.tags.some((t) => t.toLowerCase() === tag.toLowerCase())) {
      return false;
    }

    // Search query match
    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      const matchFound =
        photo.title.toLowerCase().includes(q) ||
        photo.caption.toLowerCase().includes(q) ||
        photo.projectTitle.toLowerCase().includes(q) ||
        photo.location.toLowerCase().includes(q) ||
        photo.fileName.toLowerCase().includes(q) ||
        photo.tags.some((t) => t.toLowerCase().includes(q));
      if (!matchFound) return false;
    }

    return true;
  });

  // Sort
  if (sortBy === "title") {
    filtered = [...filtered].sort((a, b) => a.title.localeCompare(b.title));
  } else if (sortBy === "project") {
    filtered = [...filtered].sort((a, b) => a.projectTitle.localeCompare(b.projectTitle));
  } else if (sortBy === "newest") {
    filtered = [...filtered].sort((a, b) => b.index - a.index);
  }

  const total = filtered.length;
  const validLimit = Math.max(1, limit);
  const totalPages = Math.ceil(total / validLimit) || 1;
  const validPage = Math.min(Math.max(1, page), totalPages);

  const startIndex = (validPage - 1) * validLimit;
  const paginatedItems = filtered.slice(startIndex, startIndex + validLimit);

  return {
    items: paginatedItems,
    total,
    page: validPage,
    limit: validLimit,
    totalPages,
    hasNextPage: validPage < totalPages,
    hasPrevPage: validPage > 1,
    allCategories,
    allTags,
    totalDriveAssets: sourceList.length,
  };
}

export function getDriveCoverPhoto(index = 0): string {
  const activePhotos = GOOGLE_DRIVE_PHOTOS.filter((p) => !isPhotoDeleted(p.id) && !isPhotoDeleted(p.url));
  if (activePhotos[index]) {
    return activePhotos[index]!.url;
  }
  return activePhotos[0]?.url || "https://lh3.googleusercontent.com/d/1Du9bv87hjZ8ySVHnckG5lSL1xQjvxogE";
}

/**
 * Live async fetcher for gallery photos with backend Google Drive integration
 */
export async function getPublicGalleryPhotos(
  params: PhotoFilterParams = {},
): Promise<PaginatedPhotosResult> {
  try {
    const res: any = await publicService.getGallery({
      category: params.category,
      tag: params.tag,
      search: params.search,
      page: params.page,
      limit: params.limit,
      sortBy: params.sortBy,
    });

    if (res && Array.isArray(res.items)) {
      const distinctItems = deduplicatePhotos(res.items).filter(
        (item: any) =>
          !isPhotoDeleted(item.id) &&
          !isPhotoDeleted(item._id) &&
          !isPhotoDeleted(item.driveFileId) &&
          !isPhotoDeleted(item.url),
      );
      return {
        items: distinctItems.map((item: any, idx: number) => {
          const rawId = item.driveFileId || (item._id && String(item._id).replace(/^drive_media_/, "")) || item.id;
          const cleanId = rawId ? String(rawId).replace(/^drive_media_/, "").trim() : "";
          return {
            id: cleanId || (item._id ? String(item._id) : `drive-asset-${idx + 1}`),
            index: (Number(params.page || 1) - 1) * Number(params.limit || 12) + idx + 1,
            fileName: item.fileName || item.title || "",
            title: item.title || item.caption || `Architectural Work #${idx + 1}`,
            caption: item.caption || item.description || item.title || "",
            category: item.category || (item.mediaType === "video" ? "Videos" : "Living & Salon"),
            projectId: item.projectId || "altamount-penthouse",
            projectTitle: item.projectTitle || "The Altamount Penthouse",
            projectCode: item.projectCode || "RA-ARC",
            location: item.location || "Mumbai",
            url: item.url || (cleanId ? `https://lh3.googleusercontent.com/d/${cleanId}` : ""),
            thumbnailUrl:
              item.thumbnailUrl ||
              item.thumbnail_url ||
              (cleanId ? `https://drive.google.com/thumbnail?id=${cleanId}&sz=w800` : ""),
            driveViewUrl: cleanId ? `https://drive.google.com/file/d/${cleanId}/view` : "",
            tags: Array.isArray(item.tags) ? item.tags : [],
            size: item.size,
            uploadedAt: item.createdAt,
            mediaType: item.mediaType,
            mimeType: item.mimeType,
            streamUrl: item.streamUrl,
          };
        }),
        total: res.total !== undefined ? res.total : distinctItems.length,
        page: res.currentPage || res.page || params.page || 1,
        limit: res.pageSize || res.limit || params.limit || 12,
        totalPages: res.totalPages !== undefined ? res.totalPages : Math.ceil((res.total ?? distinctItems.length) / (params.limit || 12)),
        hasNextPage: res.hasNextPage ?? false,
        hasPrevPage: res.hasPrevPage ?? false,
        allCategories: res.allCategories || PHOTO_CATEGORIES,
        allTags: res.allTags || [],
        totalDriveAssets: res.totalDriveAssets !== undefined ? res.totalDriveAssets : distinctItems.length,
      };
    }
  } catch (err) {
    console.warn("[Gallery] Live API query failed, fallback to local dataset:", err);
  }

  return getPaginatedGoogleDrivePhotos(params);
}

