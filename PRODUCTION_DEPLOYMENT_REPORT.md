# Production Deployment & Performance Comparison Report — Right Angle Design Studio

**Date:** 2026-11-28  
**GitHub Repository:** https://github.com/pipaliyameet/design-sanctuary  
**Branch:** `main`  
**Deployed Commit:** `705725f`  

---

## 1. Backend Deployment Status
- **Project:** `right-angle-backend` (`bharatbhaipipaliya025-8772s-projects/right-angle-backend`)
- **Status:** **Ready (Production)**
- **Deployment URL:** https://right-angle-backend-krijvlufx.vercel.app
- **Production Alias:** https://right-angle-backend.vercel.app
- **Build Duration:** ~1 minute (`tsc` + Vercel Serverless Ready)
- **GitHub Auto-Deploy Finding:** Earlier GitHub-triggered builds failed (`Error` in 6s) because the Vercel Dashboard Root Directory for both projects defaulted to repo root (`.`) instead of `backend` / `frontend`. Deploying via `vercel --prod --yes --cwd backend` built and aliased cleanly.

---

## 2. Frontend Deployment Status
- **Project:** `right-angle-design-studio` (`bharatbhaipipaliya025-8772s-projects/right-angle-design-studio`)
- **Status:** **Ready (Production)**
- **Deployment URL:** https://right-angle-design-studio-d8h12d9ch.vercel.app
- **Production Alias:** https://right-angle-design-studio.vercel.app
- **Build Duration:** ~1 minute (Vite 8 + TanStack Start + Nitro)

---

## 3. Production Deployment URLs
- **Frontend:** https://right-angle-design-studio.vercel.app/
- **Backend API:** https://right-angle-backend.vercel.app/api

---

## 4. Deployed Git Commit
- **Commit:** `705725f` (`perf: optimize image delivery, bundle size, API caching, and gallery loading UX`)
- **Verified Live:**
  - `GET https://right-angle-design-studio.vercel.app/` HTML contains only `lh3.googleusercontent.com` preconnect (`fonts.googleapis.com` removed).
  - `GET https://right-angle-design-studio.vercel.app/fonts/CityBlueprint.woff?v=2` returns `cache-control: public, max-age=31536000, immutable`.
  - `GET https://right-angle-backend.vercel.app/api/public/home` returns `cache-control: public` with warm in-memory caching.

---

## 5. Build Results
- **Frontend (`npm --prefix frontend run build`):** Passed (2,095 modules transformed, Nitro server built cleanly).
- **Backend (`npm --prefix backend run build` & `check`):** Passed (0 TypeScript errors).

---

## 6. Environment Configuration Verification
- **Backend (`right-angle-backend`):** All 18 production environment variables are preserved (`PORT`, `NODE_ENV`, `FRONTEND_URL`, `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `MONGODB_URI`, `MONGODB_DB_NAME`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `GOOGLE_DRIVE_ROOT_FOLDER_ID`, `GOOGLE_PROJECT_ID`, `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `GOOGLE_REFRESH_TOKEN`). No secrets were modified or exposed.
- **Frontend (`right-angle-design-studio`):** No Vercel environment variables configured; API rewrites (`/api/:path*` → `https://right-angle-backend.vercel.app/api/:path*`) and headers are handled by `frontend/vercel.json`.

---

## 7. MongoDB Atlas Connectivity
- **Status:** **Connected & Serving Persistent Production Data**
- Verified via live `/api/public/home` (77.5 KB live CMS data), `/api/public/gallery` (live media documents), `/api/media/homepage`, and `/api/media/categories` returning `HTTP 200` with persistent MongoDB records (not in-memory fallback).

---

## 8. Google Drive Connectivity & `invalid_grant` Investigation
- **Public Image Delivery:** Working via `lh3.googleusercontent.com/d/{id}=w{width}-rw` (WebP, 0 redirects, 65.7 KB–95.2 KB).
- **Production Backend OAuth Status (`GET /api/media/drive-status`):**
  - Returns `HTTP 200` with `isConfigured: true`, `rootFolderId: 1mJeS8ys-QKNeKHkIjkkXV13d8WfwmDmz`, `canEdit: false`, `error: "Google Drive folder access note: invalid_grant"`.
  - **Cause:** The `GOOGLE_REFRESH_TOKEN` stored in Vercel Production (`52d ago`) is expired or revoked, whereas the local `backend/.env` refresh token and folder ID (`10b_WhE6Orz_Auv48AZTwENo1PHfu3M54`) are valid (`canEdit: true`).
  - **Action Needed (Requires Owner Authorization):** No production OAuth credentials were overwritten. To restore admin Drive upload/delete in production, re-authorize Google OAuth (via `npm --prefix backend run setup-drive-oauth`) or update `GOOGLE_REFRESH_TOKEN` and `GOOGLE_DRIVE_ROOT_FOLDER_ID` in the Vercel Dashboard for `right-angle-backend`.

