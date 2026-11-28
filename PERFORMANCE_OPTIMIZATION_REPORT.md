# Performance Optimization Report — Right Angle Design Studio

**Date:** 2026-11-28  
**Project:** Right Angle Design Studio (`frontend` + `backend`)  
**Production URL:** https://right-angle-design-studio.vercel.app/  

---

## 1. Executive Summary

All performance optimizations were implemented without altering the visual design, UI/UX, routes, authentication/JWT logic, MongoDB schemas, or Google Drive integration. Both `frontend` (Vite 8 + TanStack Start + Nitro) and `backend` (TypeScript + Express) production builds succeed cleanly with zero errors.

---

## 2. Before / After Comparison

> Note: Production deployment is required to re-measure live Vercel Edge TTFB and API response times in production. Google PageSpeed Insights (HTTP 429 quota exceeded) and Chrome DevTools MCP (`DevToolsActivePort` ENOENT) were unavailable in this environment, so browser-only Lighthouse/Core Web Vitals metrics are marked accordingly and not fabricated.

| Metric | Before (Baseline) | After (Measured / Verified) | Improvement |
|---|---|---|---|
| Lighthouse Mobile | Unavailable (PSI 429 / No Chrome) | Unavailable (requires live browser/PSI) | — |
| Lighthouse Desktop | Unavailable (PSI 429 / No Chrome) | Unavailable (requires live browser/PSI) | — |
| Hero Image Delivery (`13MLCbdqy_mWAY2Rg1EYFWOh9iO38Wvwu`) | `drive.google.com/thumbnail?sz=w1000`: **147,050 B** JPEG, 1 redirect, 1.31s TTFB | `lh3.googleusercontent.com/d/...=w1200-rw` / `=w800-rw`: **95,166 B** (w1200 WebP) / **65,724 B** (w800 WebP), 0 redirects, 0.74s–0.87s TTFB | **-35% to -55% image size**, **0 redirects**, **-34% to -44% TTFB** |
| `google-drive-photos` JS Chunk | **308 KB** | **145 KB** | **-163 KB (-52.9%)** |
| Render-Blocking External Google Fonts | 3 font families loaded from `fonts.googleapis.com` (unused in CSS) | **0** external font stylesheets (only preloaded local `CityBlueprint.woff` 24 KB) | **-3 external requests** |
| Hero LCP Image Priority | `loading="lazy"`, `fetchPriority="auto"`, `opacity-0` until `onLoad`, 4 slides mounted | `loading="eager"`, `fetchPriority="high"`, `decoding="sync"`, immediate paint, active/next slides only | Earlier LCP paint & zero off-screen slide contention |
| Homepage Video Preload | `<video preload="auto">` | `<video preload="metadata">` | Eliminates upfront video byte contention with LCP |
| Public API Caching (`getHomeData`, `getSiteSettings`, `getHomepageMedia`, etc.) | `Cache-Control: no-cache, no-store, must-revalidate`; no in-memory cache on `getHomeData`; 24 background Drive preloads per request | `Cache-Control: public, s-maxage=60, stale-while-revalidate=300`; in-memory `publicResponseCache` on `getHomeData` & `getSiteSettings`; background Drive preloads removed from API path | Enables Vercel Edge CDN caching + 0ms warm in-memory hits |

---

## 3. Optimizations Performed & Files Modified

### Phase 3: Image & Google Drive Delivery Optimization
1. **`frontend/src/lib/drive-image-loader.ts`**
   - Added `buildDriveSrcSet(extractedId)` generating responsive WebP `srcSet` (`480w`, `800w`, `1200w`, `1600w`) via `https://lh3.googleusercontent.com/d/{id}=w{width}-rw`.
   - Reordered `buildDriveCandidateUrls` to prioritize zero-redirect `lh3.googleusercontent.com/d/{id}=w{targetWidth}-rw` (WebP) and `=w{targetWidth}` ahead of `drive.google.com/thumbnail` (which incurs a 302 redirect) and the backend proxy `/api/media/drive-image/{id}`.
2. **`frontend/src/components/site/DriveImage.tsx`**
   - Wired responsive `srcSet` and `sizes` when serving from `lh3.googleusercontent.com` WebP endpoints.
   - For `priority={true}` images: enabled `decoding="sync"`, `loading="eager"`, `fetchPriority="high"`, and removed `opacity-0` hiding so the LCP image paints immediately.
3. **`frontend/src/routes/__root.tsx`**
   - Added `<link rel="preconnect" href="https://lh3.googleusercontent.com" crossOrigin="anonymous" />` and `dns-prefetch`.

