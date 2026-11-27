import React, { useState } from "react";
import { Heart, Lock, ArrowRight, X } from "lucide-react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useFavorites } from "@/hooks/useFavorites";
import { useSession } from "@/hooks/useSession";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/brand/BrandLogo";

export interface FavoriteButtonProps {
  photo: {
    id: string | number;
    title?: string;
    caption?: string;
    category?: string;
    projectTitle?: string;
    projectCode?: string;
    location?: string;
    url?: string;
    thumbnailUrl?: string;
    driveViewUrl?: string;
    tags?: string[];
    [key: string]: any;
  };
  className?: string;
  iconClassName?: string;
  variant?: "badge" | "circle" | "ghost" | "inline";
  showLabel?: boolean;
  stopPropagation?: boolean;
}

export function FavoriteButton({
  photo,
  className,
  iconClassName,
  variant = "circle",
  showLabel = false,
  stopPropagation = true,
}: FavoriteButtonProps) {
  const { isFavorite, toggleFavorite, isToggling } = useFavorites();
  const { data: session } = useSession();
  const navigate = useNavigate();
  const routerState = useRouterState();
  const currentPath = routerState?.location?.pathname ?? "/gallery";

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [animating, setAnimating] = useState(false);

  const favorited = isFavorite(photo.id);
  const isAuthenticated = Boolean(session?.email);

  const handleClick = (e: React.MouseEvent) => {
    if (stopPropagation) {
      e.stopPropagation();
      e.preventDefault();
    }

    if (!isAuthenticated) {
      // Require login first as requested
      setAuthModalOpen(true);
      return;
    }

    setAnimating(true);
    setTimeout(() => setAnimating(false), 400);

    toggleFavorite(photo);
  };

  const handleSignInRedirect = () => {
    setAuthModalOpen(false);
    navigate({
      to: "/auth",
      search: {
        redirect: currentPath,
      } as any,
    });
  };

  const buttonContent = (
    <>
      <Heart
        className={cn(
          "transition-all duration-200 stroke-[2]",
          variant === "badge"
            ? "text-white hover:text-red-400"
            : "text-stone-700 dark:text-stone-300 hover:text-red-500",
          iconClassName || "size-4",
          favorited && "fill-red-500 text-red-500 scale-105 hover:text-red-500",
          animating && "scale-125"
        )}
      />
      {showLabel && (
        <span className="text-xs font-medium">
          {favorited ? "Saved to Favorites" : "Save Inspiration"}
        </span>
      )}
    </>
  );

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={isToggling}
        title={favorited ? "Remove from Favorites" : "Save to Favorites"}
        aria-label={favorited ? "Remove photo from favorites" : "Save photo to favorites"}
        className={cn(
          "transition-all cursor-pointer select-none",
          variant === "circle" &&
            "size-8 sm:size-9 rounded-full flex items-center justify-center bg-white/90 dark:bg-stone-900/90 hover:bg-white dark:hover:bg-stone-900 shadow-md backdrop-blur-md border border-stone-200/80 dark:border-stone-700/80 hover:scale-105 active:scale-95",
          variant === "badge" &&
            "px-2.5 py-1 rounded-full flex items-center gap-1.5 bg-black/60 hover:bg-black/80 backdrop-blur-md border border-white/20 text-white text-[11px]",
          variant === "ghost" &&
            "p-1.5 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300",
          variant === "inline" &&
            "inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-border bg-card hover:bg-muted text-xs font-medium",
          className
        )}
      >
        {buttonContent}
      </button>

      {/* Auth Gate Dialog (Livspace & Architectural Studio Luxury Modal) */}
      {authModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-in fade-in duration-200"
          onClick={(e) => {
            e.stopPropagation();
            setAuthModalOpen(false);
          }}
        >
          <div
            className="relative w-full max-w-md rounded-xl bg-card border border-border p-6 sm:p-8 shadow-2xl space-y-6 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Close Button */}
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              className="absolute top-4 right-4 p-1 rounded-full text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <X className="size-4" />
            </button>

            {/* Modal Header */}
            <div className="text-center space-y-2 pt-2">
              <div className="mx-auto size-12 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center mb-3">
                <Heart className="size-6 fill-red-500 text-red-500 animate-pulse" />
              </div>
              <h3 className="font-display text-xl font-normal text-foreground">
                Sign In to Save Favorites
              </h3>
              <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                Log in to your client account with Google or Email to save your favorite architectural photographs and revisit them in your personal studio profile anytime.
              </p>
            </div>

            {/* Photo Preview Mini-card */}
            {photo && (
              <div className="flex items-center gap-3 p-2.5 rounded-lg border border-border/80 bg-muted/30">
                {photo.url ? (
                  <img
                    src={photo.thumbnailUrl || photo.url}
                    alt={photo.title || "Inspiration"}
                    className="size-12 rounded object-cover shrink-0 border border-border/60"
                  />
                ) : (
                  <div className="size-12 rounded bg-muted flex items-center justify-center text-muted-foreground">
                    <Heart className="size-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground truncate">
                    {photo.title || "Architectural Inspiration"}
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {photo.category || "Interior Architecture"}
                  </p>
                </div>
              </div>
            )}

            {/* Actions */}
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={handleSignInRedirect}
                className="w-full h-11 flex items-center justify-center gap-2 rounded-md bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-sans text-xs sm:text-sm font-semibold hover:bg-accent hover:text-accent-foreground dark:hover:bg-accent transition-all cursor-pointer shadow-sm"
              >
                <span>Continue to Client Login</span>
                <ArrowRight className="size-4" />
              </button>

              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="w-full py-2 text-xs text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              >
                Maybe later
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
