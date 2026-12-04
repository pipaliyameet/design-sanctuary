import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Check, ArrowUpRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { PublicShell } from "@/components/site/PublicShell";
import { BusinessCard3D } from "@/components/site/BusinessCard3D";
import { ShareSiteButton } from "@/components/site/ShareSiteButton";
import { GOOGLE_DRIVE_PHOTOS } from "@/lib/google-drive-photos";
import { DriveImage } from "@/components/site/DriveImage";
import { listServices, type ServiceItem } from "@/lib/public.functions";
import { publicService } from "@/services/public.service";
import { useCmsLiveSync } from "@/lib/cms-live-sync";
import { STUDIO_YEARS_EXPERIENCE } from "@/lib/homepage-content";
import { buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/services")({
  loader: async () => {
    try {
      return await listServices();
    } catch {
      return [];
    }
  },
  component: ServicesPage,
  head: () =>
    buildSeoHead({
      title: "Interior Design Services & Turnkey Execution | Right Angle Design Studio",
      ogTitle: "Studio Services — Right Angle Design Studio",
      description:
        "Comprehensive interior design disciplines by Right Angle Design Studio: architecture & interior design, landscape design, project consultancy, and turnkey projects.",
      path: "/services",
    }),
});

const DEFAULT_SERVICES: ServiceItem[] = [
  {
    _id: "architecture-interior-design",
    number: "01",
    title: "Architecture & Interior Design",
    shortDesc: "Architectural planning, interior design, space planning, and functional, aesthetically pleasing spaces tailored to each client's requirements.",
    fullDesc:
      "Comprehensive architectural planning, interior design, space planning, and functional, aesthetically pleasing spaces tailored to each client's requirements. We integrate daylight vectors, proportional flow, and material purity from measured site surveys through to comprehensive construction drawings.",
    image: GOOGLE_DRIVE_PHOTOS[0]?.url || "https://lh3.googleusercontent.com/d/1Du9bv87hjZ8ySVHnckG5lSL1xQjvxogE",
    deliverables: [
      "Architectural planning & space optimization",
      "Tailored residential & commercial interior design",
      "Comprehensive Good For Construction (GFC) drawings",
      "Circulation mapping & architectural lighting design",
    ],
    link: "/services#architecture-interior-design",
    sortOrder: 1,
  },
  {
    _id: "landscape-design",
    number: "02",
    title: "Landscape Design",
    shortDesc: "Thoughtfully designed outdoor spaces, gardens, and landscapes that complement the architecture and surrounding environment.",
    fullDesc:
      "Thoughtfully designed outdoor spaces, gardens, and landscapes that complement the architecture and surrounding environment. We harmonize organic greenery, stone hardscaping, ambient exterior illumination, and serene water features with the built structure.",
    image: GOOGLE_DRIVE_PHOTOS[1]?.url || "https://lh3.googleusercontent.com/d/18ZSfvj53ZvlAwj7l6-7la5FHHXcbadWg",
    deliverables: [
      "Custom landscape master planning & outdoor zoning",
      "Courtyard gardens & verandah integration",
      "Natural stone pathways, planters & hardscaping",
      "Exterior atmospheric illumination & irrigation planning",
    ],
    link: "/services#landscape-design",
    sortOrder: 2,
  },
  {
    _id: "project-consultancy",
    number: "03",
    title: "Project Consultancy",
    shortDesc: "Professional guidance, planning, design coordination, material selection, and project management support throughout the project lifecycle.",
    fullDesc:
      "Professional guidance, planning, design coordination, material selection, and project management support throughout the project lifecycle. We act as your expert client advocate—reviewing technical specifications, verifying quality tolerances, and maintaining budget and timeline integrity.",
    image: GOOGLE_DRIVE_PHOTOS[7]?.url || "https://lh3.googleusercontent.com/d/1gk9lNAKNKFDVkDqmVP--Ax4-C3q7aQwu",
    deliverables: [
      "Independent design coordination & technical review",
      "Quarry & mill material selection and verification",
      "MEP, structural & contractor alignment audits",
      "Budget optimization & lifecycle schedule governance",
    ],
    link: "/services#project-consultancy",
    sortOrder: 3,
  },
  {
    _id: "turnkey-projects",
    number: "04",
    title: "Turnkey Projects",
    shortDesc: "End-to-end project execution, from initial planning and design to material selection, construction, finishing, and final handover.",
    fullDesc:
      "End-to-end project execution, from initial planning and design to material selection, construction, finishing, and final handover. Single-source studio accountability with frozen milestone budgets, vetted master craftsmen, rigorous daily site supervision, and white-glove delivery.",
    image: GOOGLE_DRIVE_PHOTOS[2]?.url || "https://lh3.googleusercontent.com/d/1YXSBTgbi5JUhDBtEQzQALMB_e3PAGd8r",
    deliverables: [
      "End-to-end single-source execution & site custody",
      "Frozen Bill of Quantities (BOQ) with transparent stage milestones",
      "Master carpentry, masonry, finishes & MEP execution",
      "White-glove styling, quality QA, and defect-free handover",
    ],
    link: "/services#turnkey-projects",
    sortOrder: 4,
  },
];