---

## 9. Supabase Status
- **Status:** Unused legacy scaffolding (`izqvdjevpavzexgtbvis` returns `NXDOMAIN`). Not required by any active frontend or backend feature; MongoDB Atlas is the sole primary database.

---

## 10. Functional Testing Results (Production `curl` Verification)
| Check | Endpoint / Route | HTTP Status |
|---|---|---:|
| Homepage | `GET https://right-angle-design-studio.vercel.app/` | 200 |
| Gallery | `GET https://right-angle-design-studio.vercel.app/gallery` | 200 |
| Services | `GET https://right-angle-design-studio.vercel.app/services` | 200 |
| Contact | `GET https://right-angle-design-studio.vercel.app/contact` | 200 |
| Admin / Auth | `GET https://right-angle-design-studio.vercel.app/auth` | 200 |
| Backend Health | `GET https://right-angle-backend.vercel.app/api/health` | 200 |
| Auth Session Check | `GET https://right-angle-backend.vercel.app/api/auth/me` | 200 |
| Public Home API | `GET https://right-angle-backend.vercel.app/api/public/home` | 200 |
| Public Gallery API | `GET https://right-angle-backend.vercel.app/api/public/gallery?page=1&limit=24` | 200 |
| Media Homepage API | `GET https://right-angle-backend.vercel.app/api/media/homepage` | 200 |
| Public Services API | `GET https://right-angle-backend.vercel.app/api/public/services` | 200 |
| Media Categories API | `GET https://right-angle-backend.vercel.app/api/media/categories` | 200 |

---

## 11. Performance Before / After Comparison

| Metric | Before (`PERFORMANCE_BASELINE.md`) | After (Deployed `705725f`) | Improvement |
|---|---|---|---|
| Lighthouse Mobile / Desktop | Unavailable (PSI 429 / No Chrome MCP) | Unavailable (PSI 429 / No Chrome MCP) | — |
| FCP / LCP / CLS / INP | Unavailable | Unavailable | — |
| Homepage `/` TTFB | 1.157s warm (9.430s cold) | **0.753s** | **-34.9% (warm)** |
| Homepage `/` HTML Size | 171,729 B | **164,901 B** | **-6,828 B** |
| `GET /api/public/home` (warm) | 2.677s TTFB / 3.364s total | **0.124s TTFB / 0.171s total** | **-95.4% TTFB** |
| `GET /api/public/gallery` (warm) | 2.104s TTFB / 2.109s total | **0.158s TTFB / 0.160s total** | **-92.5% TTFB** |
| `GET /api/media/homepage` (warm) | 0.772s TTFB / 0.786s total | **0.148s TTFB / 0.152s total** | **-80.8% TTFB** |
| `GET /api/public/services` (warm) | 0.638s TTFB / 0.639s total | **0.165s TTFB / 0.166s total** | **-74.1% TTFB** |
| Hero Image Delivery | 147,050 B JPEG (1 redirect, 1.31s TTFB) | **65,724 B–95,166 B WebP** (0 redirects, 0.74s–0.87s TTFB) | **-35% to -55% size, 0 redirects** |
| `google-drive-photos` JS Chunk | 308 KB | **145 KB** | **-52.9%** |
| Font Caching (`/fonts/CityBlueprint.woff`) | `max-age=0, must-revalidate` | **`max-age=31536000, immutable`** | **1-year immutable cache** |

---

## 12. Remaining Issues
1. **Vercel GitHub Root Directory Setting:** Both Vercel projects have Root Directory set to `.` in the Vercel Dashboard, causing GitHub-triggered auto-deploys to fail. Setting Root Directory to `backend` (for `right-angle-backend`) and `frontend` (for `right-angle-design-studio`) in Vercel Project Settings → Build & Deployment will fix automatic GitHub deployments.
2. **Production Google Drive OAuth (`invalid_grant`):** `GOOGLE_REFRESH_TOKEN` in `right-angle-backend` production environment variables needs to be refreshed/updated via Google OAuth authorization for admin Drive upload/delete in production.
3. **Browser-Based Core Web Vitals:** Run Lighthouse in Chrome on https://right-angle-design-studio.vercel.app/ to capture live Mobile/Desktop Lighthouse scores, LCP, FCP, CLS, and console checks.
