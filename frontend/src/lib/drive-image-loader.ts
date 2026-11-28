import { API_BASE_URL } from "@/config/api";

/**
 * Global Caches for Google Drive Images
 */
// Successfully loaded and verified URLs (naturalWidth > 1 && naturalHeight > 1)
export const verifiedUrlsCache = new Set<string>();

// Timed Failure Map: fileId/URL -> timestamp of failure (TTL: 45 seconds)
// Prevents rapid infinite retries during transient network/CDN glitches,
// but ensures images are never permanently blacklisted for the entire browser session.
const FAILED_URL_TTL_MS = 45000;
const failureTimestamps = new Map<string, number>();

export const failedUrlsCache = {
  has(key: string): boolean {
    const ts = failureTimestamps.get(key);
    if (!ts) return false;
    if (Date.now() - ts > FAILED_URL_TTL_MS) {
      failureTimestamps.delete(key);
      return false;
    }
    return true;
  },
  add(key: string): void {
    failureTimestamps.set(key, Date.now());
  },
  delete(key: string): boolean {
    return failureTimestamps.delete(key);
  },
  clear(): void {
    failureTimestamps.clear();
  },
  get size(): number {
    const now = Date.now();
    for (const [k, ts] of failureTimestamps.entries()) {
      if (now - ts > FAILED_URL_TTL_MS) failureTimestamps.delete(k);
    }
    return failureTimestamps.size;
  },
};

// Mapping of fileId -> working candidate endpoint to instantly reuse the best URL across components
export const fileIdEndpointCache = new Map<string, string>();

// In-flight promises to deduplicate concurrent requests for the exact same image
const inFlightPromises = new Map<string, Promise<string>>();

/**
 * Extracts a Google Drive File ID from any Google Drive/UserContent URL or raw ID string.
 */
export function extractGoogleDriveId(srcOrId?: string): string | null {
  if (!srcOrId || typeof srcOrId !== "string") return null;
  let trimmed = srcOrId.trim();

  // Strip database / seed prefix if present (e.g. drive_media_16T2338T2eCSomTPnKV...)
  if (trimmed.startsWith("drive_media_")) {
    trimmed = trimmed.replace(/^drive_media_/, "");
  }

  // Guard against non-Google URLs and special schemes
  if (
    trimmed.startsWith("local-") ||
    trimmed.startsWith("sim-") ||
    trimmed.startsWith("err-") ||
    trimmed.startsWith("mem_") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("data:") ||
    trimmed.includes("/api/media/local/") ||
    trimmed.includes("localhost:")
  ) {
    return null;
  }

  // 1. lh3.googleusercontent.com/d/ID (with optional size parameter like =w1200)
  const dMatch = trimmed.match(/lh3\.googleusercontent\.com\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i);
  if (dMatch?.[1]) return dMatch[1];

  // 2. drive.google.com/thumbnail?id=ID
  const thumbMatch = trimmed.match(/drive\.google\.com\/thumbnail\?.*id=([a-zA-Z0-9_-]+)/i);
  if (thumbMatch?.[1]) return thumbMatch[1];

  // 3. drive.google.com/uc?id=ID
  const ucMatch = trimmed.match(/drive\.google\.com\/uc\?.*id=([a-zA-Z0-9_-]+)/i);
  if (ucMatch?.[1]) return ucMatch[1];

  // 4. drive.google.com/file/d/ID
  const fileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (fileMatch?.[1]) return fileMatch[1];

  // 5. drive.google.com/open?id=ID
  const openMatch = trimmed.match(/drive\.google\.com\/open\?.*id=([a-zA-Z0-9_-]+)/i);
  if (openMatch?.[1]) return openMatch[1];

  // 6. Generic googleusercontent / drive regex
  const genMatch = trimmed.match(/(?:lh\d+|drive)\.google(?:usercontent)?\.com\/.*[?&/=]([a-zA-Z0-9_-]{28,45})/i);
  if (genMatch?.[1]) return genMatch[1];

  // 7. Clean alphanumeric Drive ID (28-45 chars, no slashes or dots)
  if (/^[a-zA-Z0-9_-]{28,45}$/.test(trimmed) && !trimmed.includes(".")) {
    return trimmed;
  }

  return null;
}

/**
 * Builds responsive srcset for Google Edge CDN (lh3.googleusercontent.com) with WebP (-rw).
 */
export function buildDriveSrcSet(extractedId: string): string {
  return [480, 800, 1200, 1600]
    .map((w) => `https://lh3.googleusercontent.com/d/${extractedId}=w${w}-rw ${w}w`)
    .join(", ");
}

/**
 * Builds an optimized, ordered list of high-availability Google Drive image endpoints.
 */
