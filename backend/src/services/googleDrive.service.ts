import { google } from "googleapis";
import { Readable } from "stream";
import { env } from "../config/env.js";

let driveClient: ReturnType<typeof google.drive> | null = null;
let cachedOAuthDriveClient: ReturnType<typeof google.drive> | null = null;
let cachedSaDriveClient: ReturnType<typeof google.drive> | null = null;
const folderCache = new Map<string, string>();
const inFlightFolderPromises = new Map<string, Promise<string>>();
let cachedVerifiedRootParent: { rootId: string; validParent: string } | null = null;
let inFlightRootVerifyPromise: Promise<string> | null = null;

export function resetGoogleDriveClient() {
  driveClient = null;
  cachedOAuthDriveClient = null;
  cachedSaDriveClient = null;
  folderCache.clear();
  inFlightFolderPromises.clear();
  cachedVerifiedRootParent = null;
  inFlightRootVerifyPromise = null;
}

/**
 * Initializes (and caches) an OAuth 2.0 Google Drive client using personal account credentials.
 * Reusing the singleton client keeps the OAuth2 access_token warm across uploads instead of
 * requesting a new token from oauth2.googleapis.com on every file.
 */
export function getOAuthDriveClient(): ReturnType<typeof google.drive> | null {
  if (cachedOAuthDriveClient) {
    return cachedOAuthDriveClient;
  }
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
    return null;
  }
  try {
    const oauth2Client = new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);
    oauth2Client.setCredentials({ refresh_token: GOOGLE_REFRESH_TOKEN });
    cachedOAuthDriveClient = google.drive({ version: "v3", auth: oauth2Client });
    return cachedOAuthDriveClient;
  } catch (err: any) {
    console.warn("[Google Drive] Failed to initialize OAuth2 client:", err?.message);
    return null;
  }
}

/**
 * Initializes (and caches) a Service Account JWT Google Drive client.
 */
export function getServiceAccountDriveClient(): ReturnType<typeof google.drive> | null {
  if (cachedSaDriveClient) {
    return cachedSaDriveClient;
  }
  const { GOOGLE_CLIENT_EMAIL, GOOGLE_PRIVATE_KEY, GOOGLE_PROJECT_ID } = env;
  if (!GOOGLE_CLIENT_EMAIL || !GOOGLE_PRIVATE_KEY) {
    return null;
  }
  try {
    let formattedKey = GOOGLE_PRIVATE_KEY;
    if (formattedKey.startsWith('"') && formattedKey.endsWith('"')) {
      try {
        formattedKey = JSON.parse(formattedKey);
      } catch {
        // use as-is
      }
    }
    formattedKey = formattedKey.replace(/\\n/g, "\n");

    const auth = new google.auth.JWT({
      email: GOOGLE_CLIENT_EMAIL,
      key: formattedKey,
      scopes: ["https://www.googleapis.com/auth/drive"],
      projectId: GOOGLE_PROJECT_ID || undefined,
    });

    cachedSaDriveClient = google.drive({ version: "v3", auth });
    return cachedSaDriveClient;
  } catch (err: any) {
    console.warn("[Google Drive] Failed to initialize Service Account client:", err?.message);
    return null;
  }
}

/**
 * Returns available Google Drive clients ordered by preference:
 * 1. OAuth 2.0 (User personal drive with actual storage quota & owned folders)
 * 2. Service Account JWT (Server-to-server fallback)
 */
export function getAvailableDriveClients(): Array<{ name: string; client: ReturnType<typeof google.drive> }> {
  const clients: Array<{ name: string; client: ReturnType<typeof google.drive> }> = [];

  const oauthClient = getOAuthDriveClient();
  if (oauthClient) {
    clients.push({ name: "OAuth 2.0 User Account", client: oauthClient });
  }

  const saClient = getServiceAccountDriveClient();
  if (saClient) {
    clients.push({ name: "Service Account", client: saClient });
  }

  return clients;
}

/**
 * Primary Google Drive client resolver.
 */
export function getGoogleDriveClient(): ReturnType<typeof google.drive> | null {
  if (driveClient) {
    return driveClient;
  }

  const clients = getAvailableDriveClients();
  if (clients.length > 0) {
    driveClient = clients[0]!.client;
    return driveClient;
  }

  return null;
}

