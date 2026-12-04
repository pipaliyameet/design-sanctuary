import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { getCollection } from "../config/database.js";
import { getManagedMediaCategories, resolveCanonicalCategory, normalizeCategorySlug } from "./mediaCategory.controller.js";
import {
  CaseStudyDoc,
  JournalPostDoc,
  SiteSettingsDoc,
  EnquiryDoc,
  ServiceDoc,
  ProcessStepDoc,
  TestimonialDoc,
  MaterialDoc,
  MediaDoc,
  UserDoc,
} from "../models/types.js";
import { sendSuccess, sendError } from "../utils/response.js";
import { preloadDriveImages } from "../services/imageCache.service.js";

// In-Memory Response Cache for fast 0ms public queries
interface CacheEntry<T> {
  data: T;
  timestamp: number;
}
const publicResponseCache = new Map<string, CacheEntry<any>>();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes TTL

export function invalidatePublicCache(keyPrefix?: string) {
  if (!keyPrefix) {
    publicResponseCache.clear();
    return;
  }
  for (const k of Array.from(publicResponseCache.keys())) {
    if (k.startsWith(keyPrefix)) {
      publicResponseCache.delete(k);
    }
  }
}

function getCached<T>(key: string): T | null {
  const entry = publicResponseCache.get(key);
  if (entry && Date.now() - entry.timestamp < CACHE_TTL_MS) {
    return entry.data;
  }
  if (entry) {
    publicResponseCache.delete(key);
  }
  return null;
}

function setCached<T>(key: string, data: T) {
  publicResponseCache.set(key, { data, timestamp: Date.now() });
}

const enquirySchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  phone: z.string().trim().optional().nullable().default(""),
  contact: z.string().trim().optional().nullable(),
  email: z.string().trim().optional().nullable().default(""),
  city: z.string().optional().nullable(),
  spaceType: z.string().optional().nullable(),
  projectType: z.string().optional().nullable(),
  scope: z.string().optional().nullable(),
  budgetBand: z.string().optional().nullable(),
  estimatedTimeline: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  message: z.string().optional().nullable(),
}).refine(
  (data) => {
    const rawDigits = (data.phone || data.contact || "").replace(/\D/g, "");
    return rawDigits.length >= 7;
  },
  {
    message: "A valid phone number is required so Ravi Pipaliya can connect directly with you.",
    path: ["phone"],
  }
);