export function buildDriveCandidateUrls(
  src?: string,
  driveId?: string,
  fallbackUrls: string[] = [],
  targetWidth: number = 1200,
): string[] {
  const extractedId = extractGoogleDriveId(driveId) || extractGoogleDriveId(src);
  const candidates: string[] = [];
  const proxyBase = API_BASE_URL.replace(/\/$/, "");

  // Normalize local uploads so stale ports (e.g. 5001) always route to the active API
  const normalizeLocal = (url?: string): string[] => {
    if (!url) return [];
    if (url.includes("/api/media/local/")) {
      const filename = url.split("/api/media/local/").pop()?.split("?")[0];
      if (filename) {
        return [
          `${proxyBase}/media/local/${filename}`,
          `/api/media/local/${filename}`,
        ];
      }
    }
    return [url];
  };

  if (extractedId) {
    // If we already know a working endpoint for this specific fileId, put it first!
    const knownWorking = fileIdEndpointCache.get(extractedId);
    if (knownWorking) {
      candidates.push(knownWorking);
    }

    // 1. Direct Google Edge CDN with WebP negotiation & responsive sizing (0 redirects, ~55-60% smaller)
    const edgeWebp = `https://lh3.googleusercontent.com/d/${extractedId}=w${targetWidth}-rw`;
    if (!candidates.includes(edgeWebp)) candidates.push(edgeWebp);

    // 2. Direct Google Edge CDN (JPEG/original fallback, 0 redirects)
    const edgeCdn = `https://lh3.googleusercontent.com/d/${extractedId}=w${targetWidth}`;
    if (!candidates.includes(edgeCdn)) candidates.push(edgeCdn);

    // 3. Google High-Res Thumbnail (Universal Google Drive endpoint)
    const thumb1000 = `https://drive.google.com/thumbnail?id=${extractedId}&sz=w1000`;
    if (!candidates.includes(thumb1000)) candidates.push(thumb1000);

    // 4. High-speed backend cached proxy (RAM LRU, verified Service Account, 0ms on warm)
    const backendProxy = `${proxyBase}/media/drive-image/${extractedId}`;
    if (!candidates.includes(backendProxy)) candidates.push(backendProxy);

    // 5. Google Max-Res Thumbnail
    const thumb1600 = `https://drive.google.com/thumbnail?id=${extractedId}&sz=w1600`;
    if (!candidates.includes(thumb1600)) candidates.push(thumb1600);
  }

  // 5. Original provided src (with local URL normalization)
  if (src) {
    for (const normalized of normalizeLocal(src)) {
      if (normalized && !candidates.includes(normalized)) {
        candidates.push(normalized);
      }
    }
  }

  // 6. Consumer-provided fallback URLs (with local URL normalization)
  for (const url of fallbackUrls) {
    if (url) {
      for (const normalized of normalizeLocal(url)) {
        if (normalized && !candidates.includes(normalized)) {
          candidates.push(normalized);
        }
      }
    }
  }

  return candidates;
}

/**
 * Intelligent Image Preloader with In-Flight Deduplication & Verification
 */
export function preloadAndVerifyImage(url: string): Promise<string> {
  if (!url) return Promise.reject(new Error("Empty image URL"));
  if (verifiedUrlsCache.has(url)) return Promise.resolve(url);

  // Return in-flight promise if another component is currently verifying this exact URL
  if (inFlightPromises.has(url)) {
    return inFlightPromises.get(url)!;
  }

  const promise = new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";

    let isSettled = false;

    const cleanup = () => {
      isSettled = true;
      img.onload = null;
      img.onerror = null;
    };

    img.onload = () => {
      if (isSettled) return;
      // Usability check: ensure valid dimensions
      if (img.naturalWidth > 1 && img.naturalHeight > 1) {
        cleanup();
        verifiedUrlsCache.add(url);
        resolve(url);
      } else {
        cleanup();
        reject(new Error(`Image loaded with unusable dimensions (${img.naturalWidth}x${img.naturalHeight})`));
      }
    };

    img.onerror = () => {
      if (isSettled) return;
      cleanup();
      reject(new Error(`Failed to load image from ${url}`));
    };

    img.src = url;
  }).finally(() => {
    inFlightPromises.delete(url);
  });

  inFlightPromises.set(url, promise);
  return promise;
}

/**
 * Calculate exponential backoff delay with random jitter
 * Default: ~350ms base, factor 1.5, + 50-120ms random jitter
 */
export function calculateRetryDelay(attempt: number, baseMs = 350): number {
  const exponential = baseMs * Math.pow(1.5, attempt);
  const jitter = Math.floor(Math.random() * 120) + 40;
  return Math.min(Math.round(exponential + jitter), 2500);
}

/**
 * Evict a deleted image from memory caches
 */
export function evictFromImageCache(driveIdOrUrl?: string): void {
  if (!driveIdOrUrl) {
    verifiedUrlsCache.clear();
    fileIdEndpointCache.clear();
    failedUrlsCache.clear();
    return;
  }

  const id = extractGoogleDriveId(driveIdOrUrl) || driveIdOrUrl;
  fileIdEndpointCache.delete(id);

  for (const url of Array.from(verifiedUrlsCache)) {
    if (url.includes(id)) {
      verifiedUrlsCache.delete(url);
    }
  }

  failedUrlsCache.delete(id);
}