export interface DriveStorageQuota {
  limitBytes: number | null;
  usageBytes: number;
  usageInDriveBytes: number;
  usageInDriveTrashBytes: number;
  freeBytes: number | null;
  usedPercent: number | null;
  isUnlimited: boolean;
  accountEmail?: string | null;
}

/**
 * Checks whether Google Drive credentials are configured, validates root folder access,
 * and returns live Google Drive storage quota metrics.
 */
export async function checkGoogleDriveHealth(): Promise<{
  isConfigured: boolean;
  rootFolderId: string;
  clientEmail: string | null;
  canEdit: boolean;
  storageQuota?: DriveStorageQuota | null;
  error?: string;
}> {
  const rootFolderId = env.GOOGLE_DRIVE_ROOT_FOLDER_ID;
  const clientEmail = env.GOOGLE_CLIENT_EMAIL || null;
  const drive = getGoogleDriveClient();

  if (!drive) {
    return {
      isConfigured: false,
      rootFolderId,
      clientEmail,
      canEdit: false,
      storageQuota: null,
      error: "Google Drive credentials (OAuth 2.0 or Service Account) are missing in environment.",
    };
  }

  const [folderRes, aboutRes] = await Promise.allSettled([
    drive.files.get({
      fileId: rootFolderId,
      fields: "id, name, mimeType, capabilities",
      supportsAllDrives: true,
    }),
    drive.about.get({
      fields: "storageQuota, user(displayName, emailAddress)",
    }),
  ]);

  let storageQuota: DriveStorageQuota | null = null;
  if (aboutRes.status === "fulfilled") {
    const q = aboutRes.value.data.storageQuota;
    if (q) {
      const limitBytes = q.limit ? Number(q.limit) : null;
      const usageBytes = Number(q.usage || 0);
      const usageInDriveBytes = Number(q.usageInDrive || 0);
      const usageInDriveTrashBytes = Number(q.usageInDriveTrash || 0);
      const isUnlimited = !limitBytes || limitBytes <= 0;
      const freeBytes = !isUnlimited && limitBytes !== null ? Math.max(0, limitBytes - usageBytes) : null;
      const usedPercent =
        !isUnlimited && limitBytes ? Math.min(100, Math.round((usageBytes / limitBytes) * 1000) / 10) : null;

      storageQuota = {
        limitBytes,
        usageBytes,
        usageInDriveBytes,
        usageInDriveTrashBytes,
        freeBytes,
        usedPercent,
        isUnlimited,
        accountEmail: aboutRes.value.data.user?.emailAddress || null,
      };
    }
  }

  if (folderRes.status === "fulfilled") {
    const canEdit = folderRes.value.data.capabilities?.canAddChildren ?? false;
    return {
      isConfigured: true,
      rootFolderId,
      clientEmail,
      canEdit,
      storageQuota,
    };
  }

  const err: any = folderRes.reason;
  const errMsg = err?.message || String(err);
  return {
    isConfigured: true,
    rootFolderId,
    clientEmail,
    canEdit: false,
    storageQuota,
    error: errMsg.includes("insufficientParentPermissions") || errMsg.includes("403")
      ? `Google account needs 'Editor' permission on Google Drive folder ${rootFolderId}.`
      : `Google Drive folder access note: ${errMsg}`,
  };
}

/**
 * Finds or creates a nested Google Drive folder under a parent folder.
 */