export async function getHomeData(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");

    const cached = getCached<any>("home_data");
    if (cached) {
      return sendSuccess(res, cached);
    }

    const [caseStudiesCol, journalCol, mediaCol, servicesCol, processCol, testimonialsCol, materialsCol, settingsCol] =
      await Promise.all([
        getCollection<CaseStudyDoc>("caseStudies"),
        getCollection<JournalPostDoc>("journalPosts"),
        getCollection<MediaDoc>("media"),
        getCollection<ServiceDoc>("services"),
        getCollection<ProcessStepDoc>("processSteps"),
        getCollection<TestimonialDoc>("testimonials"),
        getCollection<MaterialDoc>("materials"),
        getCollection<SiteSettingsDoc>("siteSettings"),
      ]);

    const [
      caseStudiesDocs,
      recentJournal,
      heroMedia,
      homepageMediaDocs,
      services,
      processSteps,
      testimonials,
      materials,
      settingsDocs,
    ] = await Promise.all([
      caseStudiesCol.find({}).sort({ sortOrder: 1, publishedAt: -1 }).limit(12).toArray(),
      journalCol.find({}).sort({ publishedAt: -1 }).limit(3).toArray(),
      mediaCol.find({ visibility: "website", isFeatured: true }).sort({ sortOrder: 1 }).limit(16).toArray(),
      mediaCol
        .find({
          $or: [
            { isHomepageVisible: true },
            { isFeatured: true, visibility: "website" },
          ],
        })
        .sort({ homepageOrder: 1, sortOrder: 1, createdAt: -1 })
        .limit(24)
        .toArray(),
      servicesCol.find({ published: true }).sort({ sortOrder: 1 }).toArray(),
      processCol.find({ published: true }).sort({ sortOrder: 1 }).toArray(),
      testimonialsCol.find({ approved: true }).sort({ sortOrder: 1 }).limit(6).toArray(),
      materialsCol.find({}).limit(6).toArray(),
      settingsCol.find({}).toArray(),
    ]);

    const settingsMap: Record<string, any> = {};
    for (const doc of settingsDocs) {
      settingsMap[doc.key] = doc.value;
    }

    const unwrapStr = (val: any, fallback: string): string => {
      if (!val) return fallback;
      if (typeof val === "string") return val;
      if (typeof val === "object" && val.text) return String(val.text);
      if (typeof val === "object" && val.value) return String(val.value);
      return fallback;
    };

    const homepageMedia = homepageMediaDocs.map((m: any, idx: number) => ({
      id: String(m._id),
      _id: String(m._id),
      driveFileId: m.driveFileId,
      fileName: m.fileName,
      title: m.title || m.caption || m.fileName || `Architectural Work #${idx + 1}`,
      caption: m.caption || m.description || m.title || "",
      description: m.description || m.alt || m.caption || "",
      category: m.category || "Living & Salon",
      mediaType: m.mediaType || (m.mimeType?.startsWith("video/") ? "video" : "image"),
      url: m.driveUrl || (m.driveFileId ? `https://lh3.googleusercontent.com/d/${m.driveFileId}` : ""),
      thumbnailUrl:
        m.thumbnailUrl ||
        m.driveUrl ||
        (m.driveFileId ? `https://drive.google.com/thumbnail?id=${m.driveFileId}&sz=w800` : ""),
      thumbnail_url:
        m.thumbnailUrl ||
        m.driveUrl ||
        (m.driveFileId ? `https://drive.google.com/thumbnail?id=${m.driveFileId}&sz=w800` : ""),
      isHomepageVisible: m.isHomepageVisible ?? m.isFeatured ?? true,
      homepageOrder: m.homepageOrder ?? m.sortOrder ?? idx + 1,
      projectId: m.projectId || "altamount-penthouse",
      projectTitle: m.projectTitle || "The Altamount Penthouse",
      tags: m.tags || [],
      size: m.size || 0,
      createdAt: m.createdAt,
    }));

    // Preload skipped on serverless API response path to avoid background Drive bandwidth contention

    // Map and normalize case studies for public home
    let featuredProjects = caseStudiesDocs.map((p) => ({
      ...p,
      id: String(p._id),
      _id: String(p._id),
      hero_image: p.heroImage || (p as any).hero_image || "",
      heroImage: p.heroImage || (p as any).hero_image || "",
      space_type: p.spaceType || (p as any).space_type || "Residential",
      spaceType: p.spaceType || (p as any).space_type || "Residential",
      area_sqft: p.areaSqft || (p as any).area_sqft,
      areaSqft: p.areaSqft || (p as any).area_sqft,
    }));

    if (Array.isArray(settingsMap.featuredProjectSlugs) && settingsMap.featuredProjectSlugs.length > 0) {
      const orderMap = new Map<string, number>();
      settingsMap.featuredProjectSlugs.forEach((slug: string, idx: number) => {
        orderMap.set(slug, idx);
      });
      featuredProjects.sort((a, b) => {
        const orderA = orderMap.has(a.slug) ? (orderMap.get(a.slug) as number) : 999;
        const orderB = orderMap.has(b.slug) ? (orderMap.get(b.slug) as number) : 999;
        return orderA - orderB;
      });
    }

    const payload = {
      heroTitle: unwrapStr(settingsMap.heroTitle, "Architecture & Interior Sanctuary"),
      heroSubtitle: unwrapStr(
        settingsMap.heroSubtitle,
        "Spaces shaped by light, material and everyday life. Bespoke residential, commercial and turnkey interiors across India."
      ),
      heroImage: unwrapStr(settingsMap.heroImage, "https://lh3.googleusercontent.com/d/13MLCbdqy_mWAY2Rg1EYFWOh9iO38Wvwu"),
      atmospherePhoto: unwrapStr(settingsMap.atmospherePhoto, "https://lh3.googleusercontent.com/d/18ZSfvj53ZvlAwj7l6-7la5FHHXcbadWg"),
      beforePhoto: unwrapStr(settingsMap.beforePhoto, "https://lh3.googleusercontent.com/d/1YXSBTgbi5JUhDBtEQzQALMB_e3PAGd8r"),
      afterPhoto: unwrapStr(settingsMap.afterPhoto, "https://lh3.googleusercontent.com/d/1Du9bv87hjZ8ySVHnckG5lSL1xQjvxogE"),
      ctaText: unwrapStr(settingsMap.ctaText, "View Gallery"),
      ctaLink: (() => {
        const val = unwrapStr(settingsMap.ctaLink, "/gallery");
        return val.startsWith("/portfolio") ? "/gallery" : val;
      })(),
      ribbonText1: (() => {
        const expYears = `${Math.max(15, new Date().getFullYear() - 2011)}+`;
        const val = unwrapStr(settingsMap.ribbonText1, `Jetpur · Rajkot · Ahmedabad · Gujarat · ${expYears} Years Practice (Since 2011)`);
        return val.replace(/12\+\s*Years\s*Practice/gi, `${expYears} Years Practice (Since 2011)`);
      })(),
      ribbonText2: unwrapStr(settingsMap.ribbonText2, "28+ Architectural Commissions · Single-Source Turnkey Accountability"),
      statementTitle: unwrapStr(
        settingsMap.statementTitle,
        "We create considered residential and commercial interiors where material, proportion and light work together."
      ),
      statementText1: unwrapStr(
        settingsMap.statementText1,
        "Every project we undertake starts by stripping away the non-essential. We avoid ephemeral trends and disposable finishes in pursuit of spaces that breathe: natural vein-cut stone with tactile depth, hand-troweled lime plaster that catches the changing sun, and bespoke millwork resolved with millimeter precision."
      ),
      statementText2: unwrapStr(
        settingsMap.statementText2,
        "Operating across Mumbai and Bengaluru, our practice provides single-source turnkey accountability from measured drawing sets through to final white-glove styling."
      ),
      stat1Value: unwrapStr(settingsMap.stat1Value, "28+"),
      stat1Label: unwrapStr(settingsMap.stat1Label, "Commissions"),
      stat2Value: (() => {
        const expYears = `${Math.max(15, new Date().getFullYear() - 2011)}+`;
        const val = unwrapStr(settingsMap.stat2Value, expYears);
        return val === "12+" ? expYears : val;
      })(),
      stat2Label: unwrapStr(settingsMap.stat2Label, "Years Experience (Since 2011)"),
      stat3Value: unwrapStr(settingsMap.stat3Value, "06"),
      stat3Label: unwrapStr(settingsMap.stat3Label, "Disciplines"),
      stat4Value: unwrapStr(settingsMap.stat4Value, "11"),
      stat4Label: unwrapStr(settingsMap.stat4Label, "Cities"),
      beforeAfterCaption: unwrapStr(
        settingsMap.beforeAfterCaption,
        "The Shah Residence, Ahmedabad · 6,400 sq ft transformation"
      ),
      beforeLabel: unwrapStr(settingsMap.beforeLabel, "BEFORE EXECUTION"),
      afterLabel: unwrapStr(settingsMap.afterLabel, "COMPLETED SANCTUARY"),
      philosophy1Title: unwrapStr(settingsMap.philosophy1Title, "01 / HONEST MATERIALS"),
      philosophy1Heading: unwrapStr(settingsMap.philosophy1Heading, "Stone, Timber & Lime"),
      philosophy1Text: unwrapStr(
        settingsMap.philosophy1Text,
        "We select genuine materials that age with grace. Vein-cut Roman travertine, fumed European oak, and patinated architectural bronze."
      ),
      philosophy2Title: unwrapStr(settingsMap.philosophy2Title, "02 / LIGHT & VOLUME"),
      philosophy2Heading: unwrapStr(settingsMap.philosophy2Heading, "Daylight as Structure"),
      philosophy2Text: unwrapStr(
        settingsMap.philosophy2Text,
        "Every space is shaped around natural illumination vectors and low-glare 2400K–2700K ambient luminaire layers for evening calm."
      ),
      philosophy3Title: unwrapStr(settingsMap.philosophy3Title, "03 / TURNKEY RIGOR"),
      philosophy3Heading: unwrapStr(settingsMap.philosophy3Heading, "End-to-End Custody"),
      philosophy3Text: unwrapStr(
        settingsMap.philosophy3Text,
        "From structural drawings to bespoke furniture fabrication and white-glove styling, our single-source governance guarantees zero friction."
      ),
      consultationHeading: unwrapStr(settingsMap.consultationHeading, "Ready to begin your architectural sanctuary?"),
      consultationPhone: unwrapStr(settingsMap.consultationPhone, "+91 95375 86804"),
      consultationEmail: unwrapStr(settingsMap.consultationEmail, "rightangle011@gmail.com"),
      spotlightProjectSlug: settingsMap.spotlightProjectSlug || "altamount-penthouse",
      spotlightPhoto: unwrapStr(settingsMap.spotlightPhoto, ""),
      architecturalFilms: Array.isArray(settingsMap.architecturalFilms) && settingsMap.architecturalFilms.length > 0 ? settingsMap.architecturalFilms : undefined,
      heroSlides: Array.isArray(settingsMap.heroSlides) && settingsMap.heroSlides.length > 0 ? settingsMap.heroSlides : undefined,
      offerings: Array.isArray(settingsMap.offerings) && settingsMap.offerings.length > 0 ? settingsMap.offerings : undefined,
      designIdeas: settingsMap.designIdeas || undefined,
      deliveredHomes: Array.isArray(settingsMap.deliveredHomes) && settingsMap.deliveredHomes.length > 0 ? settingsMap.deliveredHomes : undefined,
      guarantees: Array.isArray(settingsMap.guarantees) && settingsMap.guarantees.length > 0
        ? settingsMap.guarantees.map((g: any) => {
            const expYears = `${Math.max(15, new Date().getFullYear() - 2011)}+`;
            if (g && typeof g.title === "string" && /12\+\s*Years/i.test(g.title)) {
              return {
                ...g,
                title: g.title.replace(/12\+/gi, expYears),
                description:
                  typeof g.description === "string" && /Over a decade/i.test(g.description)
                    ? "Crafting bespoke residential, penthouse, and commercial interiors since 2011 with Principal-led architectural rigor."
                    : g.description,
              };
            }
            return g;
          })
        : undefined,
      processStepsList: Array.isArray(settingsMap.processStepsList) && settingsMap.processStepsList.length > 0 ? settingsMap.processStepsList : undefined,
      articles: Array.isArray(settingsMap.articles) && settingsMap.articles.length > 0 ? settingsMap.articles : undefined,
      showServices: settingsMap.showServices !== false,
      showProcess: settingsMap.showProcess !== false,
      showTestimonials: settingsMap.showTestimonials !== false,
      showJournal: settingsMap.showJournal !== false,
      featuredProjects,
      studies: featuredProjects,
      recentJournal,
      heroMedia,
      homepageMedia,
      services: (services.length > 0 ? services : (Array.isArray(settingsMap.services) ? settingsMap.services : [])).map((s: any) => ({ ...s, id: String(s._id || s.id) })),
      processSteps: (Array.isArray(settingsMap.processSteps) && settingsMap.processSteps.length > 0 ? settingsMap.processSteps : processSteps).map((s: any) => ({ ...s, id: String(s._id || s.id) })),
      testimonials: (Array.isArray(settingsMap.testimonials) && settingsMap.testimonials.length > 0 ? settingsMap.testimonials : testimonials).map((t: any) => ({ ...t, id: String(t._id || t.id) })),
      materials: (Array.isArray(settingsMap.materials) && settingsMap.materials.length > 0 ? settingsMap.materials : materials).map((m: any) => ({ ...m, id: String(m._id || m.id) })),
      settings: settingsMap,
    };

    setCached("home_data", payload);
    return sendSuccess(res, payload);
  } catch (err) {
    next(err);
  }
}

