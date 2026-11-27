import { api } from "./api";
import { ClientItem } from "../types/api";

export interface ClientLoginItem {
  id: string;
  _id: string;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  phone?: string | null;
  title?: string;
  role: string;
  isStaff: boolean;
  loginMethod: "google" | "email" | string;
  lastLoginAt: string | Date;
  createdAt: string | Date;
  loginCount: number;
  favoritesCount: number;
  favorites: Array<{
    id: string;
    photoId: string;
    title: string;
    category: string;
    url: string;
    thumbnailUrl: string;
    createdAt?: string | Date;
  }>;
}

export const clientsService = {
  async listLogins(): Promise<ClientLoginItem[]> {
    return api.get<ClientLoginItem[]>("/clients/logins");
  },

  async list(params?: { search?: string; status?: string }): Promise<ClientItem[]> {
    return api.get<ClientItem[]>("/clients", params);
  },

  async getById(id: string): Promise<ClientItem & { projects: any[] }> {
    return api.get(`/clients/${id}`);
  },

  async create(data: Partial<ClientItem>): Promise<ClientItem> {
    return api.post<ClientItem>("/clients", data);
  },

  async update(id: string, data: Partial<ClientItem>): Promise<ClientItem> {
    return api.patch<ClientItem>(`/clients/${id}`, data);
  },

  async delete(id: string): Promise<{ deleted: boolean }> {
    return api.delete(`/clients/${id}`);
  },
};
