import express, { Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import path from "path";
import { env } from "./config/env.js";
import { authenticate } from "./middleware/auth.middleware.js";
import { errorHandler } from "./middleware/error.middleware.js";
import { createRateLimiter } from "./middleware/rateLimit.middleware.js";

// Routes
import authRoutes from "./routes/auth.routes.js";
import publicRoutes from "./routes/public.routes.js";
import projectRoutes from "./routes/project.routes.js";
import clientRoutes from "./routes/client.routes.js";
import leadRoutes from "./routes/lead.routes.js";
import mediaRoutes from "./routes/media.routes.js";
import financeRoutes from "./routes/finance.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import portalRoutes from "./routes/portal.routes.js";
import materialRoutes from "./routes/material.routes.js";
import vendorRoutes from "./routes/vendor.routes.js";
import teamRoutes from "./routes/team.routes.js";
import notificationRoutes from "./routes/notification.routes.js";
import { settingsRouter, adminSettingsRouter, activityRouter } from "./routes/settings.routes.js";
import cmsRoutes from "./routes/cms.routes.js";
import favoriteRoutes from "./routes/favorite.routes.js";

const app = express();
app.disable("x-powered-by");

// 1. Basic security & logging
app.use(
  (helmet as any)({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    crossOriginEmbedderPolicy: false,
    hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
    referrerPolicy: { policy: "no-referrer" },
  }),
);

const allowedOrigins = [
  env.FRONTEND_URL,
  "https://right-angle-design-studio.vercel.app",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
].filter(Boolean);

const isAllowedOrigin = (origin: string): boolean => {
  if (allowedOrigins.includes(origin)) return true;
  if (env.NODE_ENV !== "production") return true;
  // Allow this project's Vercel preview/production deployments
  if (/^https:\/\/right-angle-design-studio(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(origin)) {
    return true;
  }
  return false;
};

app.use(
  (cors as any)({
    origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
      if (!origin || isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(new Error("Origin not allowed by CORS"));
      }
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  }),
);

app.use((morgan as any)(env.NODE_ENV === "production" ? "combined" : "dev"));
app.use((cookieParser as any)());
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));
app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

// 2. Authentication extraction
app.use(authenticate);

// 3. Rate limiting & API Router
const apiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 300 });
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "Too many authentication attempts. Please wait a few minutes and try again.",
});
const enquiryLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 15,
  message: "Too many inquiry submissions. Please wait a few minutes before submitting again.",
});

const apiRouter = express.Router();
apiRouter.use(apiLimiter);

apiRouter.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    message: "Interior Studio Platform Backend API is running smoothly",
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString(),
  });
});

apiRouter.use("/auth", authLimiter, authRoutes);
apiRouter.use("/public/enquiries", enquiryLimiter);
apiRouter.use("/public", publicRoutes);
apiRouter.use("/projects", projectRoutes);
apiRouter.use("/clients", clientRoutes);
apiRouter.use("/leads", leadRoutes);
apiRouter.use("/media", mediaRoutes);
apiRouter.use("/finance", financeRoutes);
apiRouter.use("/dashboard", dashboardRoutes);
apiRouter.use("/portal", portalRoutes);
apiRouter.use("/materials", materialRoutes);
apiRouter.use("/favorites", favoriteRoutes);
apiRouter.use("/vendors", vendorRoutes);
apiRouter.use("/team", teamRoutes);
apiRouter.use("/notifications", notificationRoutes);
apiRouter.use("/activity", activityRouter);
apiRouter.use("/settings", settingsRouter);
apiRouter.use("/admin/settings", adminSettingsRouter);
apiRouter.use("/cms", cmsRoutes);

// Mount router on both /api and / for maximum serverless compatibility
app.use("/api", apiRouter);
app.use("/", apiRouter);

// 5. 404 Handler
app.use((_req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    message: "Requested API endpoint not found",
    code: "NOT_FOUND",
  });
});

// 6. Global Error Handler
app.use(errorHandler);

export default app;
