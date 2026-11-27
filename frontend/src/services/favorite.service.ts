import { api } from "./api";
import { FavoriteItem } from "../types/api";

const LOCAL_FAVORITES_KEY = "studio_client_favorites";

export const favoriteService = {
  getLocalFavorites(): FavoriteItem[] {
    if (typeof window === "undefined") return [];
    try {
      const raw = localStorage.getItem(LOCAL_FAVORITES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  },

  setLocalFavorites(items: FavoriteItem[]) {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(LOCAL_FAVORITES_KEY, JSON.stringify(items));
    } catch {}
  },

  async getFavorites(): Promise<FavoriteItem[]> {
    try {
      const data = await api.get<FavoriteItem[]>("/favorites");
      if (Array.isArray(data)) {
        this.setLocalFavorites(data);
        return data;
      }
      return this.getLocalFavorites();
    } catch {
      return this.getLocalFavorites();
    }
  },

  async getFavoriteIds(): Promise<string[]> {
    try {
      const ids = await api.get<string[]>("/favorites/ids");
      if (Array.isArray(ids)) {
        return ids;
      }
      return this.getLocalFavorites().map((f) => f.photoId);
    } catch {
      return this.getLocalFavorites().map((f) => f.photoId);
    }
  },

  async toggleFavorite(photoId: string, photo?: any): Promise<{ favorited: boolean; photoId: string; favoritesCount: number }> {
    try {
      const res = await api.post<{ favorited: boolean; photoId: string; favoritesCount: number; favorite?: FavoriteItem }>(
        "/favorites/toggle",
        { photoId, photo }
      );

      // Sync local storage cache
      const current = this.getLocalFavorites();
      if (res.favorited && res.favorite) {
        if (!current.some((f) => f.photoId === photoId)) {
          this.setLocalFavorites([res.favorite, ...current]);
        }
      } else if (!res.favorited) {
        this.setLocalFavorites(current.filter((f) => f.photoId !== photoId));
      }

      return res;
    } catch (err) {
      // Local optimistic fallback
      const current = this.getLocalFavorites();
      const existing = current.find((f) => f.photoId === photoId);
      if (existing) {
        const updated = current.filter((f) => f.photoId !== photoId);
        this.setLocalFavorites(updated);
        return { favorited: false, photoId, favoritesCount: updated.length };
      } else {
        const newFav: FavoriteItem = {
          userId: "local",
          userEmail: "local",
          photoId,
          photo: photo || { id: photoId, title: "Architectural Inspiration", url: "" },
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        const updated = [newFav, ...current];
        this.setLocalFavorites(updated);
        return { favorited: true, photoId, favoritesCount: updated.length };
      }
    }
  },

  async removeFavorite(photoId: string): Promise<{ favorited: boolean; photoId: string; favoritesCount: number }> {
    try {
      const res = await api.delete<{ favorited: boolean; photoId: string; favoritesCount: number }>(`/favorites/${photoId}`);
      const current = this.getLocalFavorites();
      this.setLocalFavorites(current.filter((f) => f.photoId !== photoId));
      return res;
    } catch {
      const current = this.getLocalFavorites();
      const updated = current.filter((f) => f.photoId !== photoId);
      this.setLocalFavorites(updated);
      return { favorited: false, photoId, favoritesCount: updated.length };
    }
  },
};