export async function getOrCreateDriveFolder(
  folderName: string,
  parentFolderId: string = env.GOOGLE_DRIVE_ROOT_FOLDER_ID,
  customDrive?: ReturnType<typeof google.drive>,
): Promise<string> {
  const drive = customDrive || getGoogleDriveClient();
  if (!drive) return parentFolderId;

  const cacheKey = `${parentFolderId}::${folderName}`;
  if (folderCache.has(cacheKey)) {
    return folderCache.get(cacheKey)!;
  }

  // Deduplicate concurrent lookups/creates for the exact same folder
  if (inFlightFolderPromises.has(cacheKey)) {
    return inFlightFolderPromises.get(cacheKey)!;
  }

  const lookupPromise = (async () => {
    try {
      const safeName = folderName.replace(/'/g, "\\'");
      const parentQuery = parentFolderId === "root" ? "'root' in parents" : `'${parentFolderId}' in parents`;
      const query = `${parentQuery} and name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;

      const listRes = await drive.files.list({
        q: query,
        fields: "files(id, name)",
        spaces: "drive",
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
      });

      const existing = listRes.data.files?.[0];
      if (existing?.id) {
        folderCache.set(cacheKey, existing.id);
        return existing.id;
      }

      const parents = parentFolderId && parentFolderId !== "root" ? [parentFolderId] : undefined;
      const createRes = await drive.files.create({
        requestBody: {
          name: folderName,
          mimeType: "application/vnd.google-apps.folder",
          parents,
        },
        fields: "id, name",
        supportsAllDrives: true,
      });

      if (createRes.data.id) {
        folderCache.set(cacheKey, createRes.data.id);
        return createRes.data.id;
      }
    } catch (err: any) {
      console.warn(`[Google Drive] Could not create folder '${folderName}' under '${parentFolderId}':`, err?.message);
    }

    return parentFolderId;
  })().finally(() => {
    inFlightFolderPromises.delete(cacheKey);
  });

  inFlightFolderPromises.set(cacheKey, lookupPromise);
  return lookupPromise;
}

async function getVerifiedRootParent(
  rootId: string,
  drive: ReturnType<typeof google.drive>,
): Promise<string> {
  if (cachedVerifiedRootParent && cachedVerifiedRootParent.rootId === rootId) {
    return cachedVerifiedRootParent.validParent;
  }

  if (inFlightRootVerifyPromise) {
    return inFlightRootVerifyPromise;
  }

  inFlightRootVerifyPromise = (async () => {
    let validParent = rootId;
    try {
      await drive.files.get({
        fileId: rootId,
        fields: "id, name",
        supportsAllDrives: true,
      });
      cachedVerifiedRootParent = { rootId, validParent };
      return validParent;
    } catch (err: any) {
      console.warn(`[Google Drive] Configured root folder (${rootId}) is not accessible: ${err?.message}. Checking fallback folders...`);
      const candidates = ["1ix9RDbXHK0JVqsxPyfxYL8M1bCdHdBze", "root"];
      validParent = "root";
      for (const cand of candidates) {
        if (cand === "root") {
          validParent = "root";
          break;
        }
        try {
          await drive.files.get({ fileId: cand, fields: "id", supportsAllDrives: true });
          validParent = cand;
          console.log(`[Google Drive] Using accessible fallback folder: ${cand}`);
          break;
        } catch {
          // try next candidate
        }
      }
      // Do not cache fallback if root verification failed transiently (e.g. invalid_grant)
      return validParent;
    }
  })().finally(() => {
    inFlightRootVerifyPromise = null;
  });

  return inFlightRootVerifyPromise;
}

/**
 * Resolves the structured destination folder for an upload:
 * Root -> Projects -> [Project Title] -> [Images / Videos] (or General -> [Images / Videos])
 */
export async function resolveTargetFolder(params: {
  projectTitle?: string | null;
  mediaType: "image" | "video";
  driveClient?: ReturnType<typeof google.drive>;
}): Promise<string> {
  const rootId = env.GOOGLE_DRIVE_ROOT_FOLDER_ID;
  const drive = params.driveClient || getGoogleDriveClient();
  if (!drive) return rootId;

  const validParent = await getVerifiedRootParent(rootId, drive);

  try {
    if (params.projectTitle && params.projectTitle.trim()) {
      const projectsFolderId = await getOrCreateDriveFolder("Projects", validParent, drive);
      const cleanProjectName = params.projectTitle.trim();
      const projectFolderId = await getOrCreateDriveFolder(cleanProjectName, projectsFolderId, drive);
      const subfolderName = params.mediaType === "video" ? "Videos" : "Images";
      return await getOrCreateDriveFolder(subfolderName, projectFolderId, drive);
    } else {
      const generalFolderId = await getOrCreateDriveFolder("General", validParent, drive);
      const subfolderName = params.mediaType === "video" ? "Videos" : "Images";
      return await getOrCreateDriveFolder(subfolderName, generalFolderId, drive);
    }
  } catch (folderErr: any) {
    console.warn("[Google Drive] Folder hierarchy resolution fallback to parent folder:", folderErr?.message);
    return validParent;
  }
}

/**
 * Uploads a file buffer directly to Google Drive permanent storage.
 * Supports multiple client fallback (OAuth2 primary, Service Account fallback)
 * and automatic root fallback if specific folder returns 404 or permission limits.
 */
export async function uploadFileToDrive(params: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  folderId?: string;
  projectTitle?: string;
  mediaType?: "image" | "video";
  isPublic?: boolean;
}): Promise<{
  fileId: string;
  driveFolderId: string;
  directUrl: string;
  thumbnailUrl: string;
  webViewLink?: string | null;
  webContentLink?: string | null;
}> {
  const clients = getAvailableDriveClients();
  if (clients.length === 0) {
    throw new Error(
      "Google Drive authentication is not configured. Please ensure Google Drive credentials are set.",
    );
  }

  const mediaType = params.mediaType || (params.mimeType.startsWith("video/") ? "video" : "image");

  let lastError: any = null;

  for (const { name, client } of clients) {
    try {
      const targetFolderId =
        params.folderId || (await resolveTargetFolder({ projectTitle: params.projectTitle, mediaType, driveClient: client }));

      let res: any;
      let effectiveFolderId = targetFolderId;

      try {
        const parents = targetFolderId && targetFolderId !== "root" ? [targetFolderId] : undefined;
        res = await client.files.create({
          requestBody: {
            name: params.fileName,
            parents,
            mimeType: params.mimeType,
          },
          media: {
            mimeType: params.mimeType,
            body: Readable.from(params.buffer),
          },
          fields: "id, name, webViewLink, webContentLink",
          supportsAllDrives: true,
        });
      } catch (uploadErr: any) {
        // If parent folder failed (404 Not Found, 403 Insufficient Parent Permissions, etc.), retry directly to user Drive root
        const errMsg = uploadErr?.message || "";
        if (
          uploadErr?.status === 404 ||
          uploadErr?.code === 404 ||
          errMsg.includes("File not found") ||
          uploadErr?.status === 403 ||
          errMsg.includes("insufficientParentPermissions")
        ) {
          console.warn(`[Google Drive] Parent folder (${targetFolderId}) rejected upload (${errMsg}). Retrying upload directly to root...`);
          effectiveFolderId = "root";
          res = await client.files.create({
            requestBody: {
              name: params.fileName,
              mimeType: params.mimeType,
            },
            media: {
              mimeType: params.mimeType,
              body: Readable.from(params.buffer),
            },
            fields: "id, name, webViewLink, webContentLink",
            supportsAllDrives: true,
          });
        } else {
          throw uploadErr;
        }
      }

      const fileId = res?.data?.id;
      if (!fileId) {
        throw new Error("Google Drive API returned empty file ID after upload.");
      }

      // Set public view permission so Google Global CDN renders instantly for all visitors
      if (params.isPublic !== false) {
        try {
          await client.permissions.create({
            fileId,
            requestBody: {
              role: "reader",
              type: "anyone",
            },
            supportsAllDrives: true,
          });
        } catch (permErr: any) {
          console.warn(`[Google Drive] Setting public permission note for ${fileId}:`, permErr?.message);
        }
      }

      const directUrl = buildDriveDirectUrl(fileId);
      const thumbnailUrl = buildDriveThumbnailUrl(fileId);

      return {
        fileId,
        driveFolderId: effectiveFolderId,
        directUrl,
        thumbnailUrl,
        webViewLink: res.data.webViewLink,
        webContentLink: res.data.webContentLink,
      };
    } catch (err: any) {
      console.warn(`[Google Drive] Upload attempt with ${name} failed:`, err?.message);
      lastError = err;
    }
  }

  const errMsg = lastError?.message || String(lastError);
  console.error(`[Google Drive Upload Error] All upload attempts to Google Drive failed: ${errMsg}`);
  throw new Error(
    `Google Drive upload failed: ${errMsg}. Please ensure the destination Google Drive folder (${env.GOOGLE_DRIVE_ROOT_FOLDER_ID}) has granted 'Editor' access to ${env.GOOGLE_CLIENT_EMAIL}.`,
  );
}

/**
 * Permanently deletes a file from Google Drive.
 * Attempts permanent purge, falling back to moving to trash if ownership permission limits apply.
 */
export async function deleteFileFromDrive(fileId: string): Promise<boolean> {
  if (!fileId || fileId.startsWith("sim-") || fileId.startsWith("err-")) {
    return true;
  }

  const clients = getAvailableDriveClients();
  if (clients.length === 0) {
    throw new Error("Google Drive is not configured. Cannot delete file from Drive.");
  }

  for (const { name, client } of clients) {
    try {
      await client.files.delete({
        fileId,
        supportsAllDrives: true,
      });
      return true;
    } catch (err: any) {
      if (err?.code === 404 || err?.status === 404) {
        console.warn(`[Google Drive] File ${fileId} was already removed from Drive.`);
        return true;
      }
      const errMsg = err?.message || String(err);
      // If permission denied (403: insufficient permissions / not owner), attempt to move to trash
      if (err?.code === 403 || err?.status === 403 || errMsg.toLowerCase().includes("permission")) {
        try {
          await client.files.update({
            fileId,
            requestBody: { trashed: true },
            supportsAllDrives: true,
          });
          console.warn(`[Google Drive] File ${fileId} moved to trash due to deletion permission limits (${name}).`);
          return true;
        } catch (trashErr: any) {
          console.warn(`[Google Drive] Trash fallback failed with ${name} for ${fileId}:`, trashErr?.message);
        }
      }
    }
  }

  return false;
}

/**
 * Retrieves metadata for a file from Google Drive.
 */
export async function getDriveFileMetadata(fileId: string) {
  const drive = getGoogleDriveClient();
  if (!drive) {
    throw new Error("Google Drive is not configured.");
  }

  const res = await drive.files.get({
    fileId,
    fields: "id, name, mimeType, size, createdTime, modifiedTime, webViewLink, webContentLink",
    supportsAllDrives: true,
  });

  return res.data;
}

/**
 * Builds direct Google Global CDN high-speed image endpoint.
 */
export function buildDriveDirectUrl(fileId: string): string {
  if (!fileId) return "";
  if (fileId.startsWith("http://") || fileId.startsWith("https://") || fileId.startsWith("/")) {
    return fileId;
  }
  return `https://lh3.googleusercontent.com/d/${fileId}`;
}

/**
 * Builds Google Drive high-resolution thumbnail endpoint.
 */
export function buildDriveThumbnailUrl(fileId: string, size = 1600): string {
  if (!fileId) return "";
  if (fileId.startsWith("http://") || fileId.startsWith("https://") || fileId.startsWith("/")) {
    return fileId;
  }
  return `https://drive.google.com/thumbnail?id=${fileId}&sz=w${size}`;
}

/**
 * Initiates a Google Drive Resumable Upload session so the browser can upload
 * large files in 8MB chunks directly to Google Drive, bypassing serverless payload limits.
 */
export async function createResumableUploadSession(params: {
  fileName: string;
  mimeType: string;
  fileSize: number;
  projectTitle?: string;
  mediaType?: "image" | "video";
  origin?: string;
}): Promise<{
  sessionUrl: string;
  targetFolderId: string;
  cleanFileName: string;
}> {
  const clients = getAvailableDriveClients();
  if (clients.length === 0) {
    throw new Error("Google Drive authentication is not configured.");
  }

  const mediaType = params.mediaType || (params.mimeType.startsWith("video/") ? "video" : "image");
  let lastError: any = null;

  for (const { name, client } of clients) {
    try {
      const authClient: any = (client as any).context?._options?.auth;
      const tokenResponse = await authClient?.getAccessToken?.();
      const accessToken = typeof tokenResponse === "string" ? tokenResponse : tokenResponse?.token;
      if (!accessToken) {
        throw new Error(`Unable to acquire access token from ${name}`);
      }

      const targetFolderId = await resolveTargetFolder({
        projectTitle: params.projectTitle,
        mediaType,
        driveClient: client,
      });

      const parents = targetFolderId && targetFolderId !== "root" ? [targetFolderId] : undefined;
      const headers: Record<string, string> = {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": params.mimeType,
        "X-Upload-Content-Length": String(params.fileSize),
      };
      if (params.origin) {
        headers.Origin = params.origin;
      }

      const initRes = await fetch(
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType,size,webViewLink,webContentLink",
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            name: params.fileName,
            mimeType: params.mimeType,
            ...(parents ? { parents } : {}),
          }),
        },
      );

      if (!initRes.ok) {
        const errText = await initRes.text().catch(() => "");
        if (initRes.status === 401 || initRes.status === 403 || initRes.status === 404) {
          throw new Error(`Google Drive rejected session init (${initRes.status}): ${errText.slice(0, 160)}`);
        }
        throw new Error(`Google Drive session error (${initRes.status})`);
      }

      const sessionUrl = initRes.headers.get("location");
      if (!sessionUrl) {
        throw new Error("Google Drive did not return a resumable upload session URL.");
      }

      return {
        sessionUrl,
        targetFolderId,
        cleanFileName: params.fileName,
      };
    } catch (err: any) {
      lastError = err;
      console.warn(`[Google Drive] Resumable session init failed for ${name}:`, err?.message);
    }
  }

  throw lastError || new Error("Failed to initiate Google Drive resumable upload session.");
}

/**
 * Queries Google Drive resumable upload status server-side to determine
 * the exact last confirmed byte offset (since Range header is not CORS-exposed).
 */
export async function queryResumableUploadStatus(
  sessionUrl: string,
  totalSize: number,
): Promise<{
  completed: boolean;
  expired: boolean;
  uploadedBytes: number;
  fileId?: string;
}> {
  if (!sessionUrl.startsWith("https://www.googleapis.com/upload/drive/v3/files")) {
    throw new Error("Invalid Google Drive resumable session URL.");
  }

  const res = await fetch(sessionUrl, {
    method: "PUT",
    headers: {
      "Content-Range": `bytes */${totalSize}`,
    },
  });

  if (res.status === 200 || res.status === 201) {
    const data: any = await res.json().catch(() => ({}));
    return {
      completed: true,
      expired: false,
      uploadedBytes: totalSize,
      fileId: data?.id,
    };
  }

  if (res.status === 308) {
    const rangeHeader = res.headers.get("range");
    if (rangeHeader) {
      const match = rangeHeader.match(/bytes=0-(\d+)/);
      if (match?.[1]) {
        return {
          completed: false,
          expired: false,
          uploadedBytes: parseInt(match[1], 10) + 1,
        };
      }
    }
    return {
      completed: false,
      expired: false,
      uploadedBytes: 0,
    };
  }

  if (res.status === 404 || res.status === 410) {
    return {
      completed: false,
      expired: true,
      uploadedBytes: 0,
    };
  }

  throw new Error(`Unexpected Drive upload status response: ${res.status}`);
}

/**
 * Sets public read permissions (when visible) and retrieves Drive file links.
 * Skips redundant files.get round-trip when knownFolderId is already provided.
 */
export async function finalizeDriveFilePermissions(
  fileId: string,
  isPublic: boolean,
  knownFolderId?: string,
): Promise<{
  fileId: string;
  driveFolderId?: string;
  directUrl: string;
  thumbnailUrl: string;
  webViewLink?: string | null;
  webContentLink?: string | null;
  timings: {
    drivePermMs: number;
    driveMetaMs: number;
  };
}> {
  const drive = getGoogleDriveClient();
  let drivePermMs = 0;
  let driveMetaMs = 0;
  let meta: any = {};

  const withTimeout = <T>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
    Promise.race([
      promise,
      new Promise<T>((_, reject) =>
        setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms),
      ),
    ]);

  const permPromise = (async () => {
    if (!drive || !isPublic) return;
    const t0 = Date.now();
    try {
      await withTimeout(
        drive.permissions.create({
          fileId,
          requestBody: { role: "reader", type: "anyone" },
          supportsAllDrives: true,
        }),
        8000,
        "drive.permissions.create",
      );
    } catch (permErr: any) {
      console.warn(`[Google Drive] Permission note for ${fileId}:`, permErr?.message);
    } finally {
      drivePermMs = Date.now() - t0;
    }
  })();

  const metaPromise = (async () => {
    // Skip redundant files.get round-trip when knownFolderId is already available
    if (!drive || knownFolderId) return;
    const t0 = Date.now();
    try {
      const res = await withTimeout(
        drive.files.get({
          fileId,
          fields: "id, name, parents, webViewLink, webContentLink",
          supportsAllDrives: true,
        }),
        8000,
        "drive.files.get",
      );
      meta = res.data || {};
    } catch {
      // non-fatal
    } finally {
      driveMetaMs = Date.now() - t0;
    }
  })();

  await Promise.all([permPromise, metaPromise]);

  return {
    fileId,
    driveFolderId: knownFolderId || (Array.isArray(meta.parents) ? meta.parents[0] : undefined),
    directUrl: buildDriveDirectUrl(fileId),
    thumbnailUrl: buildDriveThumbnailUrl(fileId),
    webViewLink: meta.webViewLink || `https://drive.google.com/file/d/${fileId}/view`,
    webContentLink: meta.webContentLink || `https://drive.google.com/uc?id=${fileId}&export=download`,
    timings: { drivePermMs, driveMetaMs },
  };
}