export async function getSiteSettings(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");

    const cached = getCached<any>("site_settings");
    if (cached) {
      return sendSuccess(res, cached);
    }

    const settingsCol = await getCollection<SiteSettingsDoc>("siteSettings");
    const settingsDocs = await settingsCol.find({}).toArray();
    const settingsMap: Record<string, any> = {};
    let consultationPhoneUpdatedAt: Date | null = null;
    for (const doc of settingsDocs) {
      settingsMap[doc.key] = doc.value;
      if ((doc.key === "contact" || doc.key === "consultationPhone") && doc.updatedAt) {
        const dt = new Date(doc.updatedAt);
        if (!consultationPhoneUpdatedAt || dt > consultationPhoneUpdatedAt) {
          consultationPhoneUpdatedAt = dt;
        }
      }
    }

    const extractStr = (val: any): string => {
      if (typeof val === "string") return val.trim();
      if (val && typeof val === "object" && typeof val.value === "string") return val.value.trim();
      return "";
    };

    const usersCol = await getCollection<UserDoc>("users");
    const latestStaff = await usersCol.findOne(
      { isStaff: true, phone: { $exists: true, $ne: "" } },
      { sort: { updatedAt: -1 }, projection: { phone: 1, updatedAt: 1 } }
    );
    const staffPhone = extractStr(latestStaff?.phone);
    const staffUpdatedAt = latestStaff?.updatedAt ? new Date(latestStaff.updatedAt) : null;
    const useStaffPhone =
      Boolean(staffPhone) &&
      (!consultationPhoneUpdatedAt || (staffUpdatedAt !== null && staffUpdatedAt > consultationPhoneUpdatedAt));

    const contactObj = settingsMap.contact && typeof settingsMap.contact === "object" ? settingsMap.contact : null;
    const resolvedPhone =
      (useStaffPhone ? staffPhone : "") ||
      extractStr(contactObj?.displayPhoneNumber) ||
      extractStr(contactObj?.phoneNumber) ||
      extractStr(settingsMap.consultationPhone) ||
      extractStr(settingsMap.studio_profile?.phone) ||
      staffPhone ||
      "+91 95375 86804";
    const digitsOnly = resolvedPhone.replace(/\D/g, "");
    const resolvedWa = extractStr(contactObj?.whatsappNumber).replace(/\D/g, "");
    const whatsappNumber =
      resolvedWa || (digitsOnly.length === 10 ? `91${digitsOnly}` : digitsOnly || "919537586804");

    const payload = {
      studioName: "Right-Angle-Design-Studio",
      tagline: "Architecture & Interior Sanctuary",
      email: "rightangle011@gmail.com",
      address: "Studio 4B, The Mill District, Lower Parel, Mumbai 400013",
      instagram: "https://www.instagram.com/right_angle_interior_design/",
      ...settingsMap,
      phone: resolvedPhone,
      consultationPhone: resolvedPhone,
      whatsappNumber,
      contact: {
        phoneNumber: digitsOnly ? `+${digitsOnly.length === 10 ? `91${digitsOnly}` : digitsOnly}` : resolvedPhone,
        countryCode: extractStr(contactObj?.countryCode) || "+91",
        displayPhoneNumber: resolvedPhone,
        whatsappNumber,
      },
    };

    setCached("site_settings", payload);
    return sendSuccess(res, payload);
  } catch (err) {
    next(err);
  }
}

