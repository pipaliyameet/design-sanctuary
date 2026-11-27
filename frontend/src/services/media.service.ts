import { api } from "./api";
import { MediaItem, MediaCategoriesResponse, MediaCategoryItem } from "../types/api";

export interface UploadMetadata {
  projectId?: string;
  projectTitle?: string;
  roomId?: string;
  category?: string;
  title?: string;
  caption?: string;
  alt?: string;
  tags?: string[] | string;
  visibility?: string;
  isFeatured?: boolean;
  isHomepageVisible?: boolean;
  homepageOrder?: number;
  isCover?: boolean;
}

export type UploadFileStatus = "pending" | "uploading" | "done" | "error";

export interface UploadBatchProgress {
  totalFiles: number;
  completedFiles: number;
  failedFiles: number;
  totalBytes: number;
  uploadedBytes: number;
  percent: number;
  currentFileName: string;
  fileStatuses: UploadFileStatus[];
  errors: Array<{ fileName: string; message: string }>;
}

function buildUploadFormData(fileOrFiles: File | File[], metadata: UploadMetadata): FormData {
  const formData = new FormData();
  if (Array.isArray(fileOrFiles)) {
    fileOrFiles.forEach((file) => {
      formData.append("files", file);
    });
  } else {
    formData.append("files", fileOrFiles);
  }

  if (metadata.projectId) formData.append("projectId", metadata.projectId);
  if (metadata.projectTitle) formData.append("projectTitle", metadata.projectTitle);
  if (metadata.roomId) formData.append("roomId", metadata.roomId);
  if (metadata.category) formData.append("category", metadata.category);
  if (metadata.title) formData.append("title", metadata.title);
  if (metadata.caption) formData.append("caption", metadata.caption);
  if (metadata.alt) formData.append("alt", metadata.alt);
  if (metadata.tags) {
    formData.append("tags", Array.isArray(metadata.tags) ? metadata.tags.join(",") : metadata.tags);
  }
  if (metadata.visibility) formData.append("visibility", metadata.visibility);
  if (metadata.isFeatured !== undefined) formData.append("isFeatured", String(metadata.isFeatured));
  if (metadata.isHomepageVisible !== undefined)
    formData.append("isHomepageVisible", String(metadata.isHomepageVisible));
  if (metadata.homepageOrder !== undefined)
    formData.append("homepageOrder", String(metadata.homepageOrder));
  if (metadata.isCover !== undefined) formData.append("isCover", String(metadata.isCover));

  return formData;
}

