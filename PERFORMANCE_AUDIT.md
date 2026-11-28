# Performance Audit Report — Right Angle Design Studio

**Date:** 2026-11-28  
**Target Production URL:** https://right-angle-design-studio.vercel.app/  
**Backend API URL:** https://right-angle-backend.vercel.app/api  

---

## 1. Actual Repository Architecture

- **Frontend:** React 19 + TanStack Start (`@tanstack/react-start`) + TanStack Router (`@tanstack/react-router`) + TanStack Query (`@tanstack/react-query`) + Tailwind CSS v4 + Vite 8 (`@lovable.dev/vite-tanstack-config`, Nitro server build). Deployed on Vercel.
- **Backend:** Express 4 (`backend/src/app.ts`) on Vercel Serverless (`backend/api/index.ts`), connecting to MongoDB (`mongodb` driver v7) with an in-memory fallback store (`backend/src/config/database.ts`), plus Google Drive API (`googleapis`) for media upload/streaming/caching.
- **Public Routes:**
  - `/` (`frontend/src/routes/index.tsx`) — Studio homepage (hero slider, offerings carousel, design ideas bento grid, delivered homes, spatial walkthrough video, photo vault, guarantees, 4-step process, articles, consultation banner).
  - `/gallery` (`frontend/src/routes/gallery.tsx`) — Architectural photo & video vault with category/tag/search filters and pagination.
  - `/services` (`frontend/src/routes/services.tsx`) — Services showcase + 3D business card.
  - `/contact` (`frontend/src/routes/contact.tsx`) — Studio locations, FAQs, and consultation form.
  - `/favorites`, `/auth`, `/login`, `/profile` — User auth & favorites.
- **Protected Routes:** `/_authenticated/portal/*` and `/_authenticated/studio/*` (admin dashboard, CMS, media, leads, projects, finance, etc.).

---

## 2. Identified Performance Issues

### Issue 1: Hero / LCP Image Marked as Lazy-Loaded with `opacity-0` & Suboptimal Candidate Order
- **File / Component:** `frontend/src/routes/index.tsx` (lines 289–322), `frontend/src/components/site/DriveImage.tsx` (lines 274–285), `frontend/src/lib/drive-image-loader.ts` (lines 141–160)
- **Technical Cause:**
  1. The homepage hero `<DriveImage>` does not pass `priority={true}`, so `DriveImage` renders `<img loading="lazy" fetchPriority="auto">`.
  2. `DriveImage` hides the `<img>` with `opacity-0` until `onLoad` fires, showing a pulsing "Loading Sanctuary…" overlay over the hero image.
  3. All `heroSlides` are rendered in the DOM simultaneously, queuing multiple off-screen hero images at once.
  4. `buildDriveCandidateUrls` prioritizes `https://drive.google.com/thumbnail?id=...&sz=w1000` (which incurs a 302 redirect and ~1.53s total load time) ahead of `https://lh3.googleusercontent.com/d/...` (0 redirects, ~0.98s total load time).
- **Performance Impact:** Delays Largest Contentful Paint (LCP) significantly on both mobile and desktop; wastes bandwidth downloading non-active hero slides.
- **Proposed Optimization:**
  - Pass `priority={currentSlide === idx}` (or `priority={idx === 0}`) on the active/first hero slide so it uses `loading="eager"` and `fetchPriority="high"`.
  - Render `priority` images without `opacity-0` hiding so the browser paints pixels as soon as they decode.
  - Only mount/load the active hero slide (and optionally preload the next slide after idle/interaction) instead of all slides upfront.
  - Reorder `buildDriveCandidateUrls` to use `https://lh3.googleusercontent.com/d/${id}` with responsive width parameters (`=w800`, `=w1200`, etc.) first (0 redirects, supports WebP negotiation via Google CDN), falling back to `drive.google.com/thumbnail` and backend proxy.
  - Add `srcSet` / `sizes` support in `DriveImage` for Google Drive `lh3.googleusercontent.com` URLs so mobile devices don't download full-resolution desktop images.
- **Risk:** Low. Fallback chain remains intact; if `lh3` fails, `DriveImage` immediately falls back to `thumbnail` and `/api/media/drive-image/:id`.
- **Expected Improvement:** 400–800ms faster LCP, fewer redirects, and 30–60% smaller image payloads on mobile.

