import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  Search,
  Mail,
  Phone,
  Calendar,
  Sparkles,
  ExternalLink,
  Heart,
  RefreshCw,
  Copy,
  Check,
  Filter,
  Eye,
  ShieldCheck,
  Clock,
  Image as ImageIcon,
  X,
} from "lucide-react";
import { clientsService, type ClientLoginItem } from "@/services/clients.service";
import {
  AppShell,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageTitle,
  shortDate,
} from "@/components/app/AppShell";
import { DriveImage } from "@/components/site/DriveImage";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/studio/clients/")({
  component: ClientsDirectoryPage,
  head: () => ({
    meta: [
      { title: "Client Logins & Activity Directory — Right Angle Design Studio" },
      {
        name: "description",
        content:
          "Monitor and review all clients who sign in via Google or email, their login frequency, and their saved architectural inspirations.",
      },
    ],
  }),
});

function ClientsDirectoryPage() {
  const {
    data: clients,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["studio", "client-logins"],
    queryFn: () => clientsService.listLogins(),
    refetchOnWindowFocus: true,
  });

  const [search, setSearch] = useState("");
  const [providerFilter, setProviderFilter] = useState<"all" | "google" | "email" | "favorites">("all");
  const [copiedEmail, setCopiedEmail] = useState<string | null>(null);

  // Client Inspirations Modal State
  const [selectedClientForFavorites, setSelectedClientForFavorites] = useState<ClientLoginItem | null>(null);

  // Statistics calculation
  const stats = useMemo(() => {
    const list = clients || [];
    const googleCount = list.filter((c) => c.loginMethod === "google").length;
    const emailCount = list.filter((c) => c.loginMethod !== "google").length;
    const totalFavorites = list.reduce((acc, c) => acc + (c.favoritesCount || 0), 0);
    const withFavoritesCount = list.filter((c) => (c.favoritesCount || 0) > 0).length;

    return {
      total: list.length,
      googleCount,
      emailCount,
      totalFavorites,
      withFavoritesCount,
    };
  }, [clients]);

  // Filtered Client List
  const filteredClients = useMemo(() => {
    const list = clients || [];
    const q = search.trim().toLowerCase();

    return list.filter((client) => {
      // Search filter
      const matchesSearch =
        !q ||
        client.fullName.toLowerCase().includes(q) ||
        client.email.toLowerCase().includes(q) ||
        (client.phone && client.phone.toLowerCase().includes(q));

      if (!matchesSearch) return false;

      // Provider filter
      if (providerFilter === "google") {
        return client.loginMethod === "google";
      }
      if (providerFilter === "email") {
        return client.loginMethod !== "google";
      }
      if (providerFilter === "favorites") {
        return (client.favoritesCount || 0) > 0;
      }

      return true;
    });
  }, [clients, search, providerFilter]);

  const handleCopyEmail = (email: string) => {
    navigator.clipboard.writeText(email);
    setCopiedEmail(email);
    toast.success("Email copied to clipboard!");
    setTimeout(() => setCopiedEmail(null), 2500);
  };

  const formatTimestamp = (dateInput?: string | Date) => {
    if (!dateInput) return "Recently";
    try {
      const d = new Date(dateInput);
      return d.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return String(dateInput);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6 pb-20">
        {/* Top Page Header */}
        <PageTitle
          eyebrow="Studio Access & Client Engagement"
          title={`Client Logins & Activity Directory (${filteredClients.length})`}
          actions={
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isFetching}
                className="gap-1.5 text-xs cursor-pointer"
              >
                <RefreshCw className={cn("size-3.5", isFetching && "animate-spin text-accent")} />
                <span>{isFetching ? "Refreshing…" : "Refresh"}</span>
              </Button>
            </div>
          }
        />

        {/* 4 KPI Metrics Banner */}
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-medium">
              Registered Clients
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                {stats.total}
              </span>
              <span className="text-xs text-muted-foreground">Logged in</span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-medium">
              Google Authenticated
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                {stats.googleCount}
              </span>
              <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">1-Click Google</span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-medium">
              Email / Password
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-foreground sm:text-3xl">
                {stats.emailCount}
              </span>
              <span className="text-xs text-muted-foreground">Email accounts</span>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-4 shadow-2xs">
            <p className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-medium">
              Saved Inspirations
            </p>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-display text-2xl font-bold text-foreground sm:text-3xl text-rose-600 dark:text-rose-400">
                {stats.totalFavorites}
              </span>
              <span className="text-xs text-muted-foreground">Across {stats.withFavoritesCount} clients</span>
            </div>
          </div>
        </div>

        {/* Search & Provider Filter Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-card border border-border p-3 rounded-xl shadow-2xs">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by client name or email address…"
              className="pl-9 h-9 text-xs"
            />
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto text-xs scrollbar-none">
            <button
              type="button"
              onClick={() => setProviderFilter("all")}
              className={cn(
                "px-3 py-1.5 rounded-md font-mono transition-colors shrink-0 cursor-pointer",
                providerFilter === "all"
                  ? "bg-accent/15 text-accent font-semibold border border-accent/30"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              All Clients ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => setProviderFilter("google")}
              className={cn(
                "px-3 py-1.5 rounded-md font-mono transition-colors shrink-0 cursor-pointer flex items-center gap-1",
                providerFilter === "google"
                  ? "bg-accent/15 text-accent font-semibold border border-accent/30"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <span>Google Sign-In</span>
              <span className="opacity-70">({stats.googleCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setProviderFilter("email")}
              className={cn(
                "px-3 py-1.5 rounded-md font-mono transition-colors shrink-0 cursor-pointer flex items-center gap-1",
                providerFilter === "email"
                  ? "bg-accent/15 text-accent font-semibold border border-accent/30"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <span>Email Accounts</span>
              <span className="opacity-70">({stats.emailCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setProviderFilter("favorites")}
              className={cn(
                "px-3 py-1.5 rounded-md font-mono transition-colors shrink-0 cursor-pointer flex items-center gap-1",
                providerFilter === "favorites"
                  ? "bg-rose-500/15 text-rose-600 dark:text-rose-400 font-semibold border border-rose-500/30"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <Heart className="size-3 text-rose-500 fill-rose-500" />
              <span>Has Favorites ({stats.withFavoritesCount})</span>
            </button>
          </div>
        </div>

        {/* Loading / Error States */}
        {isLoading && <LoadingBlock label="Retrieving logged-in client registers…" />}
        {error && <ErrorBlock error={error} onRetry={() => refetch()} />}

        {/* Client Logins Table */}
        {!isLoading && !error && filteredClients.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card/50 p-12 text-center">
            <Users className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-foreground">No client accounts found</h3>
            <p className="mt-1 text-xs text-muted-foreground max-w-sm mx-auto">
              {search
                ? `No clients matched "${search}". Try searching another name or email.`
                : "No clients have registered or signed in under this filter."}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card shadow-2xs overflow-hidden">
            {/* Mobile Card List (No cramped horizontal scroll) */}
            <div className="md:hidden divide-y divide-border">
              {filteredClients.map((client) => {
                const isGoogle = client.loginMethod === "google";
                const hasFavorites = (client.favoritesCount || 0) > 0;
                return (
                  <div key={client.id} className="p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {client.avatarUrl ? (
                          <img
                            src={client.avatarUrl}
                            alt={client.fullName}
                            className="size-10 rounded-full object-cover border border-border shrink-0"
                          />
                        ) : (
                          <div className="size-10 rounded-full bg-accent/20 border border-accent/40 text-accent flex items-center justify-center font-display font-semibold text-xs shrink-0">
                            {client.fullName
                              .split(/\s+/)
                              .map((n) => n[0])
                              .join("")
                              .slice(0, 2)
                              .toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground text-sm truncate">
                            {client.fullName}
                          </p>
                          <div className="flex items-center gap-1.5 text-muted-foreground text-[11px] font-mono mt-0.5">
                            <span className="truncate">{client.email}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyEmail(client.email)}
                              className="text-muted-foreground/60 hover:text-foreground cursor-pointer shrink-0"
                              title="Copy Email"
                            >
                              {copiedEmail === client.email ? (
                                <Check className="size-3 text-emerald-600" />
                              ) : (
                                <Copy className="size-3" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {isGoogle ? (
                        <Badge
                          variant="outline"
                          className="gap-1 text-[10px] font-mono py-0.5 border-blue-500/30 text-blue-600 dark:text-blue-400 bg-blue-500/10 shrink-0"
                        >
                          <span className="size-1.5 rounded-full bg-blue-500" />
                          <span>Google</span>
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="gap-1 text-[10px] font-mono py-0.5 border-border text-foreground/80 bg-secondary shrink-0"
                        >
                          <Mail className="size-2.5 text-muted-foreground" />
                          <span>Email</span>
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground font-mono">
                      <span>Last: {formatTimestamp(client.lastLoginAt)}</span>
                      <span>
                        {client.loginCount > 1 ? `${client.loginCount} sessions` : "1st session"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/50">
                      {hasFavorites ? (
                        <button
                          type="button"
                          onClick={() => setSelectedClientForFavorites(client)}
                          className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20 transition-colors cursor-pointer"
                        >
                          <Heart className="size-3 fill-rose-500 text-rose-500" />
                          <span>{client.favoritesCount} Saved Photos</span>
                          <Eye className="size-3 ml-0.5 opacity-70" />
                        </button>
                      ) : (
                        <span className="text-muted-foreground/60 text-[11px] italic font-mono">
                          0 saved inspirations
                        </span>
                      )}

                      <Button
                        size="sm"
                        variant="outline"
                        asChild
                        className="h-8 text-xs text-foreground cursor-pointer px-2.5 gap-1"
                      >
                        <a href={`mailto:${client.email}`}>
                          <Mail className="size-3.5" />
                          <span>Email</span>
                        </a>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs divide-y divide-border">
                <thead className="bg-muted/30 text-muted-foreground font-mono uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Client Identity</th>
                    <th className="py-3 px-4">Login Provider</th>
                    <th className="py-3 px-4">First Joined</th>
                    <th className="py-3 px-4">Last Activity</th>
                    <th className="py-3 px-4">Saved Inspirations</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredClients.map((client) => {
                    const isGoogle = client.loginMethod === "google";
                    const hasFavorites = (client.favoritesCount || 0) > 0;

                    return (
                      <tr key={client.id} className="hover:bg-muted/40 transition-colors group">
                        {/* Client Identity & Avatar */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            {/* Avatar */}
                            {client.avatarUrl ? (
                              <img
                                src={client.avatarUrl}
                                alt={client.fullName}
                                className="size-9 rounded-full object-cover border border-border shrink-0"
                              />
                            ) : (
                              <div className="size-9 rounded-full bg-accent/20 border border-accent/40 text-accent flex items-center justify-center font-display font-semibold text-xs shrink-0">
                                {client.fullName
                                  .split(/\s+/)
                                  .map((n) => n[0])
                                  .join("")
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </div>
                            )}

                            <div>
                              <p className="font-medium text-foreground text-xs leading-snug">
                                {client.fullName}
                              </p>
                              <div className="flex items-center gap-1.5 text-muted-foreground text-[11px] font-mono mt-0.5">
                                <span className="truncate max-w-[200px]">{client.email}</span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyEmail(client.email)}
                                  className="text-muted-foreground/60 hover:text-foreground cursor-pointer"
                                  title="Copy Email"
                                >
                                  {copiedEmail === client.email ? (
                                    <Check className="size-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="size-3" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Login Provider Badge */}
                        <td className="py-3.5 px-4">
                          {isGoogle ? (
                            <Badge
                              variant="outline"
                              className="gap-1.5 text-[11px] font-mono py-0.5 border-blue-500/30 text-blue-600 dark:text-blue-400 bg-blue-500/10"
                            >
                              <span className="size-1.5 rounded-full bg-blue-500 animate-pulse" />
                              <span>Google Auth</span>
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="gap-1.5 text-[11px] font-mono py-0.5 border-border text-foreground/80 bg-secondary"
                            >
                              <Mail className="size-3 text-muted-foreground" />
                              <span>Email / Password</span>
                            </Badge>
                          )}
                        </td>

                        {/* First Joined Date */}
                        <td className="py-3.5 px-4 font-mono text-[11px] text-muted-foreground">
                          {shortDate(client.createdAt)}
                        </td>

                        {/* Last Activity */}
                        <td className="py-3.5 px-4 font-mono text-[11px] text-foreground/90">
                          {formatTimestamp(client.lastLoginAt)}
                          <p className="text-[10px] text-muted-foreground/75">
                            {client.loginCount > 1 ? `${client.loginCount} sessions` : "1st session"}
                          </p>
                        </td>

                        {/* Saved Inspirations Badge & Button */}
                        <td className="py-3.5 px-4">
                          {hasFavorites ? (
                            <button
                              type="button"
                              onClick={() => setSelectedClientForFavorites(client)}
                              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20 transition-colors cursor-pointer"
                            >
                              <Heart className="size-3 fill-rose-500 text-rose-500" />
                              <span>{client.favoritesCount} Saved Photos</span>
                              <Eye className="size-3 ml-0.5 opacity-70" />
                            </button>
                          ) : (
                            <span className="text-muted-foreground/60 text-[11px] italic font-mono">
                              0 saved
                            </span>
                          )}
                        </td>

                        {/* Action Buttons */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {hasFavorites && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setSelectedClientForFavorites(client)}
                                className="h-7 text-xs gap-1 cursor-pointer"
                              >
                                <Eye className="size-3" />
                                <span>Inspirations</span>
                              </Button>
                            )}

                            <Button
                              size="sm"
                              variant="ghost"
                              asChild
                              className="h-7 text-xs text-muted-foreground hover:text-foreground cursor-pointer px-2"
                            >
                              <a href={`mailto:${client.email}`}>
                                <Mail className="size-3.5" />
                              </a>
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* =========================================================================
            CLIENT SAVED INSPIRATIONS LIGHTBOX MODAL
            ========================================================================= */}
        <Dialog
          open={!!selectedClientForFavorites}
          onOpenChange={(open) => !open && setSelectedClientForFavorites(null)}
        >
          <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-3xl bg-card border-border max-h-[90dvh] p-4 sm:p-6 flex flex-col">
            <DialogHeader className="border-b border-border pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <Heart className="size-4 text-rose-500 fill-rose-500" />
                <DialogTitle className="font-display text-lg">
                  {selectedClientForFavorites?.fullName}&apos;s Saved Architectural Inspirations
                </DialogTitle>
              </div>
              <DialogDescription className="text-xs font-mono text-muted-foreground flex items-center gap-2 pt-1">
                <span>{selectedClientForFavorites?.email}</span>
                <span>·</span>
                <span>{selectedClientForFavorites?.favoritesCount} photographs curated</span>
              </DialogDescription>
            </DialogHeader>

            {/* Photos Grid */}
            <div className="flex-1 overflow-y-auto py-4 pr-1">
              {selectedClientForFavorites?.favorites && selectedClientForFavorites.favorites.length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {selectedClientForFavorites.favorites.map((fav, idx) => (
                    <div
                      key={fav.id || idx}
                      className="group relative aspect-[4/3] rounded-lg overflow-hidden border border-border bg-stone flex flex-col justify-end"
                    >
                      <DriveImage
                        src={fav.thumbnailUrl || fav.url}
                        alt={fav.title}
                        className="absolute inset-0 size-full object-cover group-hover:scale-105 transition-transform duration-500"
                        wrapperClassName="size-full"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent pointer-events-none" />

                      <div className="relative z-10 p-2.5 space-y-0.5">
                        <span className="inline-block bg-black/70 backdrop-blur-xs text-white text-[9px] font-mono uppercase px-1.5 py-0.5 rounded">
                          {fav.category}
                        </span>
                        <p className="text-xs text-white font-medium leading-snug line-clamp-1">
                          {fav.title}
                        </p>
                      </div>

                      <a
                        href={fav.url}
                        target="_blank"
                        rel="noreferrer"
                        className="absolute top-2 right-2 size-6 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black"
                        title="View Full Resolution"
                      >
                        <ExternalLink className="size-3" />
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-12 text-center text-muted-foreground text-xs">
                  This client has not saved any architectural photos to their favorites yet.
                </div>
              )}
            </div>

            <div className="border-t border-border pt-3 flex items-center justify-between shrink-0">
              <span className="text-xs text-muted-foreground">
                Client joined {shortDate(selectedClientForFavorites?.createdAt)}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedClientForFavorites(null)}
                className="text-xs cursor-pointer"
              >
                Close
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </AppShell>
  );
}
