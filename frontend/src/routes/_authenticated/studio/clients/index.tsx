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
  Heart,
  RefreshCw,
  Copy,
  Check,
  Filter,
  ShieldCheck,
  Clock,
  Image as ImageIcon,
  X,
} from "lucide-react";
import { clientsService } from "@/services/clients.service";
import {
  AppShell,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageTitle,
  shortDate,
} from "@/components/app/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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

                        {/* Saved Inspirations Count Only */}
                        <td className="py-3.5 px-4">
                          {hasFavorites ? (
                            <span className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20">
                              <Heart className="size-3 fill-rose-500 text-rose-500" />
                              <span>{client.favoritesCount}</span>
                            </span>
                          ) : (
                            <span className="text-muted-foreground/60 text-[11px] italic font-mono">
                              0
                            </span>
                          )}
                        </td>

                        {/* Action Buttons */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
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
      </div>
    </AppShell>
  );
}
