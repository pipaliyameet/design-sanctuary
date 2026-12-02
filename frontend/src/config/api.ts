/**
 * Production-Safe Central API Configuration
 * Supports Vercel deployments, custom domains, and local development with strict DEV guards.
 */
export function getApiBaseUrl(): string {
  // 1. Client-side browser runtime detection (use same-origin /api rewrite in production so HttpOnly cookies are 1st-party)
  if (typeof window !== "undefined") {
    const host = window.location.hostname;
    if (host === "localhost" || host === "127.0.0.1") {
      if (typeof import.meta !== "undefined" && import.meta.env?.VITE_API_URL) {
        return String(import.meta.env.VITE_API_URL).replace(/\/$/, "");
      }
      return "http://localhost:5002/api";
    }
    return "/api";
  }

  // 2. Explicit Vite environment variable
  if (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_URL) {
    return String(import.meta.env.VITE_API_URL).replace(/\/$/, "");
  }

  // 3. Local development fallback
  if (typeof import.meta !== "undefined" && import.meta.env?.DEV) {
    return "http://localhost:5002/api";
  }

  // 4. Server-side rendering (SSR) in Node/Nitro
  if (typeof process !== "undefined" && process.env) {
    const ssrUrl = process.env.VITE_API_URL || process.env.API_URL || process.env.NEXT_PUBLIC_API_URL || process.env.BACKEND_URL;
    if (ssrUrl) {
      return ssrUrl.replace(/\/$/, "");
    }
  }

  return "https://right-angle-backend.vercel.app/api";
}

export const API_BASE_URL = getApiBaseUrl();