export async function listCaseStudies(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

    const { category } = req.query;
    const cacheKey = `case_studies_${category || "all"}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const caseStudiesCol = await getCollection<CaseStudyDoc>("caseStudies");

    const query: Record<string, any> = {};
    if (category && typeof category === "string" && category.toLowerCase() !== "all") {
      const reg = new RegExp(category, "i");
      query.$or = [{ spaceType: reg }, { style: reg }, { tags: reg }];
    }

    const studies = await caseStudiesCol.find(query).sort({ publishedAt: -1 }).toArray();
    setCached(cacheKey, studies);
    return sendSuccess(res, studies);
  } catch (err) {
    next(err);
  }
}

export async function getCaseStudy(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

    const { slug } = req.params;
    const cacheKey = `study_${slug}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const caseStudiesCol = await getCollection<CaseStudyDoc>("caseStudies");

    const study = await caseStudiesCol.findOne({ slug });
    if (!study) {
      return sendError(res, "Case study not found.", 404, "NOT_FOUND");
    }

    const allStudies = await caseStudiesCol.find({}).sort({ publishedAt: -1 }).toArray();
    const currentIndex = allStudies.findIndex((s) => s.slug === slug);
    const prev = currentIndex > 0 ? allStudies[currentIndex - 1] : allStudies[allStudies.length - 1];
    const nextStudy = currentIndex < allStudies.length - 1 ? allStudies[currentIndex + 1] : allStudies[0];
    const related = allStudies.filter((s) => s.slug !== slug).slice(0, 3);

    const payload = {
      study,
      prev,
      next: nextStudy,
      related,
    };

    setCached(cacheKey, payload);
    return sendSuccess(res, payload);
  } catch (err) {
    next(err);
  }
}