### Issue 2: Homepage SSR + Client Refetch Waterfall (`staleTime: 0` & `refetchOnMount: "always"`)
- **File / Component:** `frontend/src/routes/index.tsx` (lines 60–76), `frontend/src/components/site/HomePhotoVault.tsx` (lines 36–77), `frontend/src/routes/gallery.tsx` (lines 75–100)
- **Technical Cause:**
  - `index.tsx` runs `ensureQueryData(homeQuery)` in the route `loader` (blocking SSR HTML generation on `/api/public/home`, causing 1.15s–9.43s TTFB and 171KB HTML), AND `homeQuery` sets `staleTime: 0`, `refetchOnMount: "always"`, `refetchOnWindowFocus: true`. Thus, the client immediately re-fetches `/api/public/home` right after hydration!
  - `HomePhotoVault` also sets `staleTime: 5_000, refetchOnMount: "always"`, firing a second 27KB `/api/media/homepage` request on mount.
  - `useCmsLiveSync` is called in both `__root.tsx` and `index.tsx` (duplicate event listeners).
- **Performance Impact:** High TTFB on SSR routes + redundant API round-trips on every page load/focus.
- **Proposed Optimization:**
  - Use a reasonable `staleTime` (e.g. `1000 * 60 * 5` for `homeQuery` and `HomePhotoVault`), remove `refetchOnMount: "always"` and `refetchOnWindowFocus: true` (live CMS updates already work via `useCmsLiveSync` `BroadcastChannel` + `storage` events).
  - Remove duplicate `useCmsLiveSync()` call in `index.tsx` (already mounted in `__root.tsx`).
- **Risk:** Low. Admin edits in another tab still trigger instant invalidation via `useCmsLiveSync`.
- **Expected Improvement:** Eliminates redundant `/api/public/home` refetch on hydration and window focus; reduces API request count by 50% on navigation.

### Issue 3: 308KB `google-drive-photos` JSON Bundle Loaded on Public Pages
- **File / Component:** `frontend/src/lib/google-drive-photos.ts`, `frontend/src/lib/google-drive-photos-data.json` (92KB raw -> 308KB JS chunk `google-drive-photos-BCnXeCzU.js`), `frontend/src/lib/public.functions.ts`
- **Technical Cause:** `public.functions.ts` statically imports `GOOGLE_DRIVE_PHOTOS` from `google-drive-photos.ts`. Because `PublicShell.tsx`, `index.tsx`, `services.tsx`, and `contact.tsx` import `STUDIO_DETAILS` or `getHomeContent` from `public.functions.ts`, Vite bundles the entire 308KB `google-drive-photos` chunk into the critical path for `/`, `/services`, and `/contact`, even though `STUDIO_DETAILS` is just a small object.
- **Performance Impact:** Adds ~308KB (uncompressed) JavaScript to parse/evaluate on initial load, plus synchronous `deduplicatePhotos()` over all items at module load time.
- **Proposed Optimization:**
  - Move `STUDIO_DETAILS` (and lightweight constants/types) into a separate zero-dependency module (`frontend/src/lib/studio-details.ts`) or decouple `google-drive-photos-data.json` from `public.functions.ts` so routes that don't need the full fallback JSON array don't load it.
  - Lazy-load `google-drive-photos-data.json` only when fallback data is actually needed.
- **Risk:** Low. Re-exporting from `public.functions.ts` or updating imports preserves all existing APIs.
- **Expected Improvement:** Removes ~300KB of JS from the initial critical bundle on `/`, `/services`, and `/contact`.

