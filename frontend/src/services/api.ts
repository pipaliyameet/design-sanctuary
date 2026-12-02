import { ApiResponse } from "../types/api";
import { API_BASE_URL } from "../config/api";

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, "");
  }

  private getToken(): string | null {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("studio_auth_token");
      if (stored && stored.trim()) return stored.trim();
      try {
        const match = document.cookie.match(/(?:^|;\s*)studio_auth_token=([^;]+)/);
        if (match && match[1]) {
          const cookieToken = decodeURIComponent(match[1]).trim();
          if (cookieToken) {
            localStorage.setItem("studio_auth_token", cookieToken);
            return cookieToken;
          }
        }
      } catch {}
    }
    return null;
  }

  public setToken(token: string) {
    if (typeof window !== "undefined" && token) {
      localStorage.setItem("studio_auth_token", token.trim());
      try {
        document.cookie = `studio_auth_token=${encodeURIComponent(token.trim())}; path=/; max-age=604800; SameSite=Lax`;
      } catch {}
    }
  }

  public clearToken() {
    if (typeof window !== "undefined") {
      localStorage.removeItem("studio_auth_token");
      localStorage.removeItem("studio_user");
      try {
        document.cookie = "studio_auth_token=; path=/; max-age=0; SameSite=Lax";
      } catch {}
    }
  }

  private async request<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
    const token = this.getToken();

    const headers = new Headers(options.headers || {});
    if (!headers.has("Content-Type") && !(options.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const config: RequestInit = {
      ...options,
      headers,
      credentials: "include", // Send HTTP-only cookies across requests
      cache: "no-store", // Ensure real-time parallel updates across panels without browser cache lag
    };

    let response: Response;
    try {
      response = await fetch(url, config);
    } catch (networkError: any) {
      console.error(`[API Network Error] ${options.method || "GET"} ${url}:`, networkError);
      throw new Error(`Network error connecting to backend API: ${networkError.message || "Server unreachable"}`);
    }

    let json: ApiResponse<T>;
    try {
      json = await response.json();
    } catch (parseError) {
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      return (null as unknown) as T;
    }

    if (!response.ok || json.success === false) {
      if (response.status === 401 && !endpoint.includes("/auth/login")) {
        this.clearToken();
        if (typeof window !== "undefined") {
          try {
            localStorage.removeItem("studio_user");
          } catch {}
        }
      }
      const errorMsg = json.message || `Request failed with status ${response.status}`;
      const err = new Error(errorMsg) as Error & {
        code?: string;
        details?: any;
        status: number;
        retryAfterSeconds?: number;
        lockedUntil?: string;
      };
      err.code = json.code;
      err.details = json.details;
      err.status = response.status;
      const retryHeader = response.headers.get("Retry-After");
      err.retryAfterSeconds =
        typeof (json as any).retryAfterSeconds === "number"
          ? (json as any).retryAfterSeconds
          : retryHeader
            ? parseInt(retryHeader, 10) || undefined
            : undefined;
      if (typeof (json as any).lockedUntil === "string") {
        err.lockedUntil = (json as any).lockedUntil;
      }
      throw err;
    }

    return json.data;
  }

  public get<T = any>(endpoint: string, params?: Record<string, any>): Promise<T> {
    let query = "";
    if (params) {
      const searchParams = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null) {
          searchParams.append(key, String(value));
        }
      }
      const qs = searchParams.toString();
      if (qs) query = `?${qs}`;
    }
    return this.request<T>(`${endpoint}${query}`, { method: "GET" });
  }

  public post<T = any>(endpoint: string, body?: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: "POST",
      body: body instanceof FormData ? body : JSON.stringify(body || {}),
    });
  }

  public patch<T = any>(endpoint: string, body?: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: "PATCH",
      body: body instanceof FormData ? body : JSON.stringify(body || {}),
    });
  }

  public put<T = any>(endpoint: string, body?: any): Promise<T> {
    return this.request<T>(endpoint, {
      method: "PUT",
      body: body instanceof FormData ? body : JSON.stringify(body || {}),
    });
  }

  public delete<T = any>(endpoint: string): Promise<T> {
    return this.request<T>(endpoint, { method: "DELETE" });
  }

  public upload<T = any>(endpoint: string, formData: FormData): Promise<T> {
    return this.request<T>(endpoint, {
      method: "POST",
      body: formData,
    });
  }

  public uploadWithProgress<T = any>(
    endpoint: string,
    formData: FormData,
    options?: {
      onProgress?: (loaded: number, total: number) => void;
      signal?: AbortSignal;
    },
  ): Promise<T> {
    const url = `${this.baseUrl}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;
    const token = this.getToken();

    return new Promise<T>((resolve, reject) => {
      if (options?.signal?.aborted) {
        reject(new DOMException("Upload cancelled", "AbortError"));
        return;
      }

      const xhr = new XMLHttpRequest();
      xhr.open("POST", url, true);
      xhr.withCredentials = true;

      if (token) {
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      }

      if (options?.onProgress) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable) {
            options.onProgress!(event.loaded, event.total);
          }
        };
      }

      const onAbort = () => {
        xhr.abort();
      };
      options?.signal?.addEventListener("abort", onAbort, { once: true });

      const cleanup = () => {
        options?.signal?.removeEventListener("abort", onAbort);
      };

      xhr.onabort = () => {
        cleanup();
        reject(new DOMException("Upload cancelled", "AbortError"));
      };

      xhr.onerror = () => {
        cleanup();
        reject(new Error("Network error connecting to backend API during upload."));
      };

      xhr.onload = () => {
        cleanup();
        let json: ApiResponse<T> | null = null;
        try {
          json = JSON.parse(xhr.responseText);
        } catch {
          // non-JSON response
        }

        if (xhr.status >= 200 && xhr.status < 300 && json?.success !== false) {
          resolve((json?.data ?? null) as T);
          return;
        }

        if (xhr.status === 401) {
          this.clearToken();
        }
        const errorMsg =
          json?.message || `Upload failed with status ${xhr.status} (${xhr.statusText || "Error"})`;
        const err = new Error(errorMsg) as Error & { code?: string; details?: any; status: number };
        err.code = json?.code;
        err.details = json?.details;
        err.status = xhr.status;
        reject(err);
      };

      xhr.send(formData);
    });
  }
}

export const api = new ApiClient(API_BASE_URL);
