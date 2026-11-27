import { createFileRoute, Link, useNavigate, redirect } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import {
  Heart,
  User,
  LogOut,
  FolderOpen,
  ArrowRight,
  Eye,
  SlidersHorizontal,
  Sparkles,
  Phone,
  Mail,
  ShieldCheck,
  Building2,
  Trash2,
} from "lucide-react";
import { PublicShell } from "@/components/site/PublicShell";
import { UserAvatar } from "@/components/app/UserAvatar";
import { useSession } from "@/hooks/useSession";
import { useFavorites } from "@/hooks/useFavorites";
import { logoutUser, getMySession } from "@/lib/session.functions";
import { DriveImage } from "@/components/site/DriveImage";
import { DriveVideoThumbnail } from "@/components/site/VideoPlayer";
import { isVideoMedia } from "@/lib/google-drive-photos";
import { PhotoLightboxModal } from "@/components/site/PhotoLightboxModal";
import { FavoriteButton } from "@/components/site/FavoriteButton";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { GoogleDrivePhoto } from "@/lib/google-drive-photos";

export const Route = createFileRoute("/profile")({
  ssr: false,
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    try {
      const session = await getMySession();
      if (!session || !session.email) {
        throw redirect({
          to: "/auth",
          search: {
            redirect: "/profile",
          },
        });
      }
      return { session };
    } catch (e: any) {
      if (e?.to) throw e;
      throw redirect({
        to: "/auth",
        search: {
          redirect: "/profile",
        },
      });
    }
  },
  component: ClientProfilePage,
  head: () => ({
    meta: [
      { title: "Client Profile & Saved Inspirations | Right Angle Design Studio" },
      {
        name: "description",
        content: "Curated architectural interior photographs and client project inspirations.",
      },
    ],
  }),
});