export async function listServices(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");

    const cacheKey = "services_list";
    const cached = getCached<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const servicesCol = await getCollection<ServiceDoc>("services");
    const services = await servicesCol.find({ published: true }).sort({ sortOrder: 1 }).toArray();

    const formatted = services.map((s) => ({
      ...s,
      _id: String(s._id),
      id: String(s._id),
    }));

    setCached(cacheKey, formatted);
    return sendSuccess(res, formatted);
  } catch (err) {
    next(err);
  }
}

export async function listProcessSteps(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

    const cacheKey = "process_steps";
    const cached = getCached<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const processCol = await getCollection<ProcessStepDoc>("processSteps");
    const steps = await processCol.find({ published: true }).sort({ sortOrder: 1 }).toArray();

    setCached(cacheKey, steps);
    return sendSuccess(res, steps);
  } catch (err) {
    next(err);
  }
}

export async function listTestimonials(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

    const cacheKey = "testimonials_list";
    const cached = getCached<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const testimonialsCol = await getCollection<TestimonialDoc>("testimonials");
    const testimonials = await testimonialsCol.find({ approved: true }).sort({ sortOrder: 1 }).toArray();

    setCached(cacheKey, testimonials);
    return sendSuccess(res, testimonials);
  } catch (err) {
    next(err);
  }
}

