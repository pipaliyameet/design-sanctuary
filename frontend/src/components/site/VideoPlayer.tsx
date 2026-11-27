import { useEffect, useState } from "react";
import { Play, Film } from "lucide-react";
import { resolveMediaVideoUrl } from "@/lib/google-drive-photos";
import { extractGoogleDriveId } from "@/lib/drive-image-loader";
import { cn } from "@/lib/utils";

interface VideoMediaRef {
  id?: string;
  driveFileId?: string;
  title?: string;
  url?: string;
  thumbnailUrl?: string;
  thumbnail_url?: string;
  driveViewUrl?: string;
  streamUrl?: string;
}

/**
 * Grid/card video preview that shows a Drive thumbnail when available and
 * seamlessly falls back to rendering the first video frame + a crisp Play badge.
 */
export function DriveVideoThumbnail({
  media,
  className,
  showPlayBadge = true,
}: {
  media: VideoMediaRef;
  className?: string;
  showPlayBadge?: boolean;
}) {
  const driveId =
    (media.driveFileId || extractGoogleDriveId(media.id) || extractGoogleDriveId(media.url) || "").trim();
  const poster =
    media.thumbnailUrl ||
    media.thumbnail_url ||
    (driveId ? `/api/media/drive-image/${driveId}?sz=w800` : "");
  const streamUrl = resolveMediaVideoUrl(media);

  const [thumbFailed, setThumbFailed] = useState(!poster);

  useEffect(() => {
    setThumbFailed(!poster);
  }, [poster, media.id]);

  return (
    <div
      data-protected-media="true"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className={cn("relative w-full h-full bg-black overflow-hidden select-none", className)}
    >
      {!thumbFailed && poster ? (
        <img
          src={poster}
          alt={media.title || "Studio Video"}
          loading="lazy"
          decoding="async"
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          onError={() => setThumbFailed(true)}
          className="size-full object-cover transition-transform duration-500 group-hover:scale-105 select-none"
        />
      ) : streamUrl ? (
        <video
          src={`${streamUrl}#t=0.2`}
          muted
          playsInline
          preload="metadata"
          controlsList="nodownload noremoteplayback noplaybackrate"
          disablePictureInPicture
          disableRemotePlayback
          onContextMenu={(e) => e.preventDefault()}
          className="size-full object-cover select-none"
        />
      ) : (
        <div className="size-full flex items-center justify-center bg-stone-900 text-stone-400">
          <Film className="size-8 opacity-60" />
        </div>
      )}

      {showPlayBadge && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="flex size-11 sm:size-12 items-center justify-center rounded-full bg-black/70 border border-white/30 text-white backdrop-blur-md shadow-xl transition-transform duration-300 group-hover:scale-110 group-hover:bg-accent group-hover:text-accent-foreground">
            <Play className="size-5 fill-current ml-0.5" />
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * Full lightbox/inspector HTML5 video player with Drive embed fallback and download protection.
 */
export function DriveVideoPlayer({
  media,
  className,
}: {
  media: VideoMediaRef;
  className?: string;
}) {
  const driveId =
    (media.driveFileId || extractGoogleDriveId(media.id) || extractGoogleDriveId(media.url) || "").trim();
  const streamUrl = resolveMediaVideoUrl(media);
  const poster =
    media.thumbnailUrl ||
    media.thumbnail_url ||
    (driveId ? `/api/media/drive-image/${driveId}?sz=w1200` : undefined);
  const embedUrl = driveId ? `https://drive.google.com/file/d/${driveId}/preview` : "";

  const [useEmbedFallback, setUseEmbedFallback] = useState(false);

  useEffect(() => {
    setUseEmbedFallback(false);
  }, [media.id, streamUrl]);

  if (useEmbedFallback && embedUrl) {
    return (
      <div
        data-protected-media="true"
        onContextMenu={(e) => e.preventDefault()}
        className="relative w-full h-full min-h-[260px] flex flex-col items-center justify-center bg-black rounded overflow-hidden select-none"
      >
        <iframe
          src={embedUrl}
          title={media.title || "Video Preview"}
          allow="autoplay; fullscreen"
          allowFullScreen
          className="w-full h-full min-h-[280px] lg:min-h-[460px] border-0"
        />
        {/* Block Drive top-right popout/download button in preview iframe */}
        <div
          aria-hidden="true"
          onContextMenu={(e) => e.preventDefault()}
          className="absolute top-0 right-0 w-16 h-14 z-20 bg-transparent"
        />
      </div>
    );
  }

  return (
    <div
      data-protected-media="true"
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
      className="relative w-full h-full flex items-center justify-center bg-black select-none"
    >
      <video
        key={streamUrl}
        src={streamUrl}
        poster={poster}
        controls
        autoPlay
        playsInline
        preload="metadata"
        controlsList="nodownload noremoteplayback noplaybackrate"
        disablePictureInPicture
        disableRemotePlayback
        onContextMenu={(e) => e.preventDefault()}
        onError={() => {
          if (embedUrl) setUseEmbedFallback(true);
        }}
        className={cn("max-h-full max-w-full rounded shadow-2xl bg-black select-none", className)}
      />
      {!streamUrl && !embedUrl && (
        <div className="flex flex-col items-center gap-2 text-xs text-white/70 p-6">
          <Film className="size-8 opacity-60" />
          <span>Video stream unavailable.</span>
        </div>
      )}
    </div>
  );
}
