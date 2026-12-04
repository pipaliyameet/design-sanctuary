import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Globe,
  Eye,
  Sliders,
  Check,
  Save,
  Send,
  ExternalLink,
  Image as ImageIcon,
  Sparkles,
  ArrowRight,
  Plus,
  Trash2,
  Film,
  Pencil,
  ChevronRight,
  Layers,
  Phone,
  Mail,
  MapPin,
  Clock,
  ShieldCheck,
  ClipboardCheck,
  BadgePercent,
  CheckCircle2,
} from "lucide-react";
import { cmsService } from "@/services/cms.service";
import { publicService } from "@/services/public.service";
import { broadcastCmsUpdate, useCmsLiveSync } from "@/lib/cms-live-sync";
import { AppShell, PageTitle } from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { DriveImage } from "@/components/site/DriveImage";
import { MediaPickerModal } from "@/components/studio/MediaPickerModal";
import { DriveReelPickerModal, type SelectedReelData } from "@/components/studio/DriveReelPickerModal";
import { ArchitecturalFilmsSection } from "@/components/site/ArchitecturalFilmsSection";
import {
  ARCHITECTURAL_FILMS,
  type DriveVideo,
} from "@/lib/google-drive-videos";
import {
  DEFAULT_HERO_SLIDES,
  DEFAULT_OFFERINGS,
  DEFAULT_DESIGN_IDEAS,
  DEFAULT_DELIVERED_HOMES,
  DEFAULT_GUARANTEES,
  DEFAULT_PROCESS_STEPS,
  DEFAULT_ARTICLES,
  type HeroSlide,
  type OfferingItem,
  type DesignIdeasConfig,
  type DeliveredHomeItem,
  type GuaranteeItem,
  type ProcessStepHomeItem,
  type ArticleItem,
} from "@/lib/homepage-content";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/studio/website/")({
  component: CustomerHomepageControllerPage,
  head: () => ({
    meta: [
      { title: "Customer Homepage Control Center — Right Angle Design Studio" },
      {
        name: "description",
        content:
          "Manage all customer-facing homepage sections: hero multi-slide carousel, offerings, architectural films, design ideas bento, delivered homes gallery, guarantees, and consultation.",
      },
    ],
  }),
});

