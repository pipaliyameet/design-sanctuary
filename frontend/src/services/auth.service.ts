import { api } from "./api";
import { SessionUser } from "../types/api";

export const authService = {
  async login(credentials: { email: string; password: string }): Promise<{ user: SessionUser; token: string }> {
    const data = await api.post<{ user: SessionUser; token: string }>("/auth/login", credentials);
    if (data?.token) {
      api.setToken(data.token);
    }
    if (data?.user && typeof window !== "undefined") {
      try {
        sessionStorage.removeItem("rads_session_expired");
        localStorage.removeItem("studio_auth_token");
        localStorage.setItem("studio_user", JSON.stringify(data.user));
      } catch {}
    }
    return data;
  },

  async loginWithGoogle(payload: {
    credential?: string;
    token?: string;
    email?: string;
    name?: string;
    picture?: string;
  }): Promise<{ user: SessionUser; token: string }> {
    const data = await api.post<{ user: SessionUser; token: string }>("/auth/google", payload);
    if (data?.token) {
      api.setToken(data.token);
    }
    if (data?.user && typeof window !== "undefined") {
      try {
        sessionStorage.removeItem("rads_session_expired");
        localStorage.removeItem("studio_auth_token");
        localStorage.setItem("studio_user", JSON.stringify(data.user));
      } catch {}
    }
    return data;
  },

  async signup(payload: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
    title?: string;
    role?: string;
  }): Promise<{ user: SessionUser; token: string }> {
    const data = await api.post<{ user: SessionUser; token: string }>("/auth/signup", payload);
    if (data?.token) {
      api.setToken(data.token);
    }
    if (data?.user && typeof window !== "undefined") {
      try {
        sessionStorage.removeItem("rads_session_expired");
        localStorage.removeItem("studio_auth_token");
        localStorage.setItem("studio_user", JSON.stringify(data.user));
      } catch {}
    }
    return data;
  },

  async logout(): Promise<{ ok: boolean }> {
    try {
      return await api.post<{ ok: boolean }>("/auth/logout");
    } catch {
      return { ok: true };
    } finally {
      api.clearToken();
      if (typeof window !== "undefined") {
        try {
          sessionStorage.removeItem("rads_session_expired");
          localStorage.removeItem("studio_user");
        } catch {}
      }
    }
  },

  async getMe(): Promise<SessionUser | null> {
    try {
      const user = await api.get<SessionUser | null>("/auth/me");
      if (user && typeof window !== "undefined") {
        try {
          localStorage.setItem("studio_user", JSON.stringify(user));
        } catch {}
      } else if (!user && typeof window !== "undefined") {
        api.clearToken();
        try {
          localStorage.removeItem("studio_user");
        } catch {}
      }
      return user;
    } catch (err: any) {
      api.clearToken();
      if (typeof window !== "undefined") {
        try {
          if (err?.code === "SESSION_EXPIRED") {
            sessionStorage.setItem("rads_session_expired", "1");
          }
          localStorage.removeItem("studio_user");
        } catch {}
      }
      return null;
    }
  },

  async updateProfile(updates: { fullName?: string; title?: string; phone?: string }): Promise<{ user: SessionUser; token: string }> {
    const data = await api.patch<{ user: SessionUser; token: string }>("/auth/profile", updates);
    if (data?.token) {
      api.setToken(data.token);
    }
    return data;
  },
};