### Phase 4: Frontend Bundle, Fonts & Rendering Optimization
4. **`frontend/src/routes/__root.tsx`**
   - Removed unused render-blocking Google Fonts `<link>` (`Cormorant Garamond`, `Fraunces`, `Archivo`) and `fonts.googleapis.com` / `fonts.gstatic.com` preconnects (verified all CSS font tokens resolve to local `City Blueprint`).
5. **`frontend/src/lib/public.functions.ts`**
   - Removed unused imports of `GOOGLE_DRIVE_PHOTOS` and `getPaginatedGoogleDrivePhotos`, cutting the `google-drive-photos` chunk from **308 KB** to **145 KB**.
6. **`frontend/src/routes/index.tsx`**
   - Passed `priority={idx === 0}` and `sizes="100vw"` to the hero `<DriveImage>`.
   - Mounted only the initial/active/next hero slides instead of all slides simultaneously.
   - Lazy-loaded `PhotoLightboxModal` (`9.0 KB`) and `ArchitecturalFilmsSection` (`7.5 KB`) via `React.lazy` + `Suspense`.
   - Updated `homeQuery` from `staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: true` to `staleTime: 1000 * 60 * 5, refetchOnMount: false, refetchOnWindowFocus: false` (live CMS updates continue via `useCmsLiveSync` `BroadcastChannel`).
   - Removed duplicate `useCmsLiveSync()` call in `HomePage` (already active in `RootComponent`).
7. **`frontend/src/components/site/HomePhotoVault.tsx` & `frontend/src/routes/gallery.tsx`**
   - Updated TanStack Query `staleTime` (`5m` on homepage vault, `2m` on gallery) and set `refetchOnMount: false` to prevent redundant API refetches on navigation.
8. **`frontend/src/components/site/ArchitecturalFilmsSection.tsx`**
   - Changed `<video preload="auto">` to `preload="metadata"` so video bytes do not compete with the hero LCP image.

### Phase 5 & 6: Backend API, Caching & Vercel Configuration
9. **`backend/src/controllers/public.controller.ts`**
   - Enabled `getCached("home_data")` / `setCached("home_data", payload)` and `getCached("site_settings")` / `setCached("site_settings", payload)` using the existing `publicResponseCache` (automatically invalidated on CMS/media mutations via `invalidatePublicCache()`).
   - Removed `preloadDriveImages(preloadIds)` from `getHomeData` so serverless API responses do not spawn 24 background Google Drive fetches.
   - Replaced `Cache-Control: no-cache, no-store, must-revalidate` with `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` on public read-only endpoints (`getHomeData`, `getSiteSettings`, `listCaseStudies`, `getCaseStudy`, `listServices`, `listProcessSteps`, `listTestimonials`, `listMaterials`, `listJournalPosts`, `getJournalPost`, `listPublicMedia`).
10. **`backend/src/controllers/media.controller.ts`**
    - Removed `preloadDriveImages(driveIds)` from `getHomepageMedia` and updated `Cache-Control` to `public, s-maxage=60, stale-while-revalidate=300`.
11. **`frontend/vercel.json`**
    - Added `Cache-Control: public, max-age=31536000, immutable` headers for `/fonts/(.*)` and `/assets/(.*)`.

---

## 4. Verification & Build Results

- **Frontend Production Build (`npm --prefix frontend run build`):** Passed (2,095 modules transformed, Nitro server bundle generated in 223ms).
- **Backend Production Build (`npm --prefix backend run build` & `npm --prefix backend run check`):** Passed with 0 TypeScript errors.
- **Reports Generated:**
  - `PERFORMANCE_AUDIT.md`
  - `PERFORMANCE_BASELINE.md`
  - `PERFORMANCE_OPTIMIZATION_REPORT.md`

---

## 5. Remaining Bottlenecks & Recommended Future Improvements

1. **Google Drive Cold-Origin Latency:** Even with `lh3.googleusercontent.com` WebP (`~0.74s` TTFB), migrating hero and featured portfolio assets to a dedicated image CDN (e.g., Cloudflare Images, Vercel Blob, or Supabase Storage with CDN) would bring image TTFB under `100ms` globally.
2. **SSR Hydration Payload on `/`:** `index.tsx` pre-fetches `homeQuery` in the route `loader`, which serializes the full home payload into the SSR HTML (`171 KB`) and ties `/` TTFB to `/api/public/home` on cache miss. With `s-maxage=60` now enabled on `/api/public/home`, SSR cache-hit latency will drop significantly once deployed.
3. **Live Browser Verification:** After deploying to Vercel, run Lighthouse (Mobile & Desktop) and Chrome DevTools Network/Performance checks on `/`, `/gallery`, `/services`, `/contact`, and `/studio` to record live Core Web Vitals (`LCP`, `FCP`, `CLS`, `TBT`).