function CustomerHomepageControllerPage() {
  const queryClient = useQueryClient();
  useCmsLiveSync();

  // Mode: Visual Section Manager vs Customer Live Preview
  const [editMode, setEditMode] = useState<boolean>(true);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [activeSectionTab, setActiveSectionTab] = useState<string>("all");

  // Fetch Current Saved Homepage Config
  const { data: homeData, refetch } = useQuery({
    queryKey: ["cms", "homepage-config"],
    queryFn: () => cmsService.getHomepageConfig(),
  });

  // Local Editable States initialized from CMS or Defaults
  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>(DEFAULT_HERO_SLIDES);
  const [offerings, setOfferings] = useState<OfferingItem[]>(DEFAULT_OFFERINGS);
  const [designIdeas, setDesignIdeas] = useState<DesignIdeasConfig>(DEFAULT_DESIGN_IDEAS);
  const [deliveredHomes, setDeliveredHomes] = useState<DeliveredHomeItem[]>(DEFAULT_DELIVERED_HOMES);
  const [guarantees, setGuarantees] = useState<GuaranteeItem[]>(DEFAULT_GUARANTEES);
  const [processSteps, setProcessSteps] = useState<ProcessStepHomeItem[]>(DEFAULT_PROCESS_STEPS);
  const [articles, setArticles] = useState<ArticleItem[]>(DEFAULT_ARTICLES);
  const [films, setFilms] = useState<DriveVideo[]>(ARCHITECTURAL_FILMS);
  const [consultation, setConsultation] = useState({
    heading: "Ready to begin your architectural sanctuary?",
    phone: "+91 95375 86804",
    email: "rightangle011@gmail.com",
    ctaText: "Book Free Consultation",
  });

  // Sync state once server data arrives
  useEffect(() => {
    if (homeData) {
      if (Array.isArray(homeData.heroSlides) && homeData.heroSlides.length > 0) {
        setHeroSlides(homeData.heroSlides);
      }
      if (Array.isArray(homeData.offerings) && homeData.offerings.length > 0) {
        setOfferings(homeData.offerings);
      }
      if (homeData.designIdeas && typeof homeData.designIdeas === "object") {
        setDesignIdeas({ ...DEFAULT_DESIGN_IDEAS, ...homeData.designIdeas });
      }
      if (Array.isArray(homeData.deliveredHomes) && homeData.deliveredHomes.length > 0) {
        setDeliveredHomes(homeData.deliveredHomes);
      }
      if (Array.isArray(homeData.guarantees) && homeData.guarantees.length > 0) {
        setGuarantees(homeData.guarantees);
      }
      if (Array.isArray(homeData.processStepsList) && homeData.processStepsList.length > 0) {
        setProcessSteps(homeData.processStepsList);
      }
      if (Array.isArray(homeData.articles) && homeData.articles.length > 0) {
        setArticles(homeData.articles);
      }
      if (Array.isArray(homeData.architecturalFilms) && homeData.architecturalFilms.length > 0) {
        setFilms(homeData.architecturalFilms);
      }
      if (homeData.consultationHeading || homeData.consultationPhone) {
        setConsultation({
          heading: homeData.consultationHeading || "Ready to begin your architectural sanctuary?",
          phone: homeData.consultationPhone || "+91 95375 86804",
          email: homeData.consultationEmail || "rightangle011@gmail.com",
          ctaText: homeData.consultationCtaText || "Book Free Consultation",
        });
      }
    }
  }, [homeData]);

  // Media Picker Dialog State
  const [mediaPickerOpen, setMediaPickerOpen] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<{
    type: "hero" | "offering" | "designIdea" | "delivered" | "article";
    index?: number;
    roomKey?: keyof DesignIdeasConfig;
  } | null>(null);

  // Reel Picker Dialog State
  const [reelPickerOpen, setReelPickerOpen] = useState(false);
  const [editingFilmIdx, setEditingFilmIdx] = useState<number | null>(null);

  // Edit Modals State
  const [editingHeroIdx, setEditingHeroIdx] = useState<number | null>(null);
  const [heroForm, setHeroForm] = useState<HeroSlide | null>(null);

  const [editingOfferingIdx, setEditingOfferingIdx] = useState<number | null>(null);
  const [offeringForm, setOfferingForm] = useState<OfferingItem | null>(null);

  const [editingRoomKey, setEditingRoomKey] = useState<keyof DesignIdeasConfig | null>(null);
  const [roomForm, setRoomForm] = useState<{ title: string; badge: string; image: string; caption: string } | null>(null);

  const [editingDeliveredIdx, setEditingDeliveredIdx] = useState<number | null>(null);
  const [deliveredForm, setDeliveredForm] = useState<DeliveredHomeItem | null>(null);

  const [editingGuaranteeIdx, setEditingGuaranteeIdx] = useState<number | null>(null);
  const [guaranteeForm, setGuaranteeForm] = useState<GuaranteeItem | null>(null);

  const [editingProcessIdx, setEditingProcessIdx] = useState<number | null>(null);
  const [processForm, setProcessForm] = useState<ProcessStepHomeItem | null>(null);

  const [editingArticleIdx, setEditingArticleIdx] = useState<number | null>(null);
  const [articleForm, setArticleForm] = useState<ArticleItem | null>(null);

  const [consultationModalOpen, setConsultationModalOpen] = useState(false);
  const [consultationForm, setConsultationForm] = useState(consultation);

  // Publish Mutation
  const publishMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        heroImage: heroSlides[0]?.image,
        heroSlides,
        offerings,
        designIdeas,
        deliveredHomes,
        guarantees,
        processStepsList: processSteps,
        articles,
        architecturalFilms: films,
        consultationHeading: consultation.heading,
        consultationPhone: consultation.phone,
        consultationEmail: consultation.email,
        consultationCtaText: consultation.ctaText,
      };
      return cmsService.updateHomepageConfig(payload);
    },
    onSuccess: () => {
      setHasUnsavedChanges(false);
      toast.success("Homepage published live!", {
        description: "All customer-facing changes are immediately active on the live website.",
      });
      queryClient.invalidateQueries({ queryKey: ["cms", "homepage-config"] });
      queryClient.invalidateQueries({ queryKey: ["home-content"] });
      queryClient.invalidateQueries({ queryKey: ["site-settings"] });
      queryClient.invalidateQueries({ queryKey: ["public-settings"] });
      broadcastCmsUpdate({ type: "homepage" });
      refetch();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to publish homepage changes.");
    },
  });

  // Handle Photo Chosen from Drive Media Vault
  const handlePhotoSelect = (url: string) => {
    if (!mediaTarget) return;

    if (mediaTarget.type === "hero" && mediaTarget.index !== undefined) {
      const copy = [...heroSlides];
      if (copy[mediaTarget.index]) {
        copy[mediaTarget.index] = { ...copy[mediaTarget.index], image: url };
        setHeroSlides(copy);
        if (heroForm) setHeroForm({ ...heroForm, image: url });
        setHasUnsavedChanges(true);
        toast.success(`Hero slide photo updated from Drive!`);
      }
    } else if (mediaTarget.type === "offering" && mediaTarget.index !== undefined) {
      const copy = [...offerings];
      if (copy[mediaTarget.index]) {
        copy[mediaTarget.index] = { ...copy[mediaTarget.index], image: url };
        setOfferings(copy);
        if (offeringForm) setOfferingForm({ ...offeringForm, image: url });
        setHasUnsavedChanges(true);
        toast.success(`Offering card photo updated from Drive!`);
      }
    } else if (mediaTarget.type === "designIdea" && mediaTarget.roomKey) {
      const copy = { ...designIdeas };
      copy[mediaTarget.roomKey] = { ...copy[mediaTarget.roomKey], image: url };
      setDesignIdeas(copy);
      if (roomForm) setRoomForm({ ...roomForm, image: url });
      setHasUnsavedChanges(true);
      toast.success(`Design Idea photo updated from Drive!`);
    } else if (mediaTarget.type === "delivered" && mediaTarget.index !== undefined) {
      const copy = [...deliveredHomes];
      if (copy[mediaTarget.index]) {
        copy[mediaTarget.index] = { ...copy[mediaTarget.index], image: url };
        setDeliveredHomes(copy);
        if (deliveredForm) setDeliveredForm({ ...deliveredForm, image: url });
        setHasUnsavedChanges(true);
        toast.success(`Delivered home photo updated from Drive!`);
      }
    } else if (mediaTarget.type === "article" && mediaTarget.index !== undefined) {
      const copy = [...articles];
      if (copy[mediaTarget.index]) {
        copy[mediaTarget.index] = { ...copy[mediaTarget.index], image: url };
        setArticles(copy);
        if (articleForm) setArticleForm({ ...articleForm, image: url });
        setHasUnsavedChanges(true);
        toast.success(`Article photo updated from Drive!`);
      }
    }

    setMediaPickerOpen(false);
    setMediaTarget(null);
  };

  // Section Anchors for Fast Jumping
  const sections = [
    { id: "hero", label: "01. Hero Carousel" },
    { id: "offerings", label: "02. One-Stop Offerings" },
    { id: "films", label: "03. Spatial Films" },
    { id: "designIdeas", label: "04. Design Ideas (Bento)" },
    { id: "deliveredHomes", label: "05. Delivered Homes" },
    { id: "guarantees", label: "06. Studio Guarantees" },
    { id: "process", label: "07. 4-Step Journey" },
    { id: "articles", label: "08. Journal Articles" },
    { id: "consultation", label: "09. Consultation Banner" },
  ];

  return (
    <AppShell>
      <div className="space-y-6 pb-20">
        {/* Top Control Bar */}
        <PageTitle
          eyebrow="Right Angle Design Studio — Admin CMS"
          title="Customer Homepage Control Center"
          actions={
            <div className="flex flex-wrap items-center gap-3">
              {/* Toggle Mode: Section Editor vs Customer Preview */}
              <div className="flex items-center gap-2 bg-stone-100 dark:bg-stone-900 border border-border px-3 py-1.5 rounded-md">
                <span className="text-xs font-mono uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  {editMode ? <Sliders className="size-3 text-accent" /> : <Eye className="size-3 text-accent" />}
                  {editMode ? "Section Edit Mode" : "Customer Preview"}
                </span>
                <Switch
                  checked={editMode}
                  onCheckedChange={setEditMode}
                  aria-label="Toggle Visual Edit Mode"
                  className="data-[state=checked]:bg-accent cursor-pointer"
                />
              </div>

              {/* Status Badge */}
              {hasUnsavedChanges ? (
                <Badge variant="outline" className="text-amber-600 bg-amber-50 dark:bg-amber-950/40 border-amber-300">
                  Unpublished Changes
                </Badge>
              ) : (
                <Badge variant="outline" className="text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300">
                  <Check className="size-3 mr-1" /> All Live
                </Badge>
              )}

              {/* Publish Live Button */}
              <Button
                onClick={() => publishMutation.mutate()}
                disabled={publishMutation.isPending}
                size="sm"
                className="gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90 cursor-pointer font-semibold"
              >
                <Send className="size-3.5" />
                <span>{publishMutation.isPending ? "Publishing..." : "Publish Live to Website"}</span>
              </Button>

              {/* Direct Link to Live Customer Site */}
              <Button asChild size="sm" variant="outline" className="gap-1.5 text-xs">
                <Link to="/" target="_blank">
                  <ExternalLink className="size-3 text-muted-foreground" />
                  <span>View Public Site</span>
                </Link>
              </Button>
            </div>
          }
        />

        {/* Section Jump Nav */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-border text-xs scrollbar-none">
          <button
            onClick={() => setActiveSectionTab("all")}
            className={cn(
              "px-3 py-1.5 rounded-md font-mono transition-colors shrink-0 cursor-pointer",
              activeSectionTab === "all"
                ? "bg-accent/15 text-accent font-semibold border border-accent/30"
                : "text-muted-foreground hover:text-foreground hover:bg-muted"
            )}
          >
            All Sections
          </button>
          {sections.map((sec) => (
            <button
              key={sec.id}
              onClick={() => {
                setActiveSectionTab(sec.id);
                const el = document.getElementById(`ctrl-${sec.id}`);
                if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
              className={cn(
                "px-3 py-1.5 rounded-md font-mono transition-colors shrink-0 cursor-pointer",
                activeSectionTab === sec.id
                  ? "bg-accent/15 text-accent font-semibold border border-accent/30"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              {sec.label}
            </button>
          ))}
        </div>

        {/* =========================================================================
            VIEW MODE 1: VISUAL SECTION EDITOR CONTROLS
            ========================================================================= */}
        {editMode ? (
          <div className="space-y-10">
            {/* -------------------------------------------------------------------
                SECTION 01: HERO MULTI-SLIDE CAROUSEL
                ------------------------------------------------------------------- */}
            <div id="ctrl-hero" className="rounded-xl border border-border bg-card p-4 sm:p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-accent" />
                    <span className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                      Section 01 · Primary Header
                    </span>
                  </div>
                  <h2 className="text-xl font-display font-light text-foreground mt-0.5">
                    Hero Multi-Slide Carousel ({heroSlides.length} Slides)
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Auto-advancing 5-second cinematic carousel with high-resolution Google Drive showcase photography.
                  </p>
                </div>
              </div>

              {/* 4 Slides Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {heroSlides.map((slide, idx) => (
                  <div
                    key={slide.id || idx}
                    className="border border-border rounded-lg overflow-hidden bg-background flex flex-col justify-between group hover:border-accent transition-all"
                  >
                    <div>
                      {/* Image Preview */}
                      <div className="relative aspect-[16/10] bg-stone overflow-hidden">
                        <DriveImage
                          src={slide.image}
                          alt={slide.titleHighlight}
                          className="size-full object-cover group-hover:scale-105 transition-transform duration-500"
                          wrapperClassName="size-full"
                        />
                        <div className="absolute top-2 left-2 bg-black/70 backdrop-blur-xs text-white text-[10px] font-mono px-2 py-0.5 rounded">
                          Slide 0{idx + 1}
                        </div>
                      </div>

                      {/* Content Details */}
                      <div className="p-3.5 space-y-1.5">
                        <p className="text-[10px] font-mono uppercase tracking-wider text-accent font-medium truncate">
                          {slide.eyebrow}
                        </p>
                        <h4 className="text-sm font-display font-normal text-foreground leading-snug line-clamp-2">
                          {slide.titleLine1} <span className="text-amber-500 italic">{slide.titleHighlight}</span>
                        </h4>
                        <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                          {slide.subtitle}
                        </p>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="p-3 pt-0 flex items-center justify-between border-t border-border/50 mt-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setMediaTarget({ type: "hero", index: idx });
                          setMediaPickerOpen(true);
                        }}
                        className="h-7 text-xs gap-1 text-muted-foreground hover:bg-accent/15 hover:text-accent border border-transparent hover:border-accent/30 transition-colors cursor-pointer px-2"
                      >
                        <ImageIcon className="size-3 text-accent" />
                        <span>Drive Photo</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingHeroIdx(idx);
                          setHeroForm({ ...slide });
                        }}
                        className="h-7 text-xs gap-1 cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        <span>Edit Slide</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* -------------------------------------------------------------------
                SECTION 02: ONE-STOP SHOP OFFERINGS
                ------------------------------------------------------------------- */}
            <div id="ctrl-offerings" className="rounded-xl border border-border bg-card p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-accent" />
                    <span className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                      Section 02 · Service Pillars
                    </span>
                  </div>
                  <h2 className="text-xl font-display font-light text-foreground mt-0.5">
                    One-Stop Shop Offerings Showcase ({offerings.length} Cards)
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Modular, Full Home, Luxury, and Value interior cards displayed on the customer home.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {offerings.map((item, idx) => (
                  <div
                    key={idx}
                    className="border border-border rounded-lg overflow-hidden bg-background flex flex-col justify-between group hover:border-accent transition-all"
                  >
                    <div>
                      <div className="relative aspect-[4/3] bg-stone overflow-hidden">
                        <DriveImage
                          src={item.image}
                          alt={item.title}
                          className="size-full object-cover group-hover:scale-105 transition-transform duration-500"
                          wrapperClassName="size-full"
                        />
                        <span className="absolute top-2 left-2 bg-black/70 backdrop-blur-xs text-white text-[9px] font-mono uppercase tracking-wider px-2 py-0.5 rounded">
                          {item.tag}
                        </span>
                      </div>

                      <div className="p-3.5 space-y-1">
                        <h4 className="text-sm font-display font-medium text-foreground">{item.title}</h4>
                        <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{item.subtitle}</p>
                        <p className="text-[11px] font-mono text-accent truncate pt-1">{item.link}</p>
                      </div>
                    </div>

                    <div className="p-3 pt-0 flex items-center justify-between border-t border-border/50 mt-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setMediaTarget({ type: "offering", index: idx });
                          setMediaPickerOpen(true);
                        }}
                        className="h-7 text-xs gap-1 text-muted-foreground hover:bg-accent/15 hover:text-accent border border-transparent hover:border-accent/30 transition-colors cursor-pointer px-2"
                      >
                        <ImageIcon className="size-3 text-accent" />
                        <span>Drive Photo</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingOfferingIdx(idx);
                          setOfferingForm({ ...item });
                        }}
                        className="h-7 text-xs gap-1 cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        <span>Edit</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* -------------------------------------------------------------------
                SECTION 03: ARCHITECTURAL FILMS & SPATIAL MOTION STUDY
                ------------------------------------------------------------------- */}
            <div id="ctrl-films" className="rounded-xl border border-border bg-card p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-accent" />
                    <span className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                      Section 03 · Motion Studio
                    </span>
                  </div>
                  <h2 className="text-xl font-display font-light text-foreground mt-0.5">
                    Architectural Films & Videos ({films.length} Films)
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Spatial motion reels from Google Drive or YouTube that showcase atmospheric interior lighting and walkthroughs.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {films.map((film, idx) => (
                  <div
                    key={idx}
                    className="border border-border rounded-lg overflow-hidden bg-background flex flex-col justify-between group hover:border-accent transition-all p-3.5 space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs font-mono text-accent">
                        <span>Film 0{idx + 1}</span>
                        <Film className="size-3.5" />
                      </div>
                      <h4 className="text-sm font-display font-medium text-foreground mt-1">{film.title}</h4>
                      <p className="text-[11px] font-mono text-muted-foreground mt-0.5 flex items-center gap-1">
                        <MapPin className="size-3 text-accent" />
                        <span>{film.location || "Mumbai HQ"}</span>
                        <span>·</span>
                        <span>{film.category}</span>
                      </p>
                      <p className="text-xs text-muted-foreground mt-2 line-clamp-2 leading-relaxed">
                        {film.description}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-border flex items-center justify-between">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingFilmIdx(idx);
                          setReelPickerOpen(true);
                        }}
                        className="h-7 text-xs gap-1 cursor-pointer w-full"
                      >
                        <Film className="size-3 text-accent" />
                        <span>Select Drive Reel</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* -------------------------------------------------------------------
                SECTION 04: DESIGN IDEAS BENTO GRID
                ------------------------------------------------------------------- */}
            <div id="ctrl-designIdeas" className="rounded-xl border border-border bg-card p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-accent" />
                    <span className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                      Section 04 · Inspiration Bento Grid
                    </span>
                  </div>
                  <h2 className="text-xl font-display font-light text-foreground mt-0.5">
                    Design Ideas Spaces (6 Curated Rooms)
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Living Room, Master Bedroom, False Ceiling, Signature Lounge, Kitchen, and Wardrobe bento tiles.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {(Object.keys(designIdeas) as Array<keyof DesignIdeasConfig>).map((roomKey) => {
                  const card = designIdeas[roomKey];
                  return (
                    <div
                      key={roomKey}
                      className="border border-border rounded-lg overflow-hidden bg-background flex flex-col justify-between group hover:border-accent transition-all"
                    >
                      <div>
                        <div className="relative aspect-[16/10] bg-stone overflow-hidden">
                          <DriveImage
                            src={card.image}
                            alt={card.title}
                            className="size-full object-cover group-hover:scale-105 transition-transform duration-500"
                            wrapperClassName="size-full"
                          />
                          <span className="absolute top-2 left-2 bg-black/70 backdrop-blur-xs text-white text-[9px] font-mono uppercase tracking-wider px-2 py-0.5 rounded">
                            {card.badge}
                          </span>
                        </div>

                        <div className="p-3.5 space-y-1">
                          <h4 className="text-sm font-display font-medium text-foreground">{card.title}</h4>
                          <p className="text-xs text-muted-foreground leading-relaxed line-clamp-2">{card.caption}</p>
                        </div>
                      </div>

                      <div className="p-3 pt-0 flex items-center justify-between border-t border-border/50 mt-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setMediaTarget({ type: "designIdea", roomKey });
                            setMediaPickerOpen(true);
                          }}
                          className="h-7 text-xs gap-1 text-muted-foreground hover:bg-accent/15 hover:text-accent border border-transparent hover:border-accent/30 transition-colors cursor-pointer px-2"
                        >
                          <ImageIcon className="size-3 text-accent" />
                          <span>Drive Photo</span>
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingRoomKey(roomKey);
                            setRoomForm({ ...card });
                          }}
                          className="h-7 text-xs gap-1 cursor-pointer"
                        >
                          <Pencil className="size-3" />
                          <span>Edit</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* -------------------------------------------------------------------
                SECTION 05: DELIVERED HOMES GALLERY
                ------------------------------------------------------------------- */}
            <div id="ctrl-deliveredHomes" className="rounded-xl border border-border bg-card p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-accent" />
                    <span className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                      Section 05 · Portfolio Showcase
                    </span>
                  </div>
                  <h2 className="text-xl font-display font-light text-foreground mt-0.5">
                    Delivered Homes Gallery ({deliveredHomes.length} Showcase Homes)
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Completed penthouses, sky villas, and private residences showcased on the home page.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {deliveredHomes.map((home, idx) => (
                  <div
                    key={idx}
                    className="border border-border rounded-lg overflow-hidden bg-background flex flex-col justify-between group hover:border-accent transition-all"
                  >
                    <div>
                      <div className="relative aspect-[3/4] bg-stone overflow-hidden">
                        <DriveImage
                          src={home.image}
                          alt={home.title}
                          className="size-full object-cover group-hover:scale-105 transition-transform duration-500"
                          wrapperClassName="size-full"
                        />
                        <div className="absolute bottom-2 left-2 right-2 bg-black/75 backdrop-blur-xs text-white p-2 rounded text-xs space-y-0.5">
                          <p className="font-display font-medium text-white truncate">{home.title}</p>
                          <p className="text-[10px] font-mono text-stone-300">
                            {home.location} · {home.area}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="p-3 flex items-center justify-between border-t border-border/50">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setMediaTarget({ type: "delivered", index: idx });
                          setMediaPickerOpen(true);
                        }}
                        className="h-7 text-xs gap-1 text-muted-foreground hover:bg-accent/15 hover:text-accent border border-transparent hover:border-accent/30 transition-colors cursor-pointer px-2"
                      >
                        <ImageIcon className="size-3 text-accent" />
                        <span>Drive Photo</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingDeliveredIdx(idx);
                          setDeliveredForm({ ...home });
                        }}
                        className="h-7 text-xs gap-1 cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        <span>Edit</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* -------------------------------------------------------------------
                SECTION 06: STUDIO ADVANTAGE GUARANTEES
                ------------------------------------------------------------------- */}
            <div id="ctrl-guarantees" className="rounded-xl border border-border bg-card p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-accent" />
                    <span className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                      Section 06 · Studio Assurances
                    </span>
                  </div>
                  <h2 className="text-xl font-display font-light text-foreground mt-0.5">
                    Studio Advantage & Commitments ({guarantees.length} Pillars)
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    15+ years experience (since 2011), disciplined turnkey delivery, 154+ QA checks, and zero hidden costs.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {guarantees.map((item, idx) => (
                  <div
                    key={idx}
                    className="border border-border rounded-lg bg-background p-4 flex flex-col justify-between group hover:border-accent transition-all space-y-3"
                  >
                    <div>
                      <div className="flex items-center justify-between text-accent">
                        <span className="text-[11px] font-mono font-semibold">Advantage 0{idx + 1}</span>
                        <ShieldCheck className="size-4" />
                      </div>
                      <h4 className="text-sm font-display font-medium text-foreground mt-2">{item.title}</h4>
                      <p className="text-xs text-muted-foreground leading-relaxed mt-1">{item.description}</p>
                    </div>

                    <div className="pt-2 border-t border-border flex justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingGuaranteeIdx(idx);
                          setGuaranteeForm({ ...item });
                        }}
                        className="h-7 text-xs gap-1 cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        <span>Edit Text</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* -------------------------------------------------------------------
                SECTION 07: 4-STEP TURNKEY JOURNEY
                ------------------------------------------------------------------- */}
            <div id="ctrl-process" className="rounded-xl border border-border bg-card p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-accent" />
                    <span className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                      Section 07 · Client Journey
                    </span>
                  </div>
                  <h2 className="text-xl font-display font-light text-foreground mt-0.5">
                    Turnkey Design Journey ({processSteps.length} Steps)
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Step-by-step process: Meet Architect, 3D Walkthrough & BOQ, Off-Site CNC, and White-Glove Handover.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {processSteps.map((step, idx) => (
                  <div
                    key={idx}
                    className="border border-border rounded-lg bg-background p-4 flex flex-col justify-between group hover:border-accent transition-all space-y-3"
                  >
                    <div>
                      <div className="font-mono text-2xl font-light text-accent">{step.step}</div>
                      <h4 className="text-sm font-display font-medium text-foreground mt-1">{step.title}</h4>
                      <p className="text-xs text-muted-foreground leading-relaxed mt-1">{step.desc}</p>
                    </div>

                    <div className="pt-2 border-t border-border flex justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingProcessIdx(idx);
                          setProcessForm({ ...step });
                        }}
                        className="h-7 text-xs gap-1 cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        <span>Edit Step</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* -------------------------------------------------------------------
                SECTION 08: TRENDING ARTICLES / JOURNAL
                ------------------------------------------------------------------- */}
            <div id="ctrl-articles" className="rounded-xl border border-border bg-card p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-accent" />
                    <span className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                      Section 08 · Editorial Journal
                    </span>
                  </div>
                  <h2 className="text-xl font-display font-light text-foreground mt-0.5">
                    Trending Interior Designs & Articles ({articles.length} Articles)
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Editorial articles with photos, dates, and read times displayed in the trending section.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {articles.map((art, idx) => (
                  <div
                    key={idx}
                    className="border border-border rounded-lg overflow-hidden bg-background flex flex-col justify-between group hover:border-accent transition-all"
                  >
                    <div>
                      <div className="relative aspect-[16/10] bg-stone overflow-hidden">
                        <DriveImage
                          src={art.image}
                          alt={art.title}
                          className="size-full object-cover group-hover:scale-105 transition-transform duration-500"
                          wrapperClassName="size-full"
                        />
                      </div>

                      <div className="p-3.5 space-y-1">
                        <h4 className="text-xs font-display font-medium text-foreground line-clamp-2 leading-snug">
                          {art.title}
                        </h4>
                        <p className="text-[10px] font-mono text-muted-foreground pt-1">
                          {art.date} · {art.readTime}
                        </p>
                      </div>
                    </div>

                    <div className="p-3 pt-0 flex items-center justify-between border-t border-border/50 mt-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setMediaTarget({ type: "article", index: idx });
                          setMediaPickerOpen(true);
                        }}
                        className="h-7 text-xs gap-1 text-muted-foreground hover:bg-accent/15 hover:text-accent border border-transparent hover:border-accent/30 transition-colors cursor-pointer px-2"
                      >
                        <ImageIcon className="size-3 text-accent" />
                        <span>Drive Photo</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingArticleIdx(idx);
                          setArticleForm({ ...art });
                        }}
                        className="h-7 text-xs gap-1 cursor-pointer"
                      >
                        <Pencil className="size-3" />
                        <span>Edit</span>
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* -------------------------------------------------------------------
                SECTION 09: CONSULTATION BANNER
                ------------------------------------------------------------------- */}
            <div id="ctrl-consultation" className="rounded-xl border border-border bg-card p-6 shadow-2xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="size-2 rounded-full bg-accent" />
                    <span className="text-xs font-mono uppercase tracking-wider text-accent font-semibold">
                      Section 09 · Final CTA Banner
                    </span>
                  </div>
                  <h2 className="text-xl font-display font-light text-foreground mt-0.5">
                    Consultation & Contact Banner
                  </h2>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    The call-to-action banner at the bottom of the customer homepage.
                  </p>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setConsultationForm({ ...consultation });
                    setConsultationModalOpen(true);
                  }}
                  className="gap-1 text-xs cursor-pointer"
                >
                  <Pencil className="size-3" />
                  <span>Edit Contact Details</span>
                </Button>
              </div>

              <div className="bg-background rounded-lg p-5 border border-border grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Main Heading</p>
                  <p className="text-sm font-display font-medium text-foreground mt-1">{consultation.heading}</p>
                </div>
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Phone Contact</p>
                  <p className="text-sm font-mono text-foreground mt-1 flex items-center gap-1.5">
                    <Phone className="size-3 text-accent" />
                    <span>{consultation.phone}</span>
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground">Email Contact</p>
                  <p className="text-sm font-mono text-foreground mt-1 flex items-center gap-1.5">
                    <Mail className="size-3 text-accent" />
                    <span>{consultation.email}</span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* =========================================================================
             VIEW MODE 2: LIVE CUSTOMER HOMEPAGE PREVIEW
             ========================================================================= */
          <div className="rounded-xl border border-border overflow-hidden bg-background shadow-xl">
            <div className="bg-stone-900 text-white px-4 py-2.5 text-xs font-mono flex items-center justify-between">
              <span className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Simulated Customer View · http://localhost:8080/</span>
              </span>
              <span className="text-stone-400">Live Visual Render</span>
            </div>

            {/* Simulated Hero Section */}
            <div className="relative aspect-[16/9] min-h-[460px] bg-stone overflow-hidden flex flex-col justify-end p-8 text-center items-center">
              <DriveImage
                src={heroSlides[0]?.image}
                alt="Preview Hero"
                className="absolute inset-0 size-full object-cover brightness-[0.92]"
                wrapperClassName="size-full"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
              <div className="relative z-10 max-w-3xl space-y-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-white/80 bg-black/60 px-3 py-1 rounded">
                  {heroSlides[0]?.eyebrow}
                </span>
                <h1 className="font-display text-3xl sm:text-5xl text-white font-light">
                  {heroSlides[0]?.titleLine1}{" "}
                  <span className="italic text-amber-200">{heroSlides[0]?.titleHighlight}</span>
                </h1>
                <p className="text-xs sm:text-sm text-stone-300 font-light max-w-xl mx-auto">
                  {heroSlides[0]?.subtitle}
                </p>
                <div className="pt-2">
                  <span className="inline-block bg-white text-stone-900 px-6 py-2.5 rounded-full text-xs font-bold uppercase tracking-wider">
                    {heroSlides[0]?.ctaText}
                  </span>
                </div>
              </div>
            </div>

            {/* Simulated Offerings Section */}
            <div className="p-8 bg-[#FBF9F6] dark:bg-card/40 border-t border-border">
              <div className="text-center max-w-2xl mx-auto mb-6">
                <p className="text-[10px] font-mono tracking-widest uppercase text-accent font-semibold">
                  YOUR HOME, ENDLESS POSSIBILITIES
                </p>
                <h3 className="font-display text-2xl text-foreground font-light mt-1">
                  Design your home or upgrade <span className="italic text-accent">one space</span> at a time
                </h3>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {offerings.map((item, idx) => (
                  <div key={idx} className="bg-white dark:bg-card rounded-xl overflow-hidden border border-border shadow-xs">
                    <div className="aspect-[4/3] bg-stone">
                      <DriveImage src={item.image} alt={item.title} className="size-full object-cover" />
                    </div>
                    <div className="p-3">
                      <p className="font-display text-sm font-medium text-foreground">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-1">{item.subtitle}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Simulated Films Section */}
            <div className="p-8 bg-background border-t border-border">
              <ArchitecturalFilmsSection films={films} />
            </div>

            {/* Simulated Bento Ideas */}
            <div className="p-8 bg-[#FBF9F6] dark:bg-card/40 border-t border-border">
              <div className="text-center max-w-2xl mx-auto mb-6">
                <p className="text-[10px] font-mono tracking-widest uppercase text-accent font-semibold">DESIGN IDEAS</p>
                <h3 className="font-display text-2xl text-foreground font-light mt-1">
                  Inspiration for home interior <span className="italic text-accent">designs</span>
                </h3>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                {(Object.keys(designIdeas) as Array<keyof DesignIdeasConfig>).map((key) => (
                  <div key={key} className="rounded-lg overflow-hidden border border-border bg-stone relative aspect-[16/10]">
                    <DriveImage src={designIdeas[key].image} alt={designIdeas[key].title} className="size-full object-cover" />
                    <span className="absolute bottom-2 left-2 bg-black/75 text-white text-[9px] font-mono uppercase px-2 py-0.5 rounded">
                      {designIdeas[key].badge}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            MODALS FOR EDITING INDIVIDUAL ITEMS
            ========================================================================= */}

        {/* 1. Hero Slide Editor Dialog */}
        <Dialog open={editingHeroIdx !== null} onOpenChange={(open) => !open && setEditingHeroIdx(null)}>
          <DialogContent className="max-w-lg bg-card border-border">
            <DialogHeader>
              <DialogTitle className="font-display text-lg">
                Edit Hero Slide 0{editingHeroIdx !== null ? editingHeroIdx + 1 : 1}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Modify headlines, subtitles, and CTA link for this cinematic carousel slide.
              </DialogDescription>
            </DialogHeader>

            {heroForm && (
              <div className="space-y-3.5 py-2">
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Eyebrow</label>
                  <Input
                    value={heroForm.eyebrow}
                    onChange={(e) => setHeroForm({ ...heroForm, eyebrow: e.target.value })}
                    className="mt-1 text-xs"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Title Line 1</label>
                    <Input
                      value={heroForm.titleLine1}
                      onChange={(e) => setHeroForm({ ...heroForm, titleLine1: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Title Highlight (Italic)</label>
                    <Input
                      value={heroForm.titleHighlight}
                      onChange={(e) => setHeroForm({ ...heroForm, titleHighlight: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Subtitle Description</label>
                  <Textarea
                    value={heroForm.subtitle}
                    onChange={(e) => setHeroForm({ ...heroForm, subtitle: e.target.value })}
                    rows={2}
                    className="mt-1 text-xs leading-relaxed"
                  />
                </div>

                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Photo URL</label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      value={heroForm.image}
                      onChange={(e) => setHeroForm({ ...heroForm, image: e.target.value })}
                      className="text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (editingHeroIdx !== null) {
                          setMediaTarget({ type: "hero", index: editingHeroIdx });
                          setMediaPickerOpen(true);
                        }
                      }}
                      className="gap-1 text-xs shrink-0 cursor-pointer"
                    >
                      <ImageIcon className="size-3 text-accent" />
                      <span>Drive</span>
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">CTA Text</label>
                    <Input
                      value={heroForm.ctaText}
                      onChange={(e) => setHeroForm({ ...heroForm, ctaText: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">CTA Link</label>
                    <Input
                      value={heroForm.ctaLink}
                      onChange={(e) => setHeroForm({ ...heroForm, ctaLink: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditingHeroIdx(null)} className="cursor-pointer text-xs">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (editingHeroIdx !== null && heroForm) {
                    const copy = [...heroSlides];
                    copy[editingHeroIdx] = heroForm;
                    setHeroSlides(copy);
                    setHasUnsavedChanges(true);
                    setEditingHeroIdx(null);
                    toast.success("Hero slide updated in draft.");
                  }
                }}
                className="cursor-pointer text-xs font-semibold"
              >
                Save Slide
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 2. Offering Card Editor Dialog */}
        <Dialog open={editingOfferingIdx !== null} onOpenChange={(open) => !open && setEditingOfferingIdx(null)}>
          <DialogContent className="max-w-md bg-card border-border">
            <DialogHeader>
              <DialogTitle className="font-display text-lg">Edit Offering Card</DialogTitle>
              <DialogDescription className="text-xs">
                Update card title, subtitle, tag, and destination link.
              </DialogDescription>
            </DialogHeader>

            {offeringForm && (
              <div className="space-y-3 py-2">
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Card Title</label>
                  <Input
                    value={offeringForm.title}
                    onChange={(e) => setOfferingForm({ ...offeringForm, title: e.target.value })}
                    className="mt-1 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Subtitle</label>
                  <Input
                    value={offeringForm.subtitle}
                    onChange={(e) => setOfferingForm({ ...offeringForm, subtitle: e.target.value })}
                    className="mt-1 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Tag Badge</label>
                    <Input
                      value={offeringForm.tag}
                      onChange={(e) => setOfferingForm({ ...offeringForm, tag: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Link</label>
                    <Input
                      value={offeringForm.link}
                      onChange={(e) => setOfferingForm({ ...offeringForm, link: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Image URL</label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      value={offeringForm.image}
                      onChange={(e) => setOfferingForm({ ...offeringForm, image: e.target.value })}
                      className="text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (editingOfferingIdx !== null) {
                          setMediaTarget({ type: "offering", index: editingOfferingIdx });
                          setMediaPickerOpen(true);
                        }
                      }}
                      className="gap-1 text-xs shrink-0 cursor-pointer"
                    >
                      <ImageIcon className="size-3 text-accent" />
                      <span>Drive</span>
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditingOfferingIdx(null)} className="cursor-pointer text-xs">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (editingOfferingIdx !== null && offeringForm) {
                    const copy = [...offerings];
                    copy[editingOfferingIdx] = offeringForm;
                    setOfferings(copy);
                    setHasUnsavedChanges(true);
                    setEditingOfferingIdx(null);
                    toast.success("Offering card updated in draft.");
                  }
                }}
                className="cursor-pointer text-xs font-semibold"
              >
                Save Changes
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 3. Room Bento Editor Dialog */}
        <Dialog open={editingRoomKey !== null} onOpenChange={(open) => !open && setEditingRoomKey(null)}>
          <DialogContent className="max-w-md bg-card border-border">
            <DialogHeader>
              <DialogTitle className="font-display text-lg">Edit Room Bento Card</DialogTitle>
              <DialogDescription className="text-xs">
                Update room title, uppercase badge, caption, and showcase image.
              </DialogDescription>
            </DialogHeader>

            {roomForm && (
              <div className="space-y-3 py-2">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Title</label>
                    <Input
                      value={roomForm.title}
                      onChange={(e) => setRoomForm({ ...roomForm, title: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Badge Tag</label>
                    <Input
                      value={roomForm.badge}
                      onChange={(e) => setRoomForm({ ...roomForm, badge: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Caption</label>
                  <Textarea
                    value={roomForm.caption}
                    onChange={(e) => setRoomForm({ ...roomForm, caption: e.target.value })}
                    rows={2}
                    className="mt-1 text-xs"
                  />
                </div>

                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Image URL</label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      value={roomForm.image}
                      onChange={(e) => setRoomForm({ ...roomForm, image: e.target.value })}
                      className="text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (editingRoomKey) {
                          setMediaTarget({ type: "designIdea", roomKey: editingRoomKey });
                          setMediaPickerOpen(true);
                        }
                      }}
                      className="gap-1 text-xs shrink-0 cursor-pointer"
                    >
                      <ImageIcon className="size-3 text-accent" />
                      <span>Drive</span>
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditingRoomKey(null)} className="cursor-pointer text-xs">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (editingRoomKey && roomForm) {
                    const copy = { ...designIdeas };
                    copy[editingRoomKey] = roomForm;
                    setDesignIdeas(copy);
                    setHasUnsavedChanges(true);
                    setEditingRoomKey(null);
                    toast.success("Design Idea space updated in draft.");
                  }
                }}
                className="cursor-pointer text-xs font-semibold"
              >
                Save Space
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 4. Delivered Home Editor Dialog */}
        <Dialog open={editingDeliveredIdx !== null} onOpenChange={(open) => !open && setEditingDeliveredIdx(null)}>
          <DialogContent className="max-w-md bg-card border-border">
            <DialogHeader>
              <DialogTitle className="font-display text-lg">Edit Delivered Home</DialogTitle>
              <DialogDescription className="text-xs">
                Update project title, city location, square footage, and showcase photo.
              </DialogDescription>
            </DialogHeader>

            {deliveredForm && (
              <div className="space-y-3 py-2">
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Home Title</label>
                  <Input
                    value={deliveredForm.title}
                    onChange={(e) => setDeliveredForm({ ...deliveredForm, title: e.target.value })}
                    className="mt-1 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Location / City</label>
                    <Input
                      value={deliveredForm.location}
                      onChange={(e) => setDeliveredForm({ ...deliveredForm, location: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Area (sq ft)</label>
                    <Input
                      value={deliveredForm.area}
                      onChange={(e) => setDeliveredForm({ ...deliveredForm, area: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Image URL</label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      value={deliveredForm.image}
                      onChange={(e) => setDeliveredForm({ ...deliveredForm, image: e.target.value })}
                      className="text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (editingDeliveredIdx !== null) {
                          setMediaTarget({ type: "delivered", index: editingDeliveredIdx });
                          setMediaPickerOpen(true);
                        }
                      }}
                      className="gap-1 text-xs shrink-0 cursor-pointer"
                    >
                      <ImageIcon className="size-3 text-accent" />
                      <span>Drive</span>
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditingDeliveredIdx(null)} className="cursor-pointer text-xs">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (editingDeliveredIdx !== null && deliveredForm) {
                    const copy = [...deliveredHomes];
                    copy[editingDeliveredIdx] = deliveredForm;
                    setDeliveredHomes(copy);
                    setHasUnsavedChanges(true);
                    setEditingDeliveredIdx(null);
                    toast.success("Delivered home updated in draft.");
                  }
                }}
                className="cursor-pointer text-xs font-semibold"
              >
                Save Home
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 5. Guarantee Text Editor Dialog */}
        <Dialog open={editingGuaranteeIdx !== null} onOpenChange={(open) => !open && setEditingGuaranteeIdx(null)}>
          <DialogContent className="max-w-md bg-card border-border">
            <DialogHeader>
              <DialogTitle className="font-display text-lg">Edit Studio Pillar</DialogTitle>
              <DialogDescription className="text-xs">
                Update studio advantage title and description.
              </DialogDescription>
            </DialogHeader>

            {guaranteeForm && (
              <div className="space-y-3 py-2">
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Title</label>
                  <Input
                    value={guaranteeForm.title}
                    onChange={(e) => setGuaranteeForm({ ...guaranteeForm, title: e.target.value })}
                    className="mt-1 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Description</label>
                  <Textarea
                    value={guaranteeForm.description}
                    onChange={(e) => setGuaranteeForm({ ...guaranteeForm, description: e.target.value })}
                    rows={3}
                    className="mt-1 text-xs leading-relaxed"
                  />
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditingGuaranteeIdx(null)} className="cursor-pointer text-xs">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (editingGuaranteeIdx !== null && guaranteeForm) {
                    const copy = [...guarantees];
                    copy[editingGuaranteeIdx] = guaranteeForm;
                    setGuarantees(copy);
                    setHasUnsavedChanges(true);
                    setEditingGuaranteeIdx(null);
                    toast.success("Guarantee updated in draft.");
                  }
                }}
                className="cursor-pointer text-xs font-semibold"
              >
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 6. Process Step Editor Dialog */}
        <Dialog open={editingProcessIdx !== null} onOpenChange={(open) => !open && setEditingProcessIdx(null)}>
          <DialogContent className="max-w-md bg-card border-border">
            <DialogHeader>
              <DialogTitle className="font-display text-lg">Edit Journey Step</DialogTitle>
              <DialogDescription className="text-xs">
                Update step number, title, and descriptive walkthrough text.
              </DialogDescription>
            </DialogHeader>

            {processForm && (
              <div className="space-y-3 py-2">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Step No.</label>
                    <Input
                      value={processForm.step}
                      onChange={(e) => setProcessForm({ ...processForm, step: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="text-xs font-mono text-muted-foreground uppercase">Step Title</label>
                    <Input
                      value={processForm.title}
                      onChange={(e) => setProcessForm({ ...processForm, title: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Description</label>
                  <Textarea
                    value={processForm.desc}
                    onChange={(e) => setProcessForm({ ...processForm, desc: e.target.value })}
                    rows={3}
                    className="mt-1 text-xs leading-relaxed"
                  />
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditingProcessIdx(null)} className="cursor-pointer text-xs">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (editingProcessIdx !== null && processForm) {
                    const copy = [...processSteps];
                    copy[editingProcessIdx] = processForm;
                    setProcessSteps(copy);
                    setHasUnsavedChanges(true);
                    setEditingProcessIdx(null);
                    toast.success("Process step updated in draft.");
                  }
                }}
                className="cursor-pointer text-xs font-semibold"
              >
                Save Step
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 7. Article Editor Dialog */}
        <Dialog open={editingArticleIdx !== null} onOpenChange={(open) => !open && setEditingArticleIdx(null)}>
          <DialogContent className="max-w-md bg-card border-border">
            <DialogHeader>
              <DialogTitle className="font-display text-lg">Edit Journal Article</DialogTitle>
              <DialogDescription className="text-xs">
                Update article headline, publish date, and read time.
              </DialogDescription>
            </DialogHeader>

            {articleForm && (
              <div className="space-y-3 py-2">
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Article Title</label>
                  <Input
                    value={articleForm.title}
                    onChange={(e) => setArticleForm({ ...articleForm, title: e.target.value })}
                    className="mt-1 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Date Label</label>
                    <Input
                      value={articleForm.date}
                      onChange={(e) => setArticleForm({ ...articleForm, date: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-mono text-muted-foreground uppercase">Read Time</label>
                    <Input
                      value={articleForm.readTime}
                      onChange={(e) => setArticleForm({ ...articleForm, readTime: e.target.value })}
                      className="mt-1 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Cover Image</label>
                  <div className="flex gap-2 mt-1">
                    <Input
                      value={articleForm.image}
                      onChange={(e) => setArticleForm({ ...articleForm, image: e.target.value })}
                      className="text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (editingArticleIdx !== null) {
                          setMediaTarget({ type: "article", index: editingArticleIdx });
                          setMediaPickerOpen(true);
                        }
                      }}
                      className="gap-1 text-xs shrink-0 cursor-pointer"
                    >
                      <ImageIcon className="size-3 text-accent" />
                      <span>Drive</span>
                    </Button>
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="ghost" onClick={() => setEditingArticleIdx(null)} className="cursor-pointer text-xs">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  if (editingArticleIdx !== null && articleForm) {
                    const copy = [...articles];
                    copy[editingArticleIdx] = articleForm;
                    setArticles(copy);
                    setHasUnsavedChanges(true);
                    setEditingArticleIdx(null);
                    toast.success("Article updated in draft.");
                  }
                }}
                className="cursor-pointer text-xs font-semibold"
              >
                Save
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* 8. Consultation Banner Editor Dialog */}
        <Dialog open={consultationModalOpen} onOpenChange={setConsultationModalOpen}>
          <DialogContent className="max-w-md bg-card border-border">
            <DialogHeader>
              <DialogTitle className="font-display text-lg">Edit Consultation Banner</DialogTitle>
              <DialogDescription className="text-xs">
                Update main call-to-action headline, studio phone, email, and button text.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2">
              <div>
                <label className="text-xs font-mono text-muted-foreground uppercase">Main Heading</label>
                <Input
                  value={consultationForm.heading}
                  onChange={(e) => setConsultationForm({ ...consultationForm, heading: e.target.value })}
                  className="mt-1 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Phone</label>
                  <Input
                    value={consultationForm.phone}
                    onChange={(e) => setConsultationForm({ ...consultationForm, phone: e.target.value })}
                    className="mt-1 text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs font-mono text-muted-foreground uppercase">Email</label>
                  <Input
                    value={consultationForm.email}
                    onChange={(e) => setConsultationForm({ ...consultationForm, email: e.target.value })}
                    className="mt-1 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs font-mono text-muted-foreground uppercase">Button Text</label>
                <Input
                  value={consultationForm.ctaText}
                  onChange={(e) => setConsultationForm({ ...consultationForm, ctaText: e.target.value })}
                  className="mt-1 text-xs"
                />
              </div>
            </div>

            <DialogFooter>
              <Button variant="ghost" onClick={() => setConsultationModalOpen(false)} className="cursor-pointer text-xs">
                Cancel
              </Button>
              <Button
                onClick={() => {
                  setConsultation(consultationForm);
                  setHasUnsavedChanges(true);
                  setConsultationModalOpen(false);
                  toast.success("Consultation banner details updated in draft.");
                }}
                className="cursor-pointer text-xs font-semibold"
              >
                Save Details
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Global Google Drive Media Picker */}
        <MediaPickerModal
          open={mediaPickerOpen}
          onOpenChange={setMediaPickerOpen}
          onSelectMedia={(url) => handlePhotoSelect(url)}
        />

        {/* Google Drive Reel Picker for Architectural Films */}
        <DriveReelPickerModal
          open={reelPickerOpen}
          onOpenChange={setReelPickerOpen}
          onSelectReel={(reelData: SelectedReelData) => {
            if (editingFilmIdx !== null) {
              const copy = [...films];
              if (copy[editingFilmIdx]) {
                copy[editingFilmIdx] = {
                  ...copy[editingFilmIdx],
                  title: reelData.title || copy[editingFilmIdx].title,
                  streamUrl: reelData.streamUrl || copy[editingFilmIdx].streamUrl,
                  driveFileId: reelData.driveFileId || "",
                  posterUrl: reelData.posterUrl || "",
                };
                setFilms(copy);
                setHasUnsavedChanges(true);
                toast.success("Architectural film reel assigned from Google Drive!");
              }
            }
            setReelPickerOpen(false);
            setEditingFilmIdx(null);
          }}
        />
      </div>
    </AppShell>
  );
}
