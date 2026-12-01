import React, { useState } from "react";
import { Heart } from "lucide-react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useFavorites } from "@/hooks/useFavorites";
import { useSession } from "@/hooks/useSession";
import { cn } from "@/lib/utils";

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

  const [animating, setAnimating] = useState(false);

  const favorited = isFavorite(photo.id);
  const isAuthenticated = Boolean(session?.email);

  const handleClick = (e: React.MouseEvent) => {
    if (stopPropagation) {
      e.stopPropagation();
      e.preventDefault();
    }

    if (!isAuthenticated) {
      navigate({
        to: "/auth",
        search: {
          redirect: currentPath,
        } as any,
      });
      return;
    }

    setAnimating(true);
    setTimeout(() => setAnimating(false), 400);

    toggleFavorite(photo);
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
  );
}