### Issue 4: Render-Blocking Google Fonts Stylesheet Unused by Design System
- **File / Component:** `frontend/src/routes/__root.tsx` (lines 136–141), `frontend/src/styles.css` (lines 21–45)
- **Technical Cause:** `__root.tsx` includes a render-blocking `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond...">` loading 3 Google Font families, while `styles.css` sets `--font-display`, `--font-editorial`, `--font-sans`, `--font-serif`, `--font-mono` all to `"City Blueprint", "CityBlueprint"`.
- **Performance Impact:** Extra DNS/TLS/HTTP round-trips to `fonts.googleapis.com` and `fonts.gstatic.com` on every page load, blocking/delaying render.
- **Proposed Optimization:** Check if `Cormorant Garamond`, `Fraunces`, or `Archivo` are referenced anywhere in CSS/components; if unused, remove the external Google Fonts `<link>` tags (or load non-blocking if needed). Keep `CityBlueprint.woff` preload.
- **Risk:** Low (must grep codebase first to verify zero references).
- **Expected Improvement:** Eliminates 2 external preconnects + 1 render-blocking CSS request.

### Issue 5: Eagerly Loaded Heavy Homepage Below-the-Fold Sections & Auto-Preloading Video
- **File / Component:** `frontend/src/routes/index.tsx` (lines 55–56), `frontend/src/components/site/ArchitecturalFilmsSection.tsx` (line 121), `frontend/src/components/site/HomePhotoVault.tsx`
- **Technical Cause:**
  - `ArchitecturalFilmsSection` sets `preload="auto"` on `<video>`, immediately downloading video bytes even when below the fold.
  - `PhotoLightboxModal` and `ArchitecturalFilmsSection` / `HomePhotoVault` are statically imported in `index.tsx`, increasing the `index` chunk to 484KB.
- **Performance Impact:** Inflates initial JS bundle (`index-*.js` is 484KB) and competes with hero image for bandwidth on slow mobile networks.
- **Proposed Optimization:**
  - Use `React.lazy` + `Suspense` for `PhotoLightboxModal` (only needed on click) and below-the-fold heavy sections where safe.
  - Change `<video preload="auto">` to `preload="metadata"` (or `"none"` until near viewport via `IntersectionObserver`) so video doesn't compete with hero LCP image.
- **Risk:** Low. Visual appearance and autoplay behavior when scrolled into view remain identical.
- **Expected Improvement:** Smaller initial JS chunk and zero bandwidth contention with hero image during initial load.

### Issue 6: Backend API Missing Compression, Public HTTP Caching, and In-Memory Caching on `/api/public/home`
- **File / Component:** `backend/src/app.ts`, `backend/src/controllers/public.controller.ts` (lines 78–290), `backend/src/controllers/media.controller.ts` (lines 82–158)
- **Technical Cause:**
  1. `backend/src/app.ts` does not enable HTTP response compression (`compression` or similar) for JSON payloads (e.g., `/api/public/home` is 77.5KB raw JSON!).
  2. `getHomeData` and `getHomepageMedia` set `Cache-Control: no-cache, no-store, must-revalidate`, preventing both browser and Vercel Edge CDN caching (`s-maxage` / `stale-while-revalidate`).
  3. `getHomeData` does not use the `publicResponseCache` (`getCached` / `setCached`) already present in `public.controller.ts`, so every request queries 8 MongoDB collections and calls `preloadDriveImages(preloadIds)` (24 background Drive fetches!).
  4. `getHomeData` fetches full documents without MongoDB projections.
- **Performance Impact:** `/api/public/home` takes **2.68s TTFB / 3.36s total** and transfers 77.5KB uncompressed JSON.
- **Proposed Optimization:**
  - Add `publicResponseCache` caching in `getHomeData` and `getHomepageMedia` (invalidated on CMS/media mutations via `invalidatePublicCache()`).
  - Add `Cache-Control: public, s-maxage=60, stale-while-revalidate=300` on public read-only endpoints (`/api/public/home`, `/api/public/services`, `/api/public/gallery`, `/api/media/homepage`, `/api/media/categories`) — never on `/auth`, `/portal`, `/studio`, or user-specific routes.
  - Remove blocking/wasteful `preloadDriveImages(preloadIds)` inside `getHomeData` / `getHomepageMedia` serverless requests.
  - Add MongoDB field projections where full documents are not needed.
  - Enable gzip/brotli compression if supported/needed on Express responses.
- **Risk:** Low–Medium. Must ensure `invalidatePublicCache()` is called on all admin CMS/media/service write endpoints.
- **Expected Improvement:** Drops `/api/public/home` warm response time from ~2.7s to <100ms and reduces payload size by ~70–80% with compression.
