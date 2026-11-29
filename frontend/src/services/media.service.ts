import { api } from "./api";
import { MediaItem, MediaCategoriesResponse, MediaCategoryItem } from "../types/api";

export interface UploadMetadata {
  projectId?: string;
  projectTitle?: string;
  roomId?: string;
  category?: string;
  categoryId?: string;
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

export type UploadFileStatus =
  | "pending"
  | "preparing"
  | "uploading"
  | "paused"
  | "retrying"
  | "processing"
  | "saved"
  | "failed"
  | "cancelled";

export interface UploadQueueFileItem {
  index: number;
  file: File;
  fileName: string;
  fileSize: number;
  uploadedBytes: number;
  progress: number;
  status: UploadFileStatus;
  error?: string;
  driveFileId?: string;
  targetFolderId?: string;
  sessionUrl?: string;
}

export interface UploadBatchProgress {
  totalFiles: number;
  completedFiles: number;
  savedFiles: number;
  failedFiles: number;
  pendingFiles: number;
  activeFiles: number;
  uploadingFiles: number;
  processingFiles: number;
  pausedFiles: number;
  cancelledFiles: number;
  totalBytes: number;
  uploadedBytes: number;
  percent: number;
  processedPercent: number;
  successPercent: number;
  currentFileName: string;
  isPaused: boolean;
  fileStatuses: UploadFileStatus[];
  fileItems: UploadQueueFileItem[];
  errors: Array<{ fileName: string; message: string }>;
}

const RESUMABLE_CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB (exact multiple of 256 KB as required by Google Drive)
const MAX_RETRY_ATTEMPTS = 4;

function classifyUploadError(err: any, stage: "session" | "drive" | "metadata"): string {
  const status = err?.status || err?.statusCode || 0;
  const code = err?.code || "";
  const raw = String(err?.message || "").trim();

  if (status === 401 || code === "DRIVE_AUTH_EXPIRED" || raw.includes("Authentication expired")) {
    return "Authentication expired — please sign in again.";
  }
  if (status === 507 || code === "DRIVE_QUOTA_EXCEEDED" || raw.toLowerCase().includes("quota")) {
    return "Google Drive quota exceeded.";
  }
  if (code === "FILE_TOO_LARGE" || status === 413) {
    return raw || "File too large.";
  }
  if (code === "INVALID_FILE_TYPE") {
    return raw || "Unsupported file type.";
  }
  if (stage === "metadata") {
    return raw ? `Database metadata creation failed: ${raw}` : "Database metadata creation failed (Drive file saved).";
  }
  if (status === 0 || raw.toLowerCase().includes("network") || raw.toLowerCase().includes("interrupted")) {
    return "Upload interrupted — check your connection and retry.";
  }
  if (stage === "drive" && status >= 400 && status < 500) {
    return raw || `Google Drive rejected the request (${status}).`;
  }
  if (stage === "session" && status === 0) {
    return "Backend connection failed while creating upload session.";
  }
  return raw || "Upload failed.";
}

function isPermanentUploadError(err: any): boolean {
  const status = err?.status || err?.statusCode || 0;
  const code = err?.code || "";
  if (
    code === "INVALID_FILE_TYPE" ||
    code === "FILE_TOO_LARGE" ||
    code === "DRIVE_QUOTA_EXCEEDED" ||
    code === "DRIVE_AUTH_EXPIRED" ||
    status === 400 ||
    status === 401 ||
    status === 403 ||
    status === 413 ||
    status === 507
  ) {
    return true;
  }
  return false;
}

function uploadChunkToDrive(
  sessionUrl: string,
  chunk: Blob,
  start: number,
  end: number,
  totalSize: number,
  mimeType: string,
  options: {
    signal?: AbortSignal;
    onChunkProgress?: (loadedInChunk: number) => void;
  },
): Promise<{ status: number; fileId?: string }> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException("Upload cancelled", "AbortError"));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open("PUT", sessionUrl, true);
    xhr.setRequestHeader("Content-Type", mimeType || "application/octet-stream");
    xhr.setRequestHeader("Content-Range", `bytes ${start}-${end}/${totalSize}`);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && options.onChunkProgress) {
        options.onChunkProgress(event.loaded);
      }
    };

    const onAbort = () => xhr.abort();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    const cleanup = () => options.signal?.removeEventListener("abort", onAbort);

    xhr.onabort = () => {
      cleanup();
      reject(new DOMException("Upload cancelled", "AbortError"));
    };

    xhr.onerror = () => {
      cleanup();
      const err: any = new Error("Upload interrupted");
      err.status = 0;
      reject(err);
    };

    xhr.ontimeout = () => {
      cleanup();
      const err: any = new Error("Upload chunk timed out");
      err.status = 0;
      reject(err);
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status === 308) {
        resolve({ status: 308 });
        return;
      }
      if (xhr.status === 200 || xhr.status === 201) {
        let parsed: any = {};
        try {
          parsed = JSON.parse(xhr.responseText || "{}");
        } catch {
          parsed = {};
        }
        resolve({ status: xhr.status, fileId: parsed?.id });
        return;
      }
      const err: any = new Error(`Google Drive rejected chunk (${xhr.status})`);
      err.status = xhr.status;
      reject(err);
    };

    xhr.timeout = 120000; // 2 min per 8MB chunk
    xhr.send(chunk);
  });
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
      isPaused?: () => boolean;
      cancelledIndices?: Set<number>;
      existingItems?: UploadQueueFileItem[];
      onProgress?: (progress: UploadBatchProgress) => void;
    },
  ): Promise<{
    uploadedItems: MediaItem[];
    failedItems: Array<{ file: File; message: string; driveFileId?: string }>;
    cancelled: boolean;
    fileItems: UploadQueueFileItem[];
  }> {
    const totalFiles = files.length;
    const totalBytes = files.reduce((sum, f) => sum + (f.size || 1), 0);
    const fileItems: UploadQueueFileItem[] = files.map((file, idx) => {
      const prev = options?.existingItems?.[idx];
      if (prev && prev.file === file && prev.status === "saved") {
        return { ...prev };
      }
      return {
        index: idx,
        file,
        fileName: file.name,
        fileSize: file.size || 1,
        uploadedBytes: prev?.driveFileId ? file.size || 1 : 0,
        progress: prev?.driveFileId ? 95 : 0,
        status: "pending",
        driveFileId: prev?.driveFileId,
        targetFolderId: prev?.targetFolderId,
        sessionUrl: prev?.sessionUrl,
      };
    });

    const uploadedItems: MediaItem[] = [];
    const failedItems: Array<{ file: File; message: string; driveFileId?: string }> = [];
    let currentFileName = files[0]?.name || "";
    let nextIdx = 0;
    let cancelled = false;

    const emit = () => {
      if (!options?.onProgress) return;
      let savedFiles = 0;
      let failedFiles = 0;
      let pendingFiles = 0;
      let activeFiles = 0;
      let uploadingFiles = 0;
      let processingFiles = 0;
      let pausedFiles = 0;
      let cancelledFiles = 0;
      let uploadedBytes = 0;
      const errors: Array<{ fileName: string; message: string }> = [];

      for (const item of fileItems) {
        if (item.status === "saved") {
          savedFiles++;
          uploadedBytes += item.fileSize;
        } else if (item.status === "failed") {
          failedFiles++;
          if (item.error) errors.push({ fileName: item.fileName, message: item.error });
        } else if (item.status === "cancelled") {
          cancelledFiles++;
        } else if (item.status === "paused") {
          pausedFiles++;
          uploadedBytes += item.uploadedBytes;
        } else if (item.status === "processing") {
          activeFiles++;
          processingFiles++;
          uploadedBytes += item.uploadedBytes;
        } else if (
          item.status === "preparing" ||
          item.status === "uploading" ||
          item.status === "retrying"
        ) {
          activeFiles++;
          uploadingFiles++;
          uploadedBytes += item.uploadedBytes;
        } else {
          pendingFiles++;
        }
      }

      const processedCount = savedFiles + failedFiles + cancelledFiles;
      const processedPercent = totalFiles > 0 ? Math.round((processedCount / totalFiles) * 100) : 0;
      const successPercent = totalFiles > 0 ? Math.round((savedFiles / totalFiles) * 1000) / 10 : 0;
      const percent = totalBytes > 0 ? Math.min(100, Math.round((uploadedBytes / totalBytes) * 100)) : 0;

      options.onProgress({
        totalFiles,
        completedFiles: savedFiles,
        savedFiles,
        failedFiles,
        pendingFiles,
        activeFiles,
        uploadingFiles,
        processingFiles,
        pausedFiles,
        cancelledFiles,
        totalBytes,
        uploadedBytes: Math.round(uploadedBytes),
        percent,
        processedPercent,
        successPercent,
        currentFileName,
        isPaused: Boolean(options.isPaused?.()),
        fileStatuses: fileItems.map((i) => i.status),
        fileItems: fileItems.map((i) => ({ ...i })),
        errors,
      });
    };

    const waitIfPaused = async (item: UploadQueueFileItem) => {
      while (options?.isPaused?.() && !options?.signal?.aborted && !options?.cancelledIndices?.has(item.index)) {
        if (item.status !== "paused") {
          item.status = "paused";
          emit();
        }
        await new Promise((r) => setTimeout(r, 300));
      }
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

        const item = fileItems[idx]!;
        if (item.status === "saved") continue;
        if (options?.cancelledIndices?.has(idx)) {
          item.status = "cancelled";
          emit();
          continue;
        }

        await waitIfPaused(item);
        if (options?.signal?.aborted || options?.cancelledIndices?.has(idx)) {
          item.status = "cancelled";
          emit();
          continue;
        }

        const file = item.file;
        currentFileName = file.name;
        const perFileTitle = totalFiles === 1 ? metadata.title : undefined;
        const perFileOrder =
          metadata.homepageOrder !== undefined ? Number(metadata.homepageOrder) + idx : idx + 1;

        try {
          // Step 1 & 2: Skip Drive upload if driveFileId was already confirmed (idempotent metadata retry!)
          if (!item.driveFileId) {
            item.status = "preparing";
            emit();

            let sessionUrl = item.sessionUrl;
            let offset = 0;

            if (!sessionUrl) {
              const sessionRes = await api.post<{
                sessionUrl: string;
                cleanFileName: string;
                targetFolderId: string;
              }>("/media/resumable-session", {
                fileName: file.name,
                mimeType: file.type || "image/jpeg",
                fileSize: file.size,
                projectTitle: metadata.projectTitle,
                visibility: metadata.visibility || "website",
              });
              sessionUrl = sessionRes.sessionUrl;
              item.sessionUrl = sessionUrl;
              item.targetFolderId = sessionRes.targetFolderId;
            } else {
              // Query last confirmed byte offset before resuming
              try {
                const statusRes = await api.post<{
                  completed: boolean;
                  expired: boolean;
                  uploadedBytes: number;
                  fileId?: string;
                }>("/media/resumable-status", { sessionUrl, totalSize: file.size });
                if (statusRes.completed && statusRes.fileId) {
                  item.driveFileId = statusRes.fileId;
                } else if (statusRes.expired) {
                  const fresh = await api.post<{ sessionUrl: string; targetFolderId?: string }>("/media/resumable-session", {
                    fileName: file.name,
                    mimeType: file.type || "image/jpeg",
                    fileSize: file.size,
                    projectTitle: metadata.projectTitle,
                    visibility: metadata.visibility || "website",
                  });
                  sessionUrl = fresh.sessionUrl;
                  item.sessionUrl = sessionUrl;
                  if (fresh.targetFolderId) item.targetFolderId = fresh.targetFolderId;
                  offset = 0;
                } else {
                  offset = statusRes.uploadedBytes || 0;
                }
              } catch {
                offset = 0;
              }
            }

            // Upload file in 8MB chunks directly from browser to Google Drive
            while (!item.driveFileId && offset < file.size) {
              await waitIfPaused(item);
              if (options?.signal?.aborted || options?.cancelledIndices?.has(idx)) {
                throw new DOMException("Upload cancelled", "AbortError");
              }

              const start = offset;
              const end = Math.min(start + RESUMABLE_CHUNK_SIZE - 1, file.size - 1);
              const chunk = file.slice(start, end + 1);

              let chunkAttempt = 0;
              let chunkDone = false;

              while (!chunkDone) {
                try {
                  item.status = chunkAttempt > 0 ? "retrying" : "uploading";
                  emit();

                  const res = await uploadChunkToDrive(
                    sessionUrl!,
                    chunk,
                    start,
                    end,
                    file.size,
                    file.type || "application/octet-stream",
                    {
                      signal: options?.signal,
                      onChunkProgress: (loadedInChunk) => {
                        item.uploadedBytes = Math.min(file.size, start + loadedInChunk);
                        item.progress = Math.min(95, Math.round((item.uploadedBytes / item.fileSize) * 95));
                        emit();
                      },
                    },
                  );

                  if (res.status === 200 || res.status === 201) {
                    if (!res.fileId) {
                      throw new Error("Google Drive completed upload without returning a file ID.");
                    }
                    item.driveFileId = res.fileId;
                    item.uploadedBytes = file.size;
                    item.progress = 95;
                    chunkDone = true;
                  } else if (res.status === 308) {
                    offset = end + 1;
                    item.uploadedBytes = offset;
                    item.progress = Math.min(95, Math.round((offset / item.fileSize) * 95));
                    chunkDone = true;
                  }
                } catch (chunkErr: any) {
                  if (chunkErr?.name === "AbortError" || options?.signal?.aborted || options?.cancelledIndices?.has(idx)) {
                    throw new DOMException("Upload cancelled", "AbortError");
                  }
                  if (isPermanentUploadError(chunkErr) || chunkAttempt >= MAX_RETRY_ATTEMPTS) {
                    throw chunkErr;
                  }

                  chunkAttempt++;
                  item.status = "retrying";
                  emit();

                  const baseDelay = 1000 * Math.pow(2, chunkAttempt - 1);
                  const jitter = Math.floor(Math.random() * 500);
                  await new Promise((r) => setTimeout(r, Math.min(baseDelay + jitter, 12000)));

                  // Query Google Drive for last confirmed byte before retrying chunk
                  try {
                    const statusCheck = await api.post<{
                      completed: boolean;
                      expired: boolean;
                      uploadedBytes: number;
                      fileId?: string;
                    }>("/media/resumable-status", { sessionUrl, totalSize: file.size });

                    if (statusCheck.completed && statusCheck.fileId) {
                      item.driveFileId = statusCheck.fileId;
                      chunkDone = true;
                    } else if (statusCheck.expired) {
                      const fresh = await api.post<{ sessionUrl: string }>("/media/resumable-session", {
                        fileName: file.name,
                        mimeType: file.type || "image/jpeg",
                        fileSize: file.size,
                        projectTitle: metadata.projectTitle,
                        visibility: metadata.visibility || "website",
                      });
                      sessionUrl = fresh.sessionUrl;
                      item.sessionUrl = sessionUrl;
                      offset = 0;
                      break; // restart outer chunk loop from offset 0
                    } else if (statusCheck.uploadedBytes > start) {
                      offset = statusCheck.uploadedBytes;
                      item.uploadedBytes = offset;
                      break; // resume from exact confirmed byte
                    }
                  } catch {
                    // retry same chunk offset
                  }
                }
              }
            }
          }

          // Step 3: Save metadata in MongoDB (idempotent by driveFileId)
          item.status = "processing";
          item.progress = 97;
          emit();

          let savedItem: MediaItem | null = null;
          let metaAttempt = 0;
          while (!savedItem) {
            try {
              savedItem = await api.post<MediaItem>("/media/resumable-complete", {
                driveFileId: item.driveFileId,
                driveFolderId: item.targetFolderId,
                fileName: file.name,
                mimeType: file.type || "image/jpeg",
                size: file.size,
                projectId: metadata.projectId,
                projectTitle: metadata.projectTitle,
                roomId: metadata.roomId,
                category: metadata.category,
                categoryId: metadata.categoryId,
                title: perFileTitle,
                caption: metadata.caption,
                alt: metadata.alt,
                tags: metadata.tags,
                visibility: metadata.visibility || "website",
                isFeatured: metadata.isFeatured,
                isHomepageVisible: metadata.isHomepageVisible,
                homepageOrder: perFileOrder,
                isCover: metadata.isCover,
              });
            } catch (metaErr: any) {
              if (metaAttempt >= 2 || isPermanentUploadError(metaErr)) {
                const wrapped: any = new Error(classifyUploadError(metaErr, "metadata"));
                wrapped.stage = "metadata";
                throw wrapped;
              }
              metaAttempt++;
              await new Promise((r) => setTimeout(r, 800 * metaAttempt));
            }
          }

          item.status = "saved";
          item.progress = 100;
          item.uploadedBytes = file.size;
          item.error = undefined;
          if (savedItem) uploadedItems.push(savedItem);
          emit();
        } catch (err: any) {
          if (err?.name === "AbortError" || options?.signal?.aborted || options?.cancelledIndices?.has(idx)) {
            if (options?.signal?.aborted) cancelled = true;
            item.status = "cancelled";
            item.error = undefined;
            emit();
            if (options?.signal?.aborted) return;
            continue;
          }
          const stage: "session" | "drive" | "metadata" =
            err?.stage === "metadata" ? "metadata" : item.sessionUrl ? "drive" : "session";
          const message = err?.stage === "metadata" ? err.message : classifyUploadError(err, stage);
          item.status = "failed";
          item.error = message;
          failedItems.push({ file, message, driveFileId: item.driveFileId });
          emit();
        }
      }
    };

    const concurrency = Math.max(1, Math.min(options?.concurrency ?? 2, totalFiles));
    await Promise.all(Array.from({ length: concurrency }, () => worker()));

    return { uploadedItems, failedItems, cancelled, fileItems };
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