function ServicesPage() {
  useCmsLiveSync();
  const {
    data: serverServices,
    isLoading: isServicesLoading,
    isError: isServicesError,
    refetch: refetchServices,
  } = useQuery({
    queryKey: ["public-services"],
    queryFn: async () => {
      const res: any = await publicService.listServices();
      return (res?.data || res || []) as ServiceItem[];
    },
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    retry: 1,
  });

  const { data: settingsData } = useQuery({
    queryKey: ["site-settings"],
    queryFn: () => publicService.getSiteSettings(),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const settings = (settingsData as any)?.data || settingsData || {};
  const services = Array.isArray(serverServices) ? serverServices : [];

  return (
    <PublicShell>
      {/* 
        ========================================================================
        PRIMARY HERO: TWO-COLUMN STUDIO PRESENTATION WITH 3D BUSINESS CARD
        ========================================================================
      */}
      <section className="relative overflow-hidden border-b border-border bg-gradient-to-b from-background via-secondary/20 to-background pt-10 pb-16 sm:pt-14 sm:pb-20 lg:pt-16 lg:pb-24">
        {/* Subtle architectural ambient backdrop */}
        <div className="absolute inset-0 pointer-events-none opacity-40">
          <div className="absolute -top-32 -left-32 w-96 h-96 rounded-full bg-orange-500/10 blur-3xl" />
          <div className="absolute top-1/2 -right-32 w-96 h-96 rounded-full bg-amber-500/10 blur-3xl" />
        </div>

        <div className="relative mx-auto max-w-[1720px] px-5 sm:px-8 lg:px-12 xl:px-16">
          <div className="grid gap-12 lg:grid-cols-12 lg:gap-14 xl:gap-20 items-center">
            {/* LEFT COLUMN: EDITORIAL DISCIPLINE INTRODUCTION */}
            <div className="lg:col-span-7 xl:col-span-7 flex flex-col justify-center space-y-6">
              {/* Eyebrow */}
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-orange-600 dark:bg-orange-500 animate-pulse" />
                <p className="text-xs uppercase tracking-[0.2em] font-semibold text-orange-700 dark:text-orange-400">
                  {settings.servicesEyebrow || "STUDIO DISCIPLINES & TURNKEY EXECUTION"}
                </p>
              </div>

              {/* Editorial Heading */}
              <h1 className="font-display text-3xl sm:text-5xl lg:text-5xl xl:text-6xl font-normal text-foreground tracking-tight leading-[1.08]">
                {settings.servicesHeading || "Design that is drawn, costed, and built with integrity."}
              </h1>

              {/* Studio Approach Description */}
              <p className="text-base sm:text-lg leading-relaxed text-foreground/85 font-normal max-w-2xl">
                {settings.servicesSubtitle ||
                  "We provide end-to-end interior architecture and turnkey execution. Every commission is engineered to eliminate contractor ambiguity through locked drawings, honest specifications, and transparent milestone delivery."}
              </p>

              {/* Core Pillars / Fast Navigation */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 max-w-xl text-xs sm:text-sm text-foreground/85">
                {services.slice(0, 4).map((s, idx) => {
                  const anchor =
                    s.link?.replace(/^#|^\/services#/, "") ||
                    s.title?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
                    `service-${idx}`;
                  return (
                    <a
                      key={s._id || idx}
                      href={`#${anchor}`}
                      className="flex items-center gap-2.5 p-2 rounded-md hover:bg-secondary/60 transition-colors group cursor-pointer"
                    >
                      <span className="size-1.5 rounded-full bg-orange-500 group-hover:scale-125 transition-transform shrink-0" />
                      <span className="font-medium group-hover:text-foreground">
                        {s.number || `0${idx + 1}`}. {s.title}
                      </span>
                    </a>
                  );
                })}
              </div>

              {/* Action CTAs & Experience Highlight */}
              <div className="pt-3 flex flex-wrap items-center gap-5 sm:gap-7">
                <Link
                  to="/contact"
                  hash="consultation"
                  className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-md bg-foreground text-background text-xs uppercase tracking-[0.14em] font-semibold hover:bg-accent hover:text-accent-foreground transition-all shadow-sm cursor-pointer active:scale-95"
                >
                  Inquire For Project <ArrowRight className="size-3.5" />
                </Link>
                <div className="inline-flex items-baseline gap-3 rounded-lg border border-accent/30 bg-accent/10 px-5 py-2.5">
                  <span className="font-display text-2xl sm:text-3xl font-bold text-accent leading-none">
                    {STUDIO_YEARS_EXPERIENCE} Yrs
                  </span>
                  <span className="text-xs sm:text-sm font-medium text-foreground tracking-wide">
                    Experience · Since 2011
                  </span>
                </div>
                <ShareSiteButton label="Share" className="py-3" />
              </div>
            </div>

            {/* RIGHT COLUMN: INTERACTIVE 3D BUSINESS CARD */}
            <div className="lg:col-span-5 xl:col-span-5 flex items-center justify-center py-4 sm:py-8 lg:py-0">
              <BusinessCard3D />
            </div>
          </div>
        </div>
      </section>

      {/* Services Catalogue with Adaptive Photo Sizing */}
      <div id="services-catalog" className="mx-auto max-w-[1720px] px-5 sm:px-8 lg:px-12 xl:px-16 py-12 space-y-14">
        {isServicesError ? (
          <div className="rounded border border-destructive/30 bg-destructive/5 py-16 text-center px-6">
            <p className="font-display text-xl text-foreground font-light">Unable to load studio services.</p>
            <p className="mt-2 text-xs text-muted-foreground">Please check your connection and try again.</p>
            <button
              type="button"
              onClick={() => refetchServices()}
              className="mt-5 rounded border border-foreground/30 px-5 py-2 text-xs uppercase tracking-widest text-foreground hover:bg-foreground hover:text-background transition-colors cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : isServicesLoading ? (
          <div className="space-y-10" aria-label="Loading services">
            {[0, 1].map((i) => (
              <div key={i} className="grid gap-10 lg:grid-cols-12 items-center">
                <div className="lg:col-span-7 aspect-[16/10] rounded bg-muted/40 animate-pulse" />
                <div className="lg:col-span-5 space-y-3">
                  <div className="h-6 w-2/3 rounded bg-muted/40 animate-pulse" />
                  <div className="h-20 w-full rounded bg-muted/30 animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : services.length === 0 ? (
          <div className="rounded border border-dashed border-border py-16 text-center bg-card/30 px-6">
            <p className="font-display text-xl text-foreground font-light">No studio services are currently published.</p>
            <p className="mt-2 text-xs text-muted-foreground">
              Please check back shortly or contact Ravi Pipaliya directly.
            </p>
          </div>
        ) : (
        services.map((service, idx) => {
          const isEven = idx % 2 === 0;
          const anchor =
            service.link?.replace(/^#|^\/services#/, "") ||
            service.title?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ||
            service._id ||
            `service-${idx}`;

          return (
            <div
              key={service._id || service.number || idx}
              id={anchor}
              className="border-b border-border/70 pb-10 scroll-mt-24"
            >
              <div className="grid gap-10 lg:grid-cols-12 items-center">
                {/* Image */}
                <div className={isEven ? "lg:col-span-7" : "lg:col-span-7 lg:order-2"}>
                  <div className="aspect-[16/10] w-full overflow-hidden bg-stone group rounded border border-border/60 shadow-sm">
                    <DriveImage
                      priority={idx === 0}
                      targetWidth={1000}
                      sizes="(max-width: 1024px) 94vw, 56vw"
                      src={service.image}
                      alt={service.title}
                      className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                      wrapperClassName="size-full"
                    />
                  </div>
                </div>

                {/* Details */}
                <div
                  className={isEven ? "lg:col-span-5 lg:pl-4" : "lg:col-span-5 lg:order-1 lg:pr-4"}
                >
                  <span className="text-xs uppercase tracking-[0.08em] text-accent font-semibold">
                    Service {service.number || `0${idx + 1}`}
                  </span>
                  <h2 className="mt-2 font-display text-3xl sm:text-4xl text-foreground font-medium">
                    {service.title}
                  </h2>
                  <p className="mt-1 text-xs sm:text-sm uppercase tracking-[0.06em] text-foreground/80 font-medium">
                    {service.shortDesc}
                  </p>

                  <p className="mt-4 text-sm sm:text-base leading-relaxed text-foreground/85 font-normal">
                    {service.fullDesc || service.shortDesc}
                  </p>

                  {/* Included Deliverables */}
                  {service.deliverables && service.deliverables.length > 0 && (
                    <div className="mt-6 border-t border-border/80 pt-6">
                      <p className="text-xs sm:text-sm uppercase tracking-[0.06em] text-foreground font-semibold mb-3">
                        What Is Included:
                      </p>
                      <ul className="space-y-2 text-xs sm:text-sm text-foreground/85 font-normal">
                        {service.deliverables.map((item, incIdx) => (
                          <li key={incIdx} className="flex items-start gap-2.5">
                            <Check className="size-3.5 text-accent shrink-0 mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* CTAs */}
                  <div className="mt-8 flex flex-wrap items-center gap-4">
                    <Link
                      to="/contact"
                      hash="consultation"
                      className="inline-flex items-center gap-2 rounded bg-foreground px-5 py-2.5 text-xs sm:text-sm uppercase tracking-[0.08em] text-background font-semibold hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer"
                    >
                      <span>Inquire For Project</span>
                      <ArrowRight className="size-3" />
                    </Link>
                    <Link
                      to="/gallery"
                      className="inline-flex items-center gap-1.5 text-xs sm:text-sm uppercase tracking-[0.08em] text-foreground hover:text-accent font-semibold transition-colors cursor-pointer"
                    >
                      <span>View Related Works</span>
                      <ArrowUpRight className="size-3" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          );
        }))}
      </div>

      {/* Philosophy Callout */}
      <section className="border-t border-border bg-card/40 py-14 sm:py-20">
        <div className="mx-auto max-w-[1720px] px-5 sm:px-8 lg:px-12 xl:px-16 text-center max-w-3xl">
          <p className="eyebrow">{settings.commitmentEyebrow || "Engagement Commitment"}</p>
          <h2 className="mt-4 font-display text-3xl sm:text-5xl font-normal text-foreground">
            {settings.commitmentHeading || "No Hidden Fees. No Ambiguity."}
          </h2>
          <p className="mt-6 text-base leading-relaxed text-foreground/85 font-normal">
            {settings.commitmentText ||
              "We work on transparent milestone fee structures tied to verifiable project stages. Before on-site construction begins, every drawing, hardware specification, and bill of quantities is locked and agreed upon."}
          </p>
          <div className="mt-8 flex justify-center gap-4">
            <Link
              to="/contact"
              className="inline-flex items-center gap-2 border border-foreground/30 px-8 py-3.5 text-sm uppercase tracking-[0.08em] text-foreground font-semibold hover:bg-foreground hover:text-background transition-colors cursor-pointer"
            >
              Start Your Project Consultation <ArrowRight className="size-3" />
            </Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