export const mediaService = {
  async list(params?: {
    projectId?: string;
    roomId?: string;
    category?: string;
    visibility?: string;
    isFeatured?: boolean;
    isHomepageVisible?: boolean;
    isCover?: boolean;
  }): Promise<MediaItem[]> {
    return api.get<MediaItem[]>("/media", params);
  },

  async getHomepage(): Promise<MediaItem[]> {
    return api.get<MediaItem[]>("/media/homepage");
  },

  async getById(id: string): Promise<MediaItem> {
    return api.get<MediaItem>(`/media/${id}`);
  },

  async upload(
    fileOrFiles: File | File[],
    metadata: UploadMetadata,
  ): Promise<MediaItem | MediaItem[]> {
    const formData = buildUploadFormData(fileOrFiles, metadata);
    return api.upload<MediaItem | MediaItem[]>("/media/upload", formData);
  },

  async uploadBatchWithProgress(
    files: File[],
    metadata: UploadMetadata,
    options?: {
      concurrency?: number;
      signal?: AbortSignal;
      onProgress?: (progress: UploadBatchProgress) => void;
    },
  ): Promise<{
    uploadedItems: MediaItem[];
    failedItems: Array<{ file: File; message: string }>;
    cancelled: boolean;
  }> {
    const totalFiles = files.length;
    const totalBytes = files.reduce((sum, f) => sum + (f.size || 1), 0);
    const fileStatuses: UploadFileStatus[] = files.map(() => "pending");
    const fileProgressFraction: number[] = files.map(() => 0);
    const errors: Array<{ fileName: string; message: string }> = [];
    const uploadedItems: MediaItem[] = [];
    const failedItems: Array<{ file: File; message: string }> = [];

    let completedFiles = 0;
    let failedFiles = 0;
    let currentFileName = files[0]?.name || "";
    let nextIdx = 0;
    let cancelled = false;

    const emit = () => {
      if (!options?.onProgress) return;
      let weightedBytes = 0;
      for (let i = 0; i < files.length; i++) {
        weightedBytes += (files[i].size || 1) * fileProgressFraction[i];
      }
      const percent =
        totalBytes > 0 ? Math.min(100, Math.round((weightedBytes / totalBytes) * 100)) : 0;

      options.onProgress({
        totalFiles,
        completedFiles,
        failedFiles,
        totalBytes,
        uploadedBytes: Math.round(weightedBytes),
        percent,
        currentFileName,
        fileStatuses: [...fileStatuses],
        errors: [...errors],
      });
    };

    emit();

    const worker = async () => {
      while (true) {
        if (options?.signal?.aborted) {
          cancelled = true;
          return;
        }
        const idx = nextIdx++;
        if (idx >= totalFiles) return;

        const file = files[idx];
        currentFileName = file.name;
        fileStatuses[idx] = "uploading";
        emit();

        const perFileMeta: UploadMetadata = {
          ...metadata,
          title: totalFiles === 1 ? metadata.title : undefined,
          homepageOrder:
            metadata.homepageOrder !== undefined ? Number(metadata.homepageOrder) + idx : idx + 1,
        };
        const formData = buildUploadFormData(file, perFileMeta);

        try {
          const item = await api.uploadWithProgress<MediaItem>("/media/upload", formData, {
            signal: options?.signal,
            onProgress: (loaded, total) => {
              const ratio = total > 0 ? Math.min(1, loaded / total) : 0;
              // Reserve final 25% of each file's progress for server -> Google Drive upload completion
              fileProgressFraction[idx] = Math.max(fileProgressFraction[idx], ratio * 0.75);
              emit();
            },
          });
          fileProgressFraction[idx] = 1;
          fileStatuses[idx] = "done";
          completedFiles++;
          if (item) uploadedItems.push(item);
          emit();
        } catch (err: any) {
          if (err?.name === "AbortError" || options?.signal?.aborted) {
            cancelled = true;
            fileStatuses[idx] = "pending";
            emit();
            return;
          }
          const message = err?.message || "Upload failed";
          fileProgressFraction[idx] = 1;
          fileStatuses[idx] = "error";
          failedFiles++;
          errors.push({ fileName: file.name, message });
          failedItems.push({ file, message });
          emit();
        }
      }
    };

    const concurrency = Math.max(1, Math.min(options?.concurrency ?? 4, totalFiles));
    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    return { uploadedItems, failedItems, cancelled };
  },

  async create(data: Partial<MediaItem>): Promise<MediaItem> {
    return api.post<MediaItem>("/media", data);
  },

  async update(id: string, data: Partial<MediaItem>): Promise<MediaItem> {
    return api.patch<MediaItem>(`/media/${id}`, data);
  },

  async reorderHomepage(items: Array<{ id: string; homepageOrder: number }>): Promise<{ reordered: boolean }> {
    return api.patch<{ reordered: boolean }>("/media/reorder", { items });
  },

  async delete(id: string): Promise<{ deleted: boolean }> {
    return api.delete(`/media/${id}`);
  },

  async bulkDelete(ids: string[]): Promise<{
    deleted: boolean;
    deletedCount: number;
    requestedCount: number;
    driveDeletedCount: number;
    deletedIds: string[];
    driveWarnings?: string[];
  }> {
    return api.post("/media/bulk-delete", { ids });
  },

  async getDriveStatus(): Promise<{
    isConfigured: boolean;
    rootFolderId: string;
    clientEmail: string | null;
    canEdit: boolean;
    storageQuota?: {
      limitBytes: number | null;
      usageBytes: number;
      usageInDriveBytes: number;
      usageInDriveTrashBytes: number;
      freeBytes: number | null;
      usedPercent: number | null;
      isUnlimited: boolean;
      accountEmail?: string | null;
    } | null;
    error?: string;
  }> {
    return api.get("/media/drive-status");
  },

  async syncDrive(): Promise<{
    totalDriveFiles: number;
    newlyAdded: number;
    existing: number;
    totalInDatabase: number;
  }> {
    return api.post("/media/sync-drive", {});
  },

  async listCategories(): Promise<MediaCategoriesResponse> {
    return api.get<MediaCategoriesResponse>("/media/categories");
  },

  async createCategory(data: { name: string; label?: string }): Promise<MediaCategoryItem> {
    return api.post<MediaCategoryItem>("/media/categories", data);
  },

  async updateCategory(
    id: string,
    data: { name?: string; label?: string; sortOrder?: number },
  ): Promise<{ category: MediaCategoryItem; updatedPhotosCount: number }> {
    return api.patch(`/media/categories/${id}`, data);
  },

  async deleteCategory(
    id: string,
    reassignTo?: string,
  ): Promise<{
    deleted: boolean;
    id: string;
    name: string;
    movedPhotosCount: number;
    reassignedTo: string;
  }> {
    const query = reassignTo ? `?reassignTo=${encodeURIComponent(reassignTo)}` : "";
    return api.delete(`/media/categories/${id}${query}`);
  },
};