export async function listMaterials(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

    const cacheKey = "materials_list";
    const cached = getCached<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const materialsCol = await getCollection<MaterialDoc>("materials");
    const materials = await materialsCol.find({}).sort({ category: 1, name: 1 }).toArray();

    setCached(cacheKey, materials);
    return sendSuccess(res, materials);
  } catch (err) {
    next(err);
  }
}

export async function listJournalPosts(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

    const { tag } = req.query;
    const cacheKey = `journal_${tag || "all"}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const journalCol = await getCollection<JournalPostDoc>("journalPosts");
    const query: Record<string, any> = {};
    if (tag && typeof tag === "string") {
      query.tags = tag;
    }
    const posts = await journalCol.find(query).sort({ publishedAt: -1 }).toArray();

    setCached(cacheKey, posts);
    return sendSuccess(res, posts);
  } catch (err) {
    next(err);
  }
}

export async function getJournalPost(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");

    const { slug } = req.params;
    const cacheKey = `journal_post_${slug}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const journalCol = await getCollection<JournalPostDoc>("journalPosts");
    const post = await journalCol.findOne({ slug });
    if (!post) {
      return sendError(res, "Post not found", 404, "NOT_FOUND");
    }

    setCached(cacheKey, post);
    return sendSuccess(res, post);
  } catch (err) {
    next(err);
  }
}

