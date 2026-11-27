import { useEffect, useRef, useState } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Download,
  FolderOpen,
  Maximize2,
  ZoomIn,
  ZoomOut,
  MapPin,
  ArrowRight,
} from "lucide-react";
import { isVideoMedia, type GoogleDrivePhoto } from "@/lib/google-drive-photos";
import { DriveImage } from "./DriveImage";
import { DriveVideoPlayer } from "./VideoPlayer";
import { FavoriteButton } from "./FavoriteButton";
import { cn } from "@/lib/utils";

interface PhotoLightboxModalProps {
  photo: GoogleDrivePhoto | null;
  photosList?: GoogleDrivePhoto[];
  isOpen: boolean;
  onClose: () => void;
  onSelectPhoto?: (photo: GoogleDrivePhoto) => void;
}

export function PhotoLightboxModal({
  photo,
  photosList = [],
  isOpen,
  onClose,
  onSelectPhoto,
}: PhotoLightboxModalProps) {
  const [isZoomed, setIsZoomed] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);

  // Reset zoom on photo change
  useEffect(() => {
    setIsZoomed(false);
  }, [photo?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen || !photo) return;
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && photosList.length > 0) {
        const idx = photosList.findIndex((p) => p.id === photo.id);
        if (idx > 0) {
          onSelectPhoto?.(photosList[idx - 1]!);
        } else if (idx === 0) {
          onSelectPhoto?.(photosList[photosList.length - 1]!);
        }
      }
      if (e.key === "ArrowRight" && photosList.length > 0) {
        const idx = photosList.findIndex((p) => p.id === photo.id);
        if (idx < photosList.length - 1 && idx !== -1) {
          onSelectPhoto?.(photosList[idx + 1]!);
        } else if (idx === photosList.length - 1) {
          onSelectPhoto?.(photosList[0]!);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, photo, photosList, onClose, onSelectPhoto]);

  if (!isOpen || !photo) return null;

  const currentIndex = photosList.findIndex((p) => p.id === photo.id);
  const total = photosList.length;
  const isVideo = isVideoMedia(photo);

  const handlePrev = () => {
    if (total <= 1) return;
    const prevIdx = currentIndex > 0 ? currentIndex - 1 : total - 1;
    onSelectPhoto?.(photosList[prevIdx]!);
  };

  const handleNext = () => {
    if (total <= 1) return;
    const nextIdx = currentIndex < total - 1 ? currentIndex + 1 : 0;
    onSelectPhoto?.(photosList[nextIdx]!);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.targetTouches[0]?.clientX ?? null;
    touchEndX.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.targetTouches[0]?.clientX ?? null;
  };

  const handleTouchEnd = () => {
    if (touchStartX.current === null || touchEndX.current === null) return;
    const distance = touchStartX.current - touchEndX.current;
    const minSwipeDistance = 45;
    if (distance > minSwipeDistance) {
      handleNext();
    } else if (distance < -minSwipeDistance) {
      handlePrev();
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };


  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/95 backdrop-blur-xl p-0 sm:p-4 lg:p-6 transition-all duration-300 animate-in fade-in"
      onClick={onClose}
    >
      {/* Desktop Top Header Bar */}
      <div
        className="hidden lg:flex absolute top-4 left-4 right-4 z-20 items-center justify-between text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3">
          <span className="rounded bg-white/10 px-3 py-1 text-xs font-mono tracking-wider">
            {currentIndex >= 0 ? `${currentIndex + 1} / ${total}` : `PHOTO #${photo.index}`}
          </span>
          <span className="text-xs uppercase tracking-widest text-white/70">
            {photo.category}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <FavoriteButton
            photo={photo}
            variant="circle"
            className="size-9 bg-white/15 text-white hover:bg-white/25 border-white/25 shadow-none"
            iconClassName="size-4 text-white"
          />
          <button
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-full bg-white/15 border border-white/25 text-white hover:bg-white/25 transition-colors cursor-pointer"
            aria-label="Close photo preview"
          >
            <X className="size-5" />
          </button>
        </div>
      </div>

      {/* Main Container */}
      <div
        className="relative w-full h-[100dvh] sm:h-auto sm:max-h-[92dvh] lg:max-w-6xl overflow-y-auto lg:overflow-hidden rounded-none sm:rounded-lg bg-card/95 border-0 sm:border sm:border-border shadow-2xl flex flex-col lg:flex-row"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile & Tablet Sticky Header Bar */}
        <div className="sticky top-0 z-30 flex lg:hidden items-center justify-between gap-3 bg-black/95 backdrop-blur-md px-3.5 py-2.5 border-b border-white/10 text-white shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-mono tracking-wider shrink-0">
              {currentIndex >= 0 ? `${currentIndex + 1} / ${total}` : `PHOTO #${photo.index}`}
            </span>
            <span className="truncate text-xs font-medium text-white/80">
              {photo.title}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <FavoriteButton
              photo={photo}
              variant="circle"
              className="size-8 bg-white/15 text-white hover:bg-white/25 border-white/25 shadow-none"
              iconClassName="size-4 text-white"
            />
            <button
              type="button"
              onClick={onClose}
              className="flex size-8 items-center justify-center rounded-full bg-white/15 border border-white/25 text-white hover:bg-white/25 transition-colors cursor-pointer"
              aria-label="Close photo preview"
            >
              <X className="size-4" />
            </button>
          </div>
        </div>

        {/* Left / Center Image or Video Stage */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="relative w-full h-[46dvh] min-h-[250px] max-h-[430px] sm:h-[52dvh] sm:max-h-[500px] lg:h-auto lg:min-h-[550px] lg:max-h-none lg:flex-1 bg-black flex items-center justify-center overflow-hidden select-none p-2 sm:p-4 shrink-0"
        >
          {isVideo ? (
            <DriveVideoPlayer
              media={photo}
              className="max-h-full lg:max-h-[75vh] max-w-full rounded sm:rounded-md shadow-2xl"
            />
          ) : (
            <div className={cn("transition-transform duration-300 flex items-center justify-center w-full h-full", isZoomed ? "scale-150 cursor-grab" : "scale-100")}>
              <DriveImage
                src={photo.url}
                driveId={photo.id}
                fallbackUrls={[photo.thumbnailUrl, photo.driveViewUrl]}
                alt={photo.title}
                className="max-h-full lg:max-h-[75vh] max-w-full object-contain rounded sm:rounded-md shadow-2xl"
                wrapperClassName="flex items-center justify-center w-full h-full"
              />
            </div>
          )}

          {/* Zoom Toggle Button (Images only) */}
          {!isVideo && (
            <button
              type="button"
              onClick={() => setIsZoomed((z) => !z)}
              className="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 z-20 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 sm:px-3 sm:py-1.5 text-[11px] sm:text-xs text-white backdrop-blur-md hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer"
              aria-label={isZoomed ? "Zoom out photo" : "Zoom in photo"}
            >
              {isZoomed ? <ZoomOut className="size-3.5" /> : <ZoomIn className="size-3.5" />}
              <span>{isZoomed ? "Zoom Out" : "Zoom In"}</span>
            </button>
          )}

          {/* Navigation Arrows if in playlist */}
          {total > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-20 flex size-9 sm:size-11 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md hover:bg-accent hover:text-accent-foreground transition-all cursor-pointer"
                aria-label="Previous Photo"
              >
                <ChevronLeft className="size-5 sm:size-6" />
              </button>

              <button
                type="button"
                onClick={handleNext}
                className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-20 flex size-9 sm:size-11 items-center justify-center rounded-full bg-black/65 text-white backdrop-blur-md hover:bg-accent hover:text-accent-foreground transition-all cursor-pointer"
                aria-label="Next Photo"
              >
                <ChevronRight className="size-5 sm:size-6" />
              </button>
            </>
          )}
        </div>

        {/* Right Info Sidebar */}
        <div className="w-full lg:w-84 border-t lg:border-t-0 lg:border-l border-border p-4 sm:p-6 pb-8 lg:pb-6 flex flex-col justify-between gap-4 lg:overflow-y-auto lg:max-h-[85vh] bg-card">
          <div className="space-y-3 sm:space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs uppercase tracking-widest text-accent font-semibold font-mono truncate">
                  {photo.category}
                </span>
                <FavoriteButton
                  photo={photo}
                  variant="badge"
                  showLabel
                  iconClassName="size-3.5"
                  className="hidden lg:inline-flex"
                />
              </div>
              <h3 className="mt-1 font-display text-lg sm:text-xl font-light text-foreground leading-snug">
                {photo.title}
              </h3>
              <p className="mt-1 text-xs text-muted-foreground flex items-center gap-1.5">
                <MapPin className="size-3 text-accent shrink-0" />
                <span className="truncate">{photo.projectTitle} · {photo.location}</span>
              </p>
            </div>

            <div className="rounded border border-border/60 bg-muted/30 p-3">
              <p className="text-xs leading-relaxed text-muted-foreground font-light">
                {photo.caption}
              </p>
            </div>

            <div className="space-y-2 text-[11px] text-muted-foreground font-mono">
              <div className="flex items-center justify-between gap-4 border-b border-border/40 pb-1.5">
                <span className="shrink-0">Typology:</span>
                <span className="text-foreground text-right truncate">{photo.category}</span>
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-border/40 pb-1.5">
                <span className="shrink-0">Location:</span>
                <span className="text-foreground text-right truncate">{photo.location}</span>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {photo.tags
                .filter((t) => !t.toLowerCase().includes("drive"))
                .map((t) => (
                  <span
                    key={t}
                    className="rounded bg-muted px-2 py-0.5 text-[10px] text-muted-foreground font-medium"
                  >
                    #{t}
                  </span>
                ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-4 mt-2 lg:mt-4">
            <a
              href="/contact#consultation"
              className="w-full inline-flex items-center justify-center gap-2 rounded bg-foreground px-4 py-2.5 text-xs text-background uppercase tracking-widest font-medium hover:bg-accent hover:text-accent-foreground transition-colors"
            >
              <span>Enquire About This Space</span>
              <ArrowRight className="size-3.5" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
