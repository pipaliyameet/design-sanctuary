import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Maximize2, Image as ImageIcon, RefreshCw } from "lucide-react";
import {
  extractGoogleDriveId,
  buildDriveCandidateUrls,
  buildDriveSrcSet,
  verifiedUrlsCache,
  failedUrlsCache,
  fileIdEndpointCache,
  preloadAndVerifyImage,
  calculateRetryDelay,
} from "@/lib/drive-image-loader";

// Re-export core loader functions for backward compatibility with existing imports
export { extractGoogleDriveId, buildDriveCandidateUrls };

/**
 * Preloads an image into the browser's cache and verifies usability.
 */
export function preloadImage(src: string): Promise<void> {
  return preloadAndVerifyImage(src)
    .then(() => {})
    .catch(() => {});
}

export interface DriveImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  driveId?: string;
  fallbackUrls?: string[];
  showZoomBadge?: boolean;
  onOpenZoom?: () => void;
  onStatusChange?: (status: "loading" | "loaded" | "error") => void;
  wrapperClassName?: string;
  autoAspect?: boolean;
  priority?: boolean;
  eager?: boolean;
  targetWidth?: number;
  maxRetries?: number;
}

export function DriveImage({
  src,
  alt,
  className,
  wrapperClassName,
  driveId,
  fallbackUrls = [],
  showZoomBadge = false,
  autoAspect = false,
  priority = false,
  eager = false,
  targetWidth = 1200,
  maxRetries = 2,
  onOpenZoom,
  onStatusChange,
  style,
  ...props
}: DriveImageProps) {
  const fallbackKey = fallbackUrls.filter(Boolean).join("|");
  const candidateUrls = useMemo(
    () => buildDriveCandidateUrls(src, driveId, fallbackUrls, targetWidth),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [src, driveId, fallbackKey, targetWidth],
  );

  const extractedId = useMemo(
    () => extractGoogleDriveId(driveId) || extractGoogleDriveId(src),
    [driveId, src],
  );

  const firstCandidate = candidateUrls[0] || src || "";

  // Check if image is already verified and warm in memory/session cache
  const isPrecached = useMemo(() => {
    if (firstCandidate && verifiedUrlsCache.has(firstCandidate)) return true;
    if (extractedId) {
      const knownEndpoint = fileIdEndpointCache.get(extractedId);
      if (knownEndpoint && verifiedUrlsCache.has(knownEndpoint)) return true;
    }
    return false;
  }, [firstCandidate, extractedId]);

  const isKnownFailed = useMemo(
    () => Boolean(extractedId && failedUrlsCache.has(extractedId)),
    [extractedId],
  );

  const [candidateIndex, setCandidateIndex] = useState(0);
  const [attemptCount, setAttemptCount] = useState(0);
  const [status, setStatus] = useState<"loading" | "loaded" | "error">(
    isPrecached ? "loaded" : isKnownFailed ? "error" : "loading",
  );
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);

  const retryTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Sync state whenever image source changes
  useEffect(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    setCandidateIndex(0);
    setAttemptCount(0);
    setAspectRatio(null);

    const first = candidateUrls[0] || src || "";
    const warm =
      (first && verifiedUrlsCache.has(first)) ||
      (extractedId &&
        fileIdEndpointCache.has(extractedId) &&
        verifiedUrlsCache.has(fileIdEndpointCache.get(extractedId)!));
    const failed = Boolean(extractedId && failedUrlsCache.has(extractedId));

    if (warm) {
      setStatus("loaded");
    } else if (failed || (!src && !driveId && candidateUrls.length === 0)) {
      setStatus("error");
    } else {
      setStatus("loading");
    }
  }, [src, driveId, firstCandidate, extractedId, targetWidth]);

  // Clean up any pending retry timers on unmount
  useEffect(() => {
    return () => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  const currentCandidate = candidateUrls[candidateIndex] || src || "";

  // Compute active image URL with retry query if retrying same endpoint
  const activeSrc = useMemo(() => {
    if (!currentCandidate) return "";
    if (attemptCount > 0) {
      const separator = currentCandidate.includes("?") ? "&" : "?";
      return `${currentCandidate}${separator}_r=${attemptCount}`;
    }
    return currentCandidate;
  }, [currentCandidate, attemptCount]);

  // Use responsive srcset only when actively serving from lh3.googleusercontent.com WebP endpoint
  const activeSrcSet = useMemo(() => {
    if (!extractedId || attemptCount > 0) return undefined;
    if (currentCandidate.includes("lh3.googleusercontent.com/d/") && currentCandidate.includes("-rw")) {
      return buildDriveSrcSet(extractedId);
    }
    return undefined;
  }, [extractedId, currentCandidate, attemptCount]);

  const resolvedSizes = props.sizes || (priority ? "100vw" : "(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw");

  const handleError = useCallback(() => {
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    // Step 1: Immediately advance to the next candidate endpoint without stalling
    if (candidateIndex < candidateUrls.length - 1) {
      setCandidateIndex((prev) => prev + 1);
      return;
    }

    // Step 2: All candidates exhausted for this pass. Retry from candidate 0 if attemptCount < maxRetries
    if (attemptCount < maxRetries) {
      const nextAttempt = attemptCount + 1;
      const delay = calculateRetryDelay(nextAttempt);
      retryTimerRef.current = setTimeout(() => {
        setCandidateIndex(0);
        setAttemptCount(nextAttempt);
      }, delay);
      return;
    }

    // Step 3: All candidates and retries exhausted -> mark as failed
    if (extractedId) {
      failedUrlsCache.add(extractedId);
    }
    setStatus("error");
  }, [attemptCount, candidateIndex, candidateUrls.length, extractedId, maxRetries]);

  const handleLoad = useCallback(
    (e: React.SyntheticEvent<HTMLImageElement>) => {
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }

      const img = e.currentTarget;
      // Usability verification: reject 0x0 or corrupted 1x1 responses
      if (!img || img.naturalWidth <= 1 || img.naturalHeight <= 1) {
        handleError();
        return;
      }

      // Add to global verified caches for instant 0ms retrieval
      if (currentCandidate) {
        verifiedUrlsCache.add(currentCandidate);
        if (src) verifiedUrlsCache.add(src);
      }
      if (extractedId && currentCandidate) {
        fileIdEndpointCache.set(extractedId, currentCandidate);
      }

      if (img.naturalWidth && img.naturalHeight) {
        setAspectRatio(img.naturalWidth / img.naturalHeight);
      }

      setStatus("loaded");
    },
    [currentCandidate, src, extractedId, handleError],
  );

  // Notify parent when loading status changes
  useEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  // Generous 12-second safeguard for dead/zombie connections (avoids early aborts)
  useEffect(() => {
    if (status !== "loading" || !activeSrc) return;

    const hangTimer = setTimeout(() => {
      if (status === "loading") {
        handleError();
      }
    }, 7000);

    return () => clearTimeout(hangTimer);
  }, [status, activeSrc, handleError]);

  const handleManualRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (extractedId) {
      failedUrlsCache.delete(extractedId);
    }
    setCandidateIndex(0);
    setAttemptCount(0);
    setStatus("loading");
  };

  const wrapperStyle = useMemo(() => {
    const base: React.CSSProperties = { ...style };
    if (autoAspect && aspectRatio) {
      base.aspectRatio = `${aspectRatio}`;
    } else if (status === "loading" && !style?.height && !style?.aspectRatio) {
      base.minHeight = base.minHeight || "240px";
    }
    return base;
  }, [style, autoAspect, aspectRatio, status]);

  return (
    <div
      data-protected-media="true"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={cn("relative overflow-hidden select-none", wrapperClassName)}
      style={wrapperStyle}
      onClick={onOpenZoom}
    >
      {/* Quiet Shimmer Surface While Loading (no text/icon clutter) */}
      {status === "loading" && (
        <div className="absolute inset-0 z-0 bg-secondary/35 animate-pulse pointer-events-none" />
      )}

      {/* Fallback View if all candidate endpoints fail */}
      {status === "error" ? (
        <div className="flex h-full w-full min-h-[140px] flex-col items-center justify-center bg-muted/40 p-3 text-center">
          <ImageIcon className="size-6 text-muted-foreground/60 mb-1.5" />
          <p className="text-xs font-medium text-foreground/80">Image Unavailable</p>
          <button
            type="button"
            onClick={handleManualRetry}
            className="mt-2 inline-flex items-center gap-1 rounded border border-border bg-card px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-accent hover:text-accent transition-colors cursor-pointer shadow-xs"
          >
            <RefreshCw className="size-3" />
            <span>Reload</span>
          </button>
        </div>
      ) : (
        <img
          src={activeSrc}
          srcSet={activeSrcSet}
          sizes={activeSrcSet ? resolvedSizes : props.sizes}
          alt={alt || "Architectural Interior"}
          referrerPolicy="no-referrer"
          decoding={priority ? "sync" : "async"}
          loading={priority || eager ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          onLoad={handleLoad}
          onError={handleError}
          className={cn(
            "transition-opacity duration-300 ease-out select-none",
            priority || status === "loaded" ? "opacity-100" : "opacity-0",
            className,
          )}
          {...props}
        />
      )}

      {/* Optional Zoom Trigger Overlay */}
      {showZoomBadge && onOpenZoom && status === "loaded" && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenZoom();
          }}
          className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded bg-black/85 backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-white shadow-md transition-all hover:bg-accent hover:text-accent-foreground cursor-pointer"
          title="Open Photo in Fullscreen Lightbox"
        >
          <Maximize2 className="size-3.5" />
          <span>Expand View</span>
        </button>
      )}
    </div>
  );
}
