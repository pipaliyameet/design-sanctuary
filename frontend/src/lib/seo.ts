export const SITE_URL = "https://right-angle-design-studio.vercel.app";
export const SITE_NAME = "RIGHT ANGLE DESIGN STUDIO";
export const DEFAULT_OG_IMAGE =
  "https://right-angle-design-studio.vercel.app/brand-assets/og-studio-logo-1200x630.png";

/**
 * Extracts a Google Drive file ID from common Drive or lh3 URLs.
 */
export function extractDriveId(url?: string | null): string | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  const patterns = [
    /lh3\.googleusercontent\.com\/d\/([a-zA-Z0-9_-]+)/i,
    /\/api\/media\/drive-image\/([a-zA-Z0-9_-]+)/i,
    /[?&]id=([a-zA-Z0-9_-]+)/i,
    /\/file\/d\/([a-zA-Z0-9_-]+)/i,
  ];
  for (const p of patterns) {
    const m = trimmed.match(p);
    if (m?.[1]) return m[1];
  }
  return null;
}

/**
 * Converts any project/hero image URL (including Google Drive URLs) into a fast,
 * crawler-accessible 1200x630 HTTPS JPEG URL without requiring Google OAuth.
 */
export function toOgImageUrl(rawUrl?: string | null): string {
  if (!rawUrl || typeof rawUrl !== "string" || !rawUrl.trim()) {
    return DEFAULT_OG_IMAGE;
  }
  const trimmed = rawUrl.trim();
  const driveId = extractDriveId(trimmed);
  if (driveId) {
    return `https://lh3.googleusercontent.com/d/${driveId}=w1200-h630-p`;
  }
  if (trimmed.startsWith("https://")) {
    return trimmed;
  }
  if (trimmed.startsWith("/")) {
    return `${SITE_URL}${trimmed}`;
  }
  return DEFAULT_OG_IMAGE;
}

export interface SeoHeadInput {
  title: string;
  ogTitle?: string;
  description: string;
  path: string;
  image?: string | null;
  imageWidth?: number;
  imageHeight?: number;
  type?: "website" | "article";
}

/**
 * Builds deduplicated Open Graph, Twitter Card, and canonical head tags
 * so WhatsApp, Telegram, Facebook, LinkedIn, and X receive complete SSR metadata.
 */
export function buildSeoHead({
  title,
  ogTitle,
  description,
  path,
  image,
  imageWidth = 1200,
  imageHeight = 630,
  type = "website",
}: SeoHeadInput) {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const canonicalUrl = cleanPath === "/" ? `${SITE_URL}/` : `${SITE_URL}${cleanPath}`;
  const resolvedOgTitle = ogTitle || title;
  const resolvedImage = toOgImageUrl(image);

  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: resolvedOgTitle },
      { property: "og:description", content: description },
      { property: "og:image", content: resolvedImage },
      { property: "og:image:width", content: String(imageWidth) },
      { property: "og:image:height", content: String(imageHeight) },
      { property: "og:url", content: canonicalUrl },
      { property: "og:type", content: type },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "en_IN" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: resolvedOgTitle },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: resolvedImage },
    ],
    links: [{ rel: "canonical", href: canonicalUrl }],
  };
}
