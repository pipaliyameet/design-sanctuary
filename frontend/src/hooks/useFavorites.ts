import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useCallback } from "react";
import { favoriteService } from "@/services/favorite.service";
import { useSession } from "./useSession";
import { FavoriteItem } from "@/types/api";

export function useFavorites() {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const isAuthenticated = Boolean(session?.email);

  const { data: favorites = [], isLoading } = useQuery<FavoriteItem[]>({
    queryKey: ["favorites", session?.email || "anonymous"],
    queryFn: () => (isAuthenticated ? favoriteService.getFavorites() : Promise.resolve(favoriteService.getLocalFavorites())),
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
  });

  const favoriteIds = useMemo(() => {
    return new Set(favorites.map((f) => f.photoId));
  }, [favorites]);

  const isFavorite = useCallback(
    (photoId: string | number) => {
      if (!photoId) return false;
      return favoriteIds.has(String(photoId));
    },
    [favoriteIds]
  );

  const toggleMutation = useMutation({
    mutationFn: async ({ photoId, photo }: { photoId: string; photo?: any }) => {
      return favoriteService.toggleFavorite(photoId, photo);
    },
    onMutate: async ({ photoId, photo }) => {
      await queryClient.cancelQueries({ queryKey: ["favorites", session?.email || "anonymous"] });
      const previous = queryClient.getQueryData<FavoriteItem[]>(["favorites", session?.email || "anonymous"]) || [];

      const exists = previous.some((f) => f.photoId === photoId);
      let optimistic: FavoriteItem[];

      if (exists) {
        optimistic = previous.filter((f) => f.photoId !== photoId);
      } else {
        const item: FavoriteItem = {
          userId: session?.userId || "me",
          userEmail: session?.email || "",
          photoId,
          photo: photo || { id: photoId, title: "Architectural Inspiration", url: "" },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        optimistic = [item, ...previous];
      }

      queryClient.setQueryData(["favorites", session?.email || "anonymous"], optimistic);
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["favorites", session?.email || "anonymous"], context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["favorites"] });
    },
  });

  const removeMutation = useMutation({
    mutationFn: async (photoId: string) => {
      return favoriteService.removeFavorite(photoId);
    },
    onMutate: async (photoId) => {
      await queryClient.cancelQueries({ queryKey: ["favorites", session?.email || "anonymous"] });
      const previous = queryClient.getQueryData<FavoriteItem[]>(["favorites", session?.email || "anonymous"]) || [];
      const optimistic = previous.filter((f) => f.photoId !== photoId);
      queryClient.setQueryData(["favorites", session?.email || "anonymous"], optimistic);
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["favorites", session?.email || "anonymous"], context.previous);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["favorites"] });
    },
  });

  return {
    favorites,
    favoriteIds,
    count: favorites.length,
    isLoading,
    isAuthenticated,
    isFavorite,
    toggleFavorite: (photo: { id: string | number; [key: string]: any }) => {
      const id = String(photo.id);
      return toggleMutation.mutateAsync({ photoId: id, photo });
    },
    removeFavorite: (photoId: string | number) => {
      return removeMutation.mutateAsync(String(photoId));
    },
    isToggling: toggleMutation.isPending,
  };
}