function ClientProfilePage() {
  const { data: session } = useSession();
  const { favorites, removeFavorite, count, isLoading } = useFavorites();
  const navigate = useNavigate();

  const [activeCategory, setActiveCategory] = useState<string>("All");
  const [lightboxPhoto, setLightboxPhoto] = useState<GoogleDrivePhoto | null>(null);

  const userFullName = session?.fullName || "Valued Client";
  const userEmail = session?.email || "";
  const isStaff = Boolean(session?.isStaff);

  const categories = useMemo(() => {
    const set = new Set<string>(["All"]);
    favorites.forEach((f) => {
      if (f.photo?.category) set.add(f.photo.category);
    });
    return Array.from(set);
  }, [favorites]);

  const filteredFavorites = useMemo(() => {
    if (activeCategory === "All") return favorites;
    return favorites.filter((f) => f.photo?.category === activeCategory);
  }, [favorites, activeCategory]);

  const lightboxPhotosList: GoogleDrivePhoto[] = useMemo(() => {
    return favorites.map((f, idx) => ({
      id: f.photoId,
      index: idx + 1,
      fileName: f.photo?.title || `Photo #${idx + 1}`,
      title: f.photo?.title || "Architectural Inspiration",
      caption: f.photo?.caption || "",
      category: f.photo?.category || "Living & Salon",
      projectId: f.photo?.projectCode || "RA-ARC",
      projectTitle: f.photo?.projectTitle || "Right Angle Architectural Studio",
      projectCode: f.photo?.projectCode || "RA-ARC",
      location: f.photo?.location || "India",
      url: f.photo?.url || "",
      thumbnailUrl: f.photo?.thumbnailUrl || f.photo?.url || "",
      driveViewUrl: f.photo?.driveViewUrl || "",
      tags: f.photo?.tags || ["Client Favorites"],
    }));
  }, [favorites]);

  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const handleConfirmSignOut = async () => {
    try {
      await logoutUser();
      navigate({ to: "/" });
    } catch {
      navigate({ to: "/" });
    } finally {
      setShowLogoutConfirm(false);
    }
  };

  return (
    <PublicShell>
      <div className="min-h-screen bg-stone-50/50 dark:bg-stone-950/50 py-6 sm:py-12">
        <div className="mx-auto max-w-[1720px] px-3.5 sm:px-8 lg:px-12 xl:px-16 space-y-6 sm:space-y-8">
          
          {/* Top Client Header & Welcome Dossier */}
          <div className="rounded-xl border border-stone-200/90 dark:border-stone-800 bg-white dark:bg-stone-900 p-4 sm:p-6 lg:p-8 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-5 sm:gap-6">
              
              {/* Left: User Identity */}
              <div className="flex items-center gap-3.5 sm:gap-5 min-w-0">
                <UserAvatar
                  avatarUrl={session?.avatarUrl || (session as any)?.picture}
                  name={userFullName}
                  className="size-14 sm:size-20 bg-gradient-to-tr from-stone-900 to-amber-700 dark:from-stone-800 dark:to-amber-500 text-white font-display text-xl sm:text-3xl font-light shadow-md border-2 border-white dark:border-stone-800"
                />

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="rounded bg-accent/15 px-2.5 py-0.5 text-[10px] sm:text-xs font-mono font-medium text-accent tracking-wide uppercase">
                      Client Profile
                    </span>
                    {isStaff && (
                      <Link
                        to="/studio/media"
                        className="rounded bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 px-2.5 py-0.5 text-[10px] sm:text-xs font-medium hover:bg-accent transition-colors"
                      >
                        Studio Staff Switch →
                      </Link>
                    )}
                  </div>

                  <h1 className="text-lg sm:text-2xl lg:text-3xl font-display font-light text-foreground truncate sm:text-wrap leading-snug">
                    Welcome back, {userFullName}
                  </h1>

                  <p className="text-xs sm:text-sm text-muted-foreground flex items-center gap-1.5 font-mono min-w-0">
                    <Mail className="size-3.5 text-accent shrink-0" />
                    <span className="truncate">{userEmail}</span>
                  </p>
                </div>
              </div>

              {/* Right: Quick Action Controls */}
              <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-3 w-full md:w-auto shrink-0 pt-1 sm:pt-0">
                <Link
                  to="/gallery"
                  className="inline-flex items-center justify-center gap-1.5 sm:gap-2 rounded-md bg-stone-900 dark:bg-stone-100 px-3 sm:px-4 h-9 text-xs font-semibold text-white dark:text-stone-900 hover:bg-accent hover:text-white transition-all shadow-sm text-center"
                >
                  <FolderOpen className="size-3.5 sm:size-4 shrink-0" />
                  <span className="hidden sm:inline">Curate More in Gallery</span>
                  <span className="sm:hidden">Explore Gallery</span>
                </Link>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowLogoutConfirm(true)}
                  className="w-full sm:w-auto justify-center h-9 text-xs gap-1.5 cursor-pointer text-muted-foreground hover:text-destructive hover:bg-destructive/10 hover:border-destructive/40 active:bg-destructive/20 transition-colors"
                >
                  <LogOut className="size-3.5 shrink-0" />
                  <span>Sign Out</span>
                </Button>
              </div>
            </div>

            {/* Quick Metrics Bar */}
            <div className="mt-6 sm:mt-8 pt-5 sm:pt-6 border-t border-stone-200/80 dark:border-stone-800 grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4 text-xs">
              <div className="p-3 sm:p-3.5 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200/50 dark:border-stone-700/50 flex flex-col justify-between">
                <span className="text-muted-foreground block text-[11px] mb-1">Saved Inspirations</span>
                <span className="font-display text-2xl font-semibold text-foreground">{count}</span>
              </div>
              <div className="p-3 sm:p-3.5 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200/50 dark:border-stone-700/50 flex flex-col justify-between">
                <span className="text-muted-foreground block text-[11px] mb-1">Account Standing</span>
                <span className="font-sans text-xs sm:text-sm font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 mt-1">
                  <ShieldCheck className="size-3.5 sm:size-4 shrink-0" />
                  <span className="truncate">Active Client</span>
                </span>
              </div>
              <div className="col-span-2 sm:col-span-1 p-3 sm:p-3.5 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200/50 dark:border-stone-700/50 flex flex-row sm:flex-col justify-between items-center sm:items-start gap-2">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Architectural Consultation</span>
                  <span className="text-xs text-foreground font-medium sm:hidden">Free Discovery Session</span>
                </div>
                <Link
                  to="/contact"
                  hash="consultation"
                  className="font-sans text-xs font-semibold text-accent hover:underline flex items-center gap-1 sm:mt-1 whitespace-nowrap shrink-0"
                >
                  <span>Book Free Session</span>
                  <ArrowRight className="size-3 shrink-0" />
                </Link>
              </div>
              <div className="col-span-2 sm:col-span-1 p-3 sm:p-3.5 rounded-lg bg-stone-50 dark:bg-stone-800/50 border border-stone-200/50 dark:border-stone-700/50 flex flex-row sm:flex-col justify-between items-center sm:items-start gap-2">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Studio Assistance</span>
                  <span className="text-xs text-foreground font-medium sm:hidden">Direct Line</span>
                </div>
                <a
                  href="tel:+919537586804"
                  className="font-sans text-xs font-medium text-muted-foreground hover:text-foreground flex items-center gap-1.5 sm:mt-1 font-mono whitespace-nowrap shrink-0"
                >
                  <Phone className="size-3 text-accent shrink-0" />
                  <span>+91 95375 86804</span>
                </a>
              </div>
            </div>
          </div>

          {/* Main Content Section: Saved Favorite Photographs */}
          <div className="space-y-5 sm:space-y-6">
            
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 pb-2 border-b border-border/80">
              <div>
                <h2 className="text-lg sm:text-2xl font-display font-light text-foreground flex items-center gap-2">
                  <Heart className="size-4 sm:size-5 fill-red-500 text-red-500 shrink-0" />
                  <span>My Saved Architectural Inspirations</span>
                </h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Your curated collection of high-resolution design photographs, materials, and spatial compositions.
                </p>
              </div>

              {/* Category Filter Pills (if multiple categories present) */}
              {categories.length > 2 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5 sm:pb-0 sm:flex-wrap no-scrollbar">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      className={cn(
                        "px-3 py-1 rounded-full text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0",
                        activeCategory === cat
                          ? "bg-accent text-accent-foreground font-semibold shadow-xs"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Favorites Grid */}
            {filteredFavorites.length > 0 ? (
              <div className="grid gap-6 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {filteredFavorites.map((fav) => {
                  const photo = fav.photo;
                  const drivePhotoObj: GoogleDrivePhoto = {
                    id: fav.photoId,
                    index: 1,
                    fileName: photo?.title || "Inspiration",
                    title: photo?.title || "Architectural Inspiration",
                    caption: photo?.caption || "",
                    category: photo?.category || "Interior Architecture",
                    projectId: photo?.projectCode || "RA-ARC",
                    projectTitle: photo?.projectTitle || "Right Angle Design Studio",
                    projectCode: photo?.projectCode || "RA-ARC",
                    location: photo?.location || "India",
                    url: photo?.url || "",
                    thumbnailUrl: photo?.thumbnailUrl || photo?.url || "",
                    driveViewUrl: photo?.driveViewUrl || "",
                    mediaType: photo?.mediaType,
                    mimeType: photo?.mimeType,
                    streamUrl: photo?.streamUrl,
                    tags: photo?.tags || [],
                  };

                  return (
                    <div
                      key={fav.photoId}
                      className="group relative rounded-lg border border-border/80 bg-card overflow-hidden shadow-xs hover:border-accent/80 hover:shadow-lg transition-all duration-300 flex flex-col justify-between"
                    >
                      {/* Image / Video Preview */}
                      <div
                        onClick={() => setLightboxPhoto(drivePhotoObj)}
                        className="relative aspect-[4/3] w-full overflow-hidden bg-muted/20 cursor-pointer"
                      >
                        {isVideoMedia(drivePhotoObj) ? (
                          <DriveVideoThumbnail media={drivePhotoObj} />
                        ) : (
                          <DriveImage
                            src={photo?.url || photo?.thumbnailUrl}
                            driveId={fav.photoId}
                            fallbackUrls={[photo?.thumbnailUrl, photo?.driveViewUrl].filter((u): u is string => Boolean(u))}
                            alt={photo?.title || "Inspiration"}
                            className="size-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
                            wrapperClassName="size-full"
                          />
                        )}

                        {/* Top Overlay Badges */}
                        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-end z-10 pointer-events-none">
                          {/* Favorite Toggle Button */}
                          <div className="pointer-events-auto">
                            <FavoriteButton
                              photo={{ ...photo, id: fav.photoId }}
                              variant="circle"
                              className="size-8"
                              iconClassName="size-3.5"
                            />
                          </div>
                        </div>

                        {/* Hover Zoom Cue */}
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <span className="rounded bg-black/80 px-3 py-1.5 text-xs text-white backdrop-blur-md flex items-center gap-1.5 border border-white/20">
                            <Eye className="size-3.5 text-accent" /> Inspect Spatial View
                          </span>
                        </div>
                      </div>

                      {/* Card Content & Meta */}
                      <div className="p-4 space-y-2.5 flex-1 flex flex-col justify-between">
                        <div>
                          <h3 className="font-display text-sm font-medium text-foreground line-clamp-1 group-hover:text-accent transition-colors">
                            {photo?.title || "Architectural Inspiration"}
                          </h3>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {photo?.projectTitle} · {photo?.location}
                          </p>
                          {photo?.caption && (
                            <p className="text-[11px] text-muted-foreground line-clamp-2 mt-1.5 leading-relaxed font-light">
                              {photo.caption}
                            </p>
                          )}
                        </div>

                        {/* Bottom Actions */}
                        <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2">
                          <Link
                            to="/contact"
                            hash="consultation"
                            className="text-accent hover:underline text-[11px] font-semibold flex items-center gap-1"
                          >
                            <span>Enquire This Design</span>
                            <ArrowRight className="size-3" />
                          </Link>

                          <button
                            type="button"
                            onClick={() => removeFavorite(fav.photoId)}
                            title="Remove from favorites"
                            className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Empty State */
              <div className="rounded-xl border border-dashed border-border py-12 sm:py-20 px-4 text-center bg-card/40 space-y-4">
                <div className="mx-auto size-14 sm:size-16 rounded-full bg-red-500/10 text-red-500 flex items-center justify-center">
                  <Heart className="size-7 sm:size-8 stroke-[1.5]" />
                </div>
                <h3 className="font-display text-xl sm:text-2xl font-light text-foreground">
                  Your Inspiration Board is Empty
                </h3>
                <p className="mx-auto max-w-md text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  Browse our architectural photo vault to save your favorite living salons, master suites, bespoke joinery, and natural stone textures.
                </p>
                <div className="pt-2">
                  <Link
                    to="/gallery"
                    className="inline-flex items-center justify-center gap-2 rounded-md bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 px-4 sm:px-5 py-2.5 text-xs font-semibold hover:bg-accent hover:text-white transition-all shadow-sm w-full sm:w-auto text-center"
                  >
                    <FolderOpen className="size-4 shrink-0" />
                    <span>Explore Architectural Photo Gallery</span>
                  </Link>
                </div>
              </div>
            )}
          </div>

        </div>
      </div>

      {/* Lightbox Modal */}
      <PhotoLightboxModal
        photo={lightboxPhoto}
        photosList={lightboxPhotosList}
        isOpen={Boolean(lightboxPhoto)}
        onClose={() => setLightboxPhoto(null)}
        onSelectPhoto={(p) => setLightboxPhoto(p)}
      />

      {/* Sign Out Confirmation Modal */}
      <AlertDialog open={showLogoutConfirm} onOpenChange={setShowLogoutConfirm}>
        <AlertDialogContent className="max-w-md bg-card border-border shadow-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg font-serif tracking-tight text-foreground flex items-center gap-2">
              <LogOut className="h-5 w-5 text-destructive" />
              Confirm Sign Out
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-muted-foreground leading-relaxed pt-1">
              Are you sure you want to sign out of your client profile? You can sign back in anytime with your email or Google account to view your saved inspirations.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-5 gap-2 sm:gap-3">
            <AlertDialogCancel className="cursor-pointer">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmSignOut}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 cursor-pointer font-medium"
            >
              Sign Out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PublicShell>
  );
}
