import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import "../styles.css";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Toaster } from "@/components/ui/sonner";
import { useCmsLiveSync } from "@/lib/cms-live-sync";

import type { ErrorComponentProps } from "@tanstack/react-router";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center flex flex-col items-center">
        <BrandLogo variant="symbol" size="lg" className="mb-6" />
        <h1 className="text-7xl font-light font-display text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-medium text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground font-light">
          The space you're looking for doesn't exist or has been relocated.
        </p>
        <div className="mt-8">
          <Link
            to="/"
            className="inline-flex items-center justify-center bg-foreground px-6 py-3 text-xs uppercase tracking-[0.2em] font-medium text-background transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            Return to Studio Home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error("Root ErrorComponent caught error:", error);
  const router = useRouter();

  useEffect(() => {
    if ((error as any)?.isRedirect || (error as any)?.name === "Redirect" || (error as any)?.to) {
      const dest = (error as any)?.to || (error as any)?.href || "/auth";
      try {
        router.navigate({ to: dest });
      } catch {
        if (typeof window !== "undefined") {
          window.location.href = dest;
        }
      }
    }
  }, [error, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <BrandLogo variant="symbol" size="lg" className="mb-6 mx-auto" />
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {error instanceof Error ? error.message : "Something went wrong on our end. You can try refreshing or head back home."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 cursor-pointer"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent cursor-pointer"
          >
            Go home
          </a>
          <a
            href="/auth"
            className="inline-flex items-center justify-center rounded-md border border-accent bg-accent/10 px-4 py-2 text-sm font-medium text-accent hover:bg-accent hover:text-accent-foreground cursor-pointer"
          >
            Sign in
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "referrer", content: "no-referrer" },
      { title: "Right Angle Design Studio — Interior Architecture & Design" },
      {
        name: "description",
        content:
          "Right Angle Design Studio crafts bespoke residential, commercial and turnkey interiors across India detailed around daylight, stone and quiet craft.",
      },
      { name: "author", content: "Right Angle Design Studio" },
      { property: "og:title", content: "Right Angle Design Studio — Interior Architecture" },
      {
        property: "og:description",
        content: "Spaces shaped by light, material and everyday life.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://right-angle-design-studio.vercel.app/brand-assets/logo-horizontal-dark-2400x600.png" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://right-angle-design-studio.vercel.app/brand-assets/logo-horizontal-dark-2400x600.png" },
    ],
    links: [
      {
        rel: "preload",
        as: "font",
        type: "font/woff",
        href: "/fonts/CityBlueprint.woff?v=2",
        crossOrigin: "anonymous",
      },
      {
        rel: "stylesheet",
        href:
          typeof appCss === "string" && appCss.startsWith("/src/") && !appCss.includes("?")
            ? `${appCss}?direct`
            : appCss,
      },
      { rel: "preconnect", href: "https://lh3.googleusercontent.com", crossOrigin: "anonymous" },
      { rel: "dns-prefetch", href: "https://lh3.googleusercontent.com" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "icon", href: "/brand-assets/logo-icon-pure-512x512.png", type: "image/png", sizes: "512x512" },
      { rel: "apple-touch-icon", href: "/brand-assets/logo-icon-pure-512x512.png" },
    ],
  }),

  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="light" style={{ colorScheme: "light" }}>
      <head>
        <HeadContent />
      </head>
      <body className="bg-background text-foreground antialiased selection:bg-accent/30 selection:text-foreground">
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  useCmsLiveSync(queryClient);

  useEffect(() => {
    const isMediaElement = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === "IMG" || tag === "VIDEO" || tag === "CANVAS" || tag === "PICTURE") {
        return true;
      }
      return Boolean(target.closest("[data-protected-media]"));
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (isMediaElement(e.target)) {
        e.preventDefault();
      }
    };

    const handleDragStart = (e: DragEvent) => {
      if (isMediaElement(e.target)) {
        e.preventDefault();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
      }
    };

    document.addEventListener("contextmenu", handleContextMenu);
    document.addEventListener("dragstart", handleDragStart);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("contextmenu", handleContextMenu);
      document.removeEventListener("dragstart", handleDragStart);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <Outlet />
      <Toaster position="top-right" closeButton />
    </QueryClientProvider>
  );
}
