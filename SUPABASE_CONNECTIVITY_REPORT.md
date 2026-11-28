# Supabase PostgreSQL Connectivity & Database Architecture Report

**Date:** 2026-11-28  
**Project:** Right Angle Design Studio  

---

## 1. Root Cause

The configured Supabase project reference `izqvdjevpavzexgtbvis` (present in `backend/.env`, `backend/.env.example`, `frontend/.env.example`, and `frontend/src/integrations/supabase/client.ts`) no longer resolves in public DNS:

- `nslookup db.izqvdjevpavzexgtbvis.supabase.co` → `NXDOMAIN`
- `curl https://izqvdjevpavzexgtbvis.supabase.co/rest/v1/` → `curl` exit code 6 (Could not resolve host)

Additionally, `supabase/config.toml` references a different, older project ID (`ukhwcwthdodmunvaklyn`). Because `izqvdjevpavzexgtbvis` does not resolve in DNS even outside the sandbox, `testPgConnection()` in `backend/src/config/pgDatabase.ts` fails at server startup with `getaddrinfo ENOTFOUND db.izqvdjevpavzexgtbvis.supabase.co`.

---

## 2. Supabase Project Status

- **Exists / Active:** **No** — `izqvdjevpavzexgtbvis.supabase.co` and `db.izqvdjevpavzexgtbvis.supabase.co` both return `NXDOMAIN` (the Supabase project has been deleted, paused/removed, or the project reference is invalid).
- **Consistent with `.env`:** `DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` in `backend/.env` all point to `izqvdjevpavzexgtbvis`. No credentials were modified or overwritten.

---

## 3. Configuration Changes Made

- **None.** No environment variables, credentials, schemas, or application code were modified, because:
  1. The Supabase project `izqvdjevpavzexgtbvis` does not exist/resolve in DNS.
  2. Investigation confirmed that **zero** active backend or frontend features use Supabase or PostgreSQL.

If you ever want to re-enable Supabase PostgreSQL for future features:
1. Open the [Supabase Dashboard](https://supabase.com/dashboard) and select or create a project.
2. Copy the **Project URL** (`SUPABASE_URL`), **Anon/Publishable Key** (`SUPABASE_ANON_KEY`), and **Postgres Connection String** (`DATABASE_URL` — prefer the Session/Transaction Pooler URI for IPv4 compatibility) into `backend/.env`.
3. Restart the backend server and confirm `[Supabase Postgres] Successfully connected` in the startup logs.

---

## 4. Features Dependent on Supabase

- **Backend (`backend/src/`):** A full codebase search for `pgPool`, `queryPg`, `testPgConnection`, `supabaseServer`, and `pgDatabase` confirms **zero** controllers, routes, services, or models import or call PostgreSQL or Supabase. `testPgConnection()` is only invoked once in `backend/src/server.ts` as a non-fatal startup connectivity check.
- **Frontend (`frontend/src/`):** A full codebase search for `supabase-public`, `integrations/supabase`, `auth-attacher`, and `auth-middleware` confirms **zero** active routes or services import the Supabase client. Authentication uses custom JWT (`backend/src/controllers/auth.controller.ts`, `frontend/src/services/auth.service.ts`, `frontend/src/lib/session.functions.ts`), and all data is served by the Express API.

---

## 5. Database Architecture

| System | Role in Application | Status |
|---|---|---|
| **MongoDB Atlas (`interior_studio`)** | **Primary & Sole Persistent Database.** Stores all users, JWT auth accounts, projects, case studies, media metadata, media categories, services, process steps, testimonials, materials, site settings, enquiries, leads, clients, vendors, finance, and notifications via `getCollection(...)` in `backend/src/config/database.ts`. | **Connected & Active** |
| **Google Drive API & OAuth** | **Media Storage & Delivery.** Stores and serves studio photography and architectural walkthrough videos via `backend/src/services/googleDrive.service.ts` and `backend/src/controllers/media.controller.ts`. | **Connected & Active** |
| **Supabase PostgreSQL** | **Unused Legacy Scaffolding.** Present from initial project scaffolding (`supabase/migrations/*`, `backend/src/config/pgDatabase.ts`, `frontend/src/integrations/supabase/*`), not called by any active feature. | **Disconnected (`NXDOMAIN`)** |

---

## 6. Final Connectivity & Endpoint Verification

Verified against the running local server (`http://localhost:5002` and `http://localhost:8080`) outside the sandbox:

- **MongoDB Atlas (`interior_studio`):** Connected (`[MongoDB] Successfully connected to database: interior_studio`).
- **Google Drive API:** Connected (`GET /api/media/drive-status` → `HTTP 200`, `isConfigured: true`, `canEdit: true`).
- **Endpoints Verified (`HTTP 200`):**
  - `GET /api/health` (`0.001s`)
  - `GET /api/public/home` (`0.001s` warm)
  - `GET /api/public/gallery?page=1&limit=2` (`0.631s`)
  - `GET /api/public/services` (`0.001s`)
  - `GET /api/media/homepage` (`0.068s`)
  - `GET /api/media/categories` (`0.215s`)
  - `GET /api/media/drive-status` (`0.542s`)
  - `GET /api/auth/me` (`0.001s`)

---

## 7. Remaining Issues

- `testPgConnection()` in `backend/src/server.ts` logs an `ENOTFOUND db.izqvdjevpavzexgtbvis.supabase.co` error on startup because the configured Supabase project reference no longer resolves. Since Supabase is unused, this is non-fatal and does not affect any application feature, MongoDB persistence, or Google Drive integration.
