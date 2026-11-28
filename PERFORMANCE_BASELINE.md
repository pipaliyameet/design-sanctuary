# Performance Baseline Report — Right Angle Design Studio

**Date:** 2026-11-28  
**Production URL:** https://right-angle-design-studio.vercel.app/  
**Backend API URL:** https://right-angle-backend.vercel.app/api  

---

## 1. Measurement Tools & Availability

| Tool | Status | Notes |
|---|---|---|
| `curl` HTTP Timing & Headers | Available & Executed | Measured TTFB, total time, download size, redirects, and HTTP headers against live production URLs. |
| Vite / Nitro Build Output | Available & Executed | Measured exact production JS/CSS asset sizes in `frontend/.output/public/assets/`. |
| Google PageSpeed Insights API | Unavailable (HTTP 429) | `pagespeedonline.googleapis.com` returned `RESOURCE_EXHAUSTED` (daily unauthenticated quota exceeded). |
| Chrome DevTools MCP / Lighthouse | Unavailable | Chrome remote debugging port (`DevToolsActivePort`) not active in this environment; no local `lighthouse` / `chromium` CLI installed. |

> Metrics that require a live browser Lighthouse/PSI run (Lighthouse Mobile/Desktop scores, FCP, LCP, CLS, TBT, INP) are marked **Unavailable (Requires Browser/PSI)** below and were not fabricated.

---

## 2. Production Route TTFB & HTML Size (Measured via `curl`)

| Route | HTTP Status | TTFB (s) | Total Time (s) | HTML Size (Bytes) | Cache-Control |
|---|---:|---:|---:|---:|---|
| `/` (Homepage) | 200 | 1.157s (cold: 9.430s) | 1.597s (cold: 9.777s) | 171,729 B | `public, max-age=0, must-revalidate` (`x-vercel-cache: MISS`) |
| `/gallery` | 200 | 0.537s | 0.802s | 156,013 B | — |
| `/services` | 200 | 0.544s | 0.623s | 64,549 B | — |
| `/contact` | 200 | 0.527s | 0.813s | 65,995 B | — |
| `/auth` | 200 | 0.621s | 0.696s | 41,520 B | — |

---

## 3. Production Backend API Response Timing (Measured via `curl`)

| Endpoint | HTTP Status | TTFB (s) | Total Time (s) | Payload Size (Bytes) | Cache-Control |
|---|---:|---:|---:|---:|---|
| `GET /api/health` | 200 | 2.178s | 2.179s | 151 B | — |
| `GET /api/public/home` | 200 | 2.677s | 3.364s | 77,530 B | `no-cache, no-store, must-revalidate` |
| `GET /api/public/gallery?page=1&limit=24` | 200 | 2.104s | 2.109s | 16,424 B | — |
| `GET /api/media/homepage` | 200 | 0.772s | 0.786s | 27,412 B | `no-cache, no-store, must-revalidate` |
| `GET /api/public/services` | 200 | 0.638s | 0.639s | 4,244 B | — |
| `GET /api/media/categories` | 200 | 1.287s | 1.287s | 1,276 B | — |

---

## 4. Google Drive Image Delivery Baseline (Hero Image `13MLCbdqy_mWAY2Rg1EYFWOh9iO38Wvwu`)

| Delivery URL Strategy | HTTP Status | Redirects | TTFB (s) | Total Time (s) | File Size (Bytes) | Content-Type |
|---|---:|---:|---:|---:|---:|---|
| `https://drive.google.com/thumbnail?id=...&sz=w1000` (Current Primary) | 200 | 1 | 1.313s | 1.531s | 147,050 B | `image/jpeg` |
| `https://lh3.googleusercontent.com/d/...` (Direct Edge) | 200 | 0 | 0.716s | 0.980s | 233,584 B | `image/jpeg` |
| `https://right-angle-backend.vercel.app/api/media/drive-image/...` (Backend Proxy) | 200 | 0 | 0.906s | 1.353s | 233,584 B | `image/jpeg` |

---

## 5. Built Frontend Bundle Sizes (`frontend/.output/public/assets/`)

Total assets directory size: **~3.34 MB**

Largest chunks:
- `index-*.js`: **484 KB** (Homepage route + shared vendor/UI)
- `google-drive-photos-*.js`: **308 KB** (Static JSON catalog bundled into public routes)
- `styles-*.css`: **187 KB**
- `AppShell-*.js`: **85 KB** (Admin/Portal shell)
- `website-*.js`: **63 KB** (Admin website CMS editor)
- `PublicShell-*.js`: **38 KB**
- `services-*.js`: **30 KB**
- `gallery-*.js`: **18 KB**

---

## 6. Core Web Vitals & Lighthouse Summary

| Metric | Mobile | Desktop |
|---|---|---|
| Lighthouse Performance Score | Unavailable (PSI 429 / No local Chrome) | Unavailable (PSI 429 / No local Chrome) |
| First Contentful Paint (FCP) | Unavailable | Unavailable |
| Largest Contentful Paint (LCP) | Unavailable | Unavailable |
| Cumulative Layout Shift (CLS) | Unavailable | Unavailable |
| Interaction to Next Paint (INP) | Unavailable | Unavailable |
| Total Blocking Time (TBT) | Unavailable | Unavailable |
| Time to First Byte (TTFB) — `/` | 1.157s (warm) / 9.430s (cold) | 1.157s (warm) / 9.430s (cold) |
| Console Errors | Not measured (no live browser) | Not measured (no live browser) |