export async function createEnquiry(req: Request, res: Response, next: NextFunction) {
  try {
    const rawBody = req.body?.data && typeof req.body.data === "object" ? req.body.data : req.body;
    const parsed = enquirySchema.parse(rawBody);
    const enquiryCol = await getCollection<EnquiryDoc>("enquiries");

    let finalEmail = parsed.email || "";
    let finalPhone = parsed.phone || "";
    if (parsed.contact) {
      if (parsed.contact.includes("@")) {
        if (!finalEmail) finalEmail = parsed.contact;
      } else {
        if (!finalPhone) finalPhone = parsed.contact;
      }
    }

    const briefText = (parsed.message || parsed.notes || "").trim();
    const cityOrLocation = (parsed.city || "").trim() || null;

    const doc: EnquiryDoc = {
      name: parsed.name,
      email: finalEmail || "not-provided@client.com",
      phone: finalPhone || (parsed.contact && !parsed.contact.includes("@") ? parsed.contact : "Not provided"),
      contact: parsed.contact || (finalPhone || finalEmail),
      city: cityOrLocation,
      preferredLocation: cityOrLocation,
      spaceType: parsed.spaceType || parsed.projectType || null,
      scope: parsed.scope || null,
      budgetBand: parsed.budgetBand || null,
      estimatedTimeline: parsed.estimatedTimeline || null,
      notes: parsed.notes || (cityOrLocation ? `[Location: ${cityOrLocation}] ${briefText}`.trim() : briefText || null),
      message: briefText || null,
      status: "new",
      source: "website_brief_form",
      userId: (req as any).user?.userId || null,
      userEmail: (req as any).user?.email || null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const result = await enquiryCol.insertOne(doc);
    return sendSuccess(res, { id: String(result.insertedId), ...doc }, "Enquiry submitted successfully.", 201);
  } catch (err) {
    next(err);
  }
}

function escapePublicRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function listPublicMedia(req: Request, res: Response, next: NextFunction) {
  try {
    res.setHeader("Cache-Control", "public, s-maxage=30, stale-while-revalidate=120");

    const { category, categoryId, tag, search, mediaType, sortBy = "default", page = "1", limit = "12" } = req.query;
    const cacheKey = `public_media_${categoryId || ""}_${category || ""}_${tag || ""}_${search || ""}_${mediaType || ""}_${sortBy}_${page}_${limit}`;
    const cached = getCached<any>(cacheKey);
    if (cached) {
      return sendSuccess(res, cached);
    }

    const mediaCol = await getCollection<MediaDoc>("media");

    const andConditions: Record<string, any>[] = [
      { visibility: { $in: ["website", "client_only"] } },
      { isDeleted: { $ne: true } },
    ];

    const rawCategoryId = typeof categoryId === "string" ? categoryId.trim() : "";
    const rawCategory = typeof category === "string" ? category.trim() : "";

    if ((rawCategoryId && rawCategoryId.toLowerCase() !== "all") || (rawCategory && rawCategory.toLowerCase() !== "all")) {
      const catLower = rawCategory.toLowerCase();
      if (catLower === "videos" || catLower === "video") {
        andConditions.push({
          $or: [
            { category: { $regex: /^videos?$/i } },
            { mediaType: "video" },
            { mimeType: { $regex: /^video\//i } },
          ],
        });
      } else {
        const canonical = await resolveCanonicalCategory({
          categoryId: rawCategoryId || undefined,
          category: rawCategory || undefined,
        }).catch(() => null);

        const catOr: Record<string, any>[] = [];
        if (canonical) {
          catOr.push({ categoryId: canonical.categoryId });
          catOr.push({ categorySlug: canonical.categorySlug });
          catOr.push({ category: { $regex: `^\\s*${escapePublicRegex(canonical.categoryName)}\\s*$`, $options: "i" } });
        }
        if (rawCategoryId) {
          catOr.push({ categoryId: rawCategoryId });
        }
        if (rawCategory) {
          const rawSlug = normalizeCategorySlug(rawCategory);
          catOr.push({ category: { $regex: `^\\s*${escapePublicRegex(rawCategory)}\\s*$`, $options: "i" } });
          if (rawSlug) {
            catOr.push({ categorySlug: rawSlug });
          }
        }
        if (catOr.length > 0) {
          andConditions.push({ $or: catOr });
        }
      }
    }

    if (typeof mediaType === "string" && (mediaType === "image" || mediaType === "video")) {
      if (mediaType === "video") {
        andConditions.push({ $or: [{ mediaType: "video" }, { mimeType: { $regex: /^video\//i } }] });
      } else {
        andConditions.push({ mediaType: { $ne: "video" } });
      }
    }

    if (tag && typeof tag === "string" && tag.toLowerCase() !== "all") {
      andConditions.push({ tags: tag });
    }

    if (search && typeof search === "string" && search.trim()) {
      const s = search.trim();
      const sRegex = escapePublicRegex(s);
      const managedCatsResult = await getManagedMediaCategories().catch(() => null);
      const managedCats = Array.isArray(managedCatsResult?.categories) ? managedCatsResult.categories : [];
      const rx = new RegExp(sRegex, "i");
      const matchingCatIds = managedCats
        .filter((c) => rx.test(c.name || "") || rx.test(c.label || "") || rx.test(c.slug || ""))
        .map((c) => c.id)
        .filter(Boolean);

      const searchOr: Record<string, any>[] = [
        { title: { $regex: sRegex, $options: "i" } },
        { caption: { $regex: sRegex, $options: "i" } },
        { alt: { $regex: sRegex, $options: "i" } },
        { category: { $regex: sRegex, $options: "i" } },
        { categorySlug: { $regex: sRegex, $options: "i" } },
        { projectTitle: { $regex: sRegex, $options: "i" } },
        { tags: { $regex: sRegex, $options: "i" } },
        { fileName: { $regex: sRegex, $options: "i" } },
        { originalName: { $regex: sRegex, $options: "i" } },
      ];
      if (matchingCatIds.length > 0) {
        searchOr.push({ categoryId: { $in: matchingCatIds } });
      }
      andConditions.push({ $or: searchOr });
    }

    const query: Record<string, any> =
      andConditions.length === 1 ? andConditions[0]! : { $and: andConditions };

    const sortSpec: Record<string, 1 | -1> =
      sortBy === "newest"
        ? { createdAt: -1 }
        : sortBy === "title"
          ? { title: 1, createdAt: -1 }
          : sortBy === "project"
            ? { projectTitle: 1, createdAt: -1 }
            : { homepageOrder: 1, sortOrder: 1, createdAt: -1 };

    const allItems = await mediaCol
      .find(query)
      .project({
        _id: 1,
        driveFileId: 1,
        fileName: 1,
        mediaType: 1,
        mimeType: 1,
        driveUrl: 1,
        url: 1,
        thumbnailUrl: 1,
        title: 1,
        caption: 1,
        alt: 1,
        category: 1,
        categoryId: 1,
        categorySlug: 1,
        projectId: 1,
        projectTitle: 1,
        tags: 1,
        homepageOrder: 1,
        sortOrder: 1,
        createdAt: 1,
      })
      .sort(sortSpec)
      .toArray();

    const seenIds = new Set<string>();
    const seenFileNames = new Set<string>();
    const seenUrls = new Set<string>();
    const uniqueItems: any[] = [];

    for (const m of allItems) {
      const driveId = (m.driveFileId || String(m._id) || "").trim();
      const fn = (m.fileName || "").trim().toLowerCase();
      const u = (m.driveUrl || (m as any).url || "").trim();

      if (driveId && seenIds.has(driveId)) continue;
      if (fn && seenFileNames.has(fn)) continue;
      if (u && seenUrls.has(u)) continue;

      if (driveId) seenIds.add(driveId);
      if (fn) seenFileNames.add(fn);
      if (u) seenUrls.add(u);

      uniqueItems.push(m);
    }

    const totalCount = uniqueItems.length;
    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string, 10) || 12));
    const skip = (pageNum - 1) * limitNum;
    const paginatedItems = uniqueItems.slice(skip, skip + limitNum);

    const [allDocs, managedCatsData] = await Promise.all([
      mediaCol.find({ visibility: { $in: ["website", "client_only"] } } as any).project({ category: 1, tags: 1 }).toArray(),
      getManagedMediaCategories().catch(() => ({ categories: [], uncategorizedCount: 0 })),
    ]);

    const managedCatNames = managedCatsData.categories.map((c: any) => c.name).filter(Boolean);
    const allCategories = [
      "All",
      ...(managedCatNames.length > 0
        ? managedCatNames
        : Array.from(new Set(allDocs.map((d: any) => d.category).filter(Boolean)))),
    ];
    const allTags = ["All", ...Array.from(new Set(allDocs.flatMap((d: any) => d.tags || []).filter((t: string) => t && t !== "Google Drive Vault")))];

    const formattedItems = paginatedItems.map((m: any, idx: number) => {
      const cleanDriveId = m.driveFileId
        ? String(m.driveFileId).replace(/^drive_media_/, "").trim()
        : (m._id ? String(m._id).replace(/^drive_media_/, "").trim() : "");
      const isVid =
        m.mediaType === "video" ||
        (typeof m.mimeType === "string" && m.mimeType.startsWith("video/")) ||
        (typeof m.fileName === "string" && /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(m.fileName));
      return {
        id: cleanDriveId || String(m._id),
        _id: String(m._id),
        driveFileId: cleanDriveId,
        fileName: m.fileName || "",
        mediaType: isVid ? "video" : m.mediaType || "image",
        mimeType: m.mimeType || (isVid ? "video/mp4" : "image/jpeg"),
        streamUrl: isVid && cleanDriveId ? `/api/media/stream-video/${cleanDriveId}` : undefined,
        url: m.driveUrl || (cleanDriveId ? `https://lh3.googleusercontent.com/d/${cleanDriveId}=w1200-rw` : ""),
        thumbnailUrl:
          m.thumbnailUrl ||
          (cleanDriveId ? `https://lh3.googleusercontent.com/d/${cleanDriveId}=w800-rw` : m.driveUrl || ""),
        title: m.title || m.caption || m.fileName || `Architectural Work #${idx + 1}`,
        caption: m.alt || m.caption || "",
        category: m.category || (isVid ? "Videos" : "Living & Salon"),
        categoryId: m.categoryId || null,
        categorySlug: m.categorySlug || normalizeCategorySlug(m.category || (isVid ? "Videos" : "Living & Salon")),
        projectId: m.projectId || "altamount-penthouse",
        projectTitle: m.projectTitle || "The Altamount Penthouse",
        tags: m.tags || [],
        width: 1920,
        height: 1080,
      };
    });

    const payload = {
      items: formattedItems,
      total: totalCount,
      totalCount,
      totalPages: Math.ceil(totalCount / limitNum),
      currentPage: pageNum,
      pageSize: limitNum,
      hasNextPage: pageNum * limitNum < totalCount,
      hasPrevPage: pageNum > 1,
      allCategories,
      allTags,
      totalDriveAssets: totalCount,
    };

    setCached(cacheKey, payload);
    return sendSuccess(res, payload);
  } catch (err) {
    next(err);
  }
}

// Aliases for route bindings
export const listJournal = listJournalPosts;
export const submitEnquiry = createEnquiry;
export const getPublicGallery = listPublicMedia;
