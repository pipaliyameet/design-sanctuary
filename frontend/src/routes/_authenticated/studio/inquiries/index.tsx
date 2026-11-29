import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Inbox,
  Search,
  Filter,
  Phone,
  Mail,
  MapPin,
  Calendar,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  ExternalLink,
  MessageSquare,
  Building2,
  ChevronRight,
  User,
  ArrowRight,
  Eye,
} from "lucide-react";
import { cmsService, type CmsEnquiryItem } from "@/services/cms.service";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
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
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/studio/inquiries/")({
  component: InquiriesManagementPage,
  head: () => ({
    meta: [
      { title: "Client Inquiries & Architectural Briefs — Right Angle Studio Admin" },
      {
        name: "description",
        content:
          "Review incoming client parameters and architectural briefs submitted through the direct studio inquiry form.",
      },
    ],
  }),
});

const STATUS_CONFIG: Record<
  string,
  { label: string; badgeClass: string; dotClass: string }
> = {
  new: {
    label: "New Brief",
    badgeClass: "bg-amber-500/10 text-amber-600 border-amber-500/30 dark:text-amber-400",
    dotClass: "bg-amber-500",
  },
  contacted: {
    label: "Contacted",
    badgeClass: "bg-blue-500/10 text-blue-600 border-blue-500/30 dark:text-blue-400",
    dotClass: "bg-blue-500",
  },
  qualified: {
    label: "Qualified",
    badgeClass: "bg-purple-500/10 text-purple-600 border-purple-500/30 dark:text-purple-400",
    dotClass: "bg-purple-500",
  },
  converted: {
    label: "Converted Client",
    badgeClass: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 dark:text-emerald-400",
    dotClass: "bg-emerald-500",
  },
  declined: {
    label: "Declined",
    badgeClass: "bg-muted text-muted-foreground border-border",
    dotClass: "bg-muted-foreground",
  },
  closed: {
    label: "Closed / Archived",
    badgeClass: "bg-muted text-muted-foreground border-border",
    dotClass: "bg-muted-foreground",
  },
};

function formatTimeAgo(dateStr: string | Date | undefined): string {
  if (!dateStr) return "—";
  const now = new Date();
  const past = new Date(dateStr);
  const diffMs = now.getTime() - past.getTime();
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays === 1) return "Yesterday";
  if (diffDays < 7) return `${diffDays}d ago`;
  return past.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function InquiriesManagementPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [locationFilter, setLocationFilter] = useState<string>("all");
  const [selectedInquiry, setSelectedInquiry] = useState<CmsEnquiryItem | null>(null);
  const [inquiryToDelete, setInquiryToDelete] = useState<CmsEnquiryItem | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Fetch inquiries from CMS service
  const {
    data: inquiries = [],
    isLoading,
    isRefetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ["cms-enquiries"],
    queryFn: async () => {
      const items = await cmsService.listEnquiries();
      return Array.isArray(items) ? items : [];
    },
    staleTime: 30000,
  });

  // Mutation: delete inquiry
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      return cmsService.deleteEnquiry(id);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["cms-enquiries"] });
      toast.success("Inquiry removed successfully.");
      setInquiryToDelete(null);
      if (selectedInquiry && selectedInquiry.id === inquiryToDelete?.id) {
        setSelectedInquiry(null);
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to delete inquiry.");
    },
  });

  // KPI Calculations
  const stats = useMemo(() => {
    const total = inquiries.length;
    const newCount = inquiries.filter((i) => i.status === "new").length;
    const inDiscussion = inquiries.filter(
      (i) => i.status === "contacted" || i.status === "qualified",
    ).length;
    const converted = inquiries.filter((i) => i.status === "converted").length;
    return { total, newCount, inDiscussion, converted };
  }, [inquiries]);

  // Unique locations from data
  const locations = useMemo(() => {
    const set = new Set<string>();
    inquiries.forEach((i) => {
      const loc = i.preferredLocation || i.city;
      if (loc) set.add(loc);
    });
    return Array.from(set);
  }, [inquiries]);

  // Filtered inquiries
  const filteredInquiries = useMemo(() => {
    return inquiries.filter((item) => {
      // Status filter
      if (statusFilter !== "all" && item.status !== statusFilter) {
        return false;
      }

      // Location filter
      if (locationFilter !== "all") {
        const itemLoc = (item.preferredLocation || item.city || "").toLowerCase();
        if (!itemLoc.includes(locationFilter.toLowerCase())) {
          return false;
        }
      }

      // Search filter
      if (search.trim()) {
        const q = search.toLowerCase();
        const nameMatch = item.name?.toLowerCase().includes(q);
        const emailMatch = item.email?.toLowerCase().includes(q);
        const phoneMatch = item.phone?.toLowerCase().includes(q);
        const contactMatch = item.contact?.toLowerCase().includes(q);
        const cityMatch = (item.preferredLocation || item.city || "").toLowerCase().includes(q);
        const messageMatch = (item.message || item.notes || "").toLowerCase().includes(q);
        return Boolean(
          nameMatch || emailMatch || phoneMatch || contactMatch || cityMatch || messageMatch,
        );
      }

      return true;
    });
  }, [inquiries, statusFilter, locationFilter, search]);

  const copyToClipboard = (text: string, id: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success(`${label} copied to clipboard!`);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const getWhatsAppLink = (item: CmsEnquiryItem) => {
    const phone = item.phone || item.contact || "";
    const cleanDigits = phone.replace(/\D/g, "");
    const intlNumber = cleanDigits.startsWith("91")
      ? cleanDigits
      : cleanDigits.length === 10
        ? `91${cleanDigits}`
        : cleanDigits;

    const loc = item.preferredLocation || item.city || "your space";
    const greeting = `Hello ${item.name},\n\nThis is Ravi Pipaliya from Right Angle Design Studio. Thank you for submitting your architectural brief regarding ${loc}.\n\nI would be glad to schedule an initial consultation to discuss your vision and parameters.\n\nWarm regards,\nRavi Pipaliya\nPrincipal Architect & Founder`;

    return `https://wa.me/${intlNumber}?text=${encodeURIComponent(greeting)}`;
  };

  return (
    <AppShell variant="studio">
      <div className="space-y-6 animate-in fade-in duration-300">
        {/* Loading / Error States */}
        {isLoading && <LoadingBlock label="Retrieving incoming architectural briefs…" />}
        {error && <ErrorBlock error={error} onRetry={() => refetch()} />}

        {/* Inquiries Cards Grid / List */}
        {!isLoading && !error && filteredInquiries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card/40 p-12 text-center">
            <Inbox className="size-10 text-muted-foreground/40 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-foreground">No architectural briefs found</h3>
            <p className="mt-1 text-xs text-muted-foreground max-w-sm mx-auto">
              {search
                ? `No inquiries matched "${search}". Try searching another name or phone number.`
                : "No inquiries currently found under this filter."}
            </p>
            <div className="mt-4">
              <Button asChild variant="outline" size="sm" className="text-xs">
                <Link to="/contact" target="_blank">
                  Submit a Test Inquiry on Public Site
                </Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredInquiries.map((item) => {
              const statusCfg = STATUS_CONFIG[item.status] || STATUS_CONFIG.new;
              const hasEmail = Boolean(item.email && item.email.includes("@"));
              const hasPhone = Boolean(item.phone && item.phone.length >= 6);
              const briefText = item.message || item.notes || "No additional brief description.";
              const preferredLoc = item.preferredLocation || item.city || "Jetpur (HQ Studio)";

              return (
                <div
                  key={item.id}
                  className={cn(
                    "rounded-xl border bg-card p-4 sm:p-6 transition-all shadow-2xs hover:shadow-xs",
                    item.status === "new"
                      ? "border-amber-500/40 bg-amber-500/[0.02]"
                      : "border-border",
                  )}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
                    {/* Left: Client Identity & Brief Details */}
                    <div className="space-y-3.5 flex-1 min-w-0">
                      {/* Name, Status & Location Header */}
                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="flex size-9 items-center justify-center rounded-full bg-accent/15 border border-accent/30 text-accent font-semibold text-xs shrink-0">
                          {item.name
                            ? item.name
                                .trim()
                                .split(/\s+/)
                                .map((w) => w[0])
                                .join("")
                                .slice(0, 2)
                                .toUpperCase()
                            : "CL"}
                        </div>

                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-base font-bold text-foreground tracking-tight">
                              {item.name}
                            </h3>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] font-medium font-mono uppercase px-2 py-0.5",
                                statusCfg.badgeClass,
                              )}
                            >
                              <span
                                className={cn("size-1.5 rounded-full mr-1.5 inline-block", statusCfg.dotClass)}
                              />
                              {statusCfg.label}
                            </Badge>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-0.5">
                            <span className="flex items-center gap-1">
                              <MapPin className="size-3 text-accent" />
                              <strong className="text-foreground/90 font-medium">{preferredLoc}</strong>
                            </span>

                            <span>•</span>

                            <span className="flex items-center gap-1 font-mono text-[11px]">
                              <Clock className="size-3" />
                              <span>{formatTimeAgo(item.createdAt)}</span>
                              <span className="text-muted-foreground/60">({shortDate(item.createdAt)})</span>
                            </span>

                            {item.spaceType && (
                              <>
                                <span>•</span>
                                <span className="flex items-center gap-1">
                                  <Building2 className="size-3 text-muted-foreground" />
                                  <span>{item.spaceType}</span>
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Brief Text Box */}
                      <div className="rounded-lg bg-muted/40 border border-border/70 p-4 text-xs sm:text-sm text-foreground/90 leading-relaxed font-sans relative">
                        <p className="line-clamp-3 sm:line-clamp-4 whitespace-pre-wrap">
                          {briefText}
                        </p>

                        {briefText.length > 220 && (
                          <button
                            type="button"
                            onClick={() => setSelectedInquiry(item)}
                            className="mt-2 text-xs font-semibold text-accent hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <span>Read full client brief</span>
                            <ChevronRight className="size-3" />
                          </button>
                        )}
                      </div>

                      {/* Direct Client Contact Action Bar */}
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        {/* Primary Phone & Direct Outreach */}
                        <div className="flex flex-wrap items-center gap-2 bg-muted/60 p-1.5 rounded-lg border border-border/80">
                          <div className="flex items-center gap-1.5 px-2 py-1 text-xs font-mono font-bold text-foreground">
                            <Phone className="size-3.5 text-accent" />
                            <span>{item.phone || item.contact || "No phone"}</span>
                            {(item.phone || item.contact) && (
                              <button
                                type="button"
                                onClick={() => copyToClipboard(item.phone || item.contact || "", item.id, "Phone number")}
                                className="text-muted-foreground hover:text-foreground cursor-pointer ml-1 p-0.5 rounded hover:bg-muted"
                                title="Copy Phone Number"
                              >
                                {copiedId === item.id ? (
                                  <Check className="size-3 text-emerald-500" />
                                ) : (
                                  <Copy className="size-3" />
                                )}
                              </button>
                            )}
                          </div>

                          {/* Direct WhatsApp Callout Button */}
                          <Button asChild size="sm" className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium gap-1 shadow-2xs cursor-pointer">
                            <a href={getWhatsAppLink(item)} target="_blank" rel="noopener noreferrer">
                              <span>WhatsApp</span>
                              <ExternalLink className="size-2.5" />
                            </a>
                          </Button>

                          {/* Direct Phone Dial Button */}
                          <Button
                            asChild
                            size="sm"
                            className="h-7 px-2.5 text-xs gap-1 border border-emerald-600/30 bg-white dark:bg-card text-emerald-950 dark:text-emerald-100 font-semibold shadow-2xs hover:bg-emerald-700 hover:text-white hover:border-emerald-700 hover:[&_svg]:text-white transition-all duration-200 cursor-pointer"
                          >
                            <a href={`tel:${item.phone || item.contact}`}>
                              <Phone className="size-2.5 text-emerald-700 dark:text-emerald-400 transition-colors" />
                              <span>Direct Call</span>
                            </a>
                          </Button>
                        </div>

                        {/* Optional Email if available */}
                        {hasEmail && (
                          <div className="inline-flex items-center gap-1.5 rounded-md border border-border/70 bg-background px-2.5 py-1 text-xs text-muted-foreground">
                            <Mail className="size-3" />
                            <span className="truncate max-w-[180px]">{item.email}</span>
                            <a
                              href={`mailto:${item.email}?subject=Architectural%20Inquiry%20%E2%80%94%20Right%20Angle%20Design%20Studio`}
                              className="text-[10px] text-accent font-semibold hover:underline"
                            >
                              Email
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center justify-between lg:justify-end gap-2 pt-3 lg:pt-0 border-t lg:border-t-0 border-border shrink-0 w-full lg:w-auto self-start">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-xs text-foreground gap-1.5 hover:bg-muted cursor-pointer flex-1 lg:flex-initial"
                        onClick={() => setSelectedInquiry(item)}
                      >
                        <Eye className="size-3.5 text-accent" />
                        <span>View Details</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2.5 text-xs text-destructive hover:bg-destructive/10 cursor-pointer"
                        onClick={() => setInquiryToDelete(item)}
                        title="Delete Inquiry"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Modal: View Full Architectural Brief */}
        <Dialog open={Boolean(selectedInquiry)} onOpenChange={(open) => !open && setSelectedInquiry(null)}>
          <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full max-w-2xl max-h-[90dvh] overflow-y-auto p-4 sm:p-6 bg-card border-border">
            <DialogHeader>
              <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-widest text-accent mb-1">
                <span>Architectural Brief</span>
                <span>•</span>
                <span>{selectedInquiry && formatTimeAgo(selectedInquiry.createdAt)}</span>
              </div>
              <DialogTitle className="text-xl font-display font-semibold text-foreground">
                {selectedInquiry?.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Submitted on{" "}
                {selectedInquiry?.createdAt
                  ? new Date(selectedInquiry.createdAt).toLocaleString("en-IN", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })
                  : "—"}
              </DialogDescription>
            </DialogHeader>

            {selectedInquiry && (
              <div className="space-y-4 py-2 text-xs sm:text-sm">
                {/* Direct Contact Banner */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                  <div className="flex items-center gap-2.5">
                    <div className="size-8 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                      <Phone className="size-4" />
                    </div>
                    <div>
                      <span className="text-[10px] uppercase font-mono tracking-wider text-muted-foreground block font-medium">
                        Client Phone Number (Direct Contact)
                      </span>
                      <strong className="text-sm font-mono text-foreground font-bold">
                        {selectedInquiry.phone || selectedInquiry.contact || "Not provided"}
                      </strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5 shadow-2xs cursor-pointer">
                      <a href={getWhatsAppLink(selectedInquiry)} target="_blank" rel="noopener noreferrer">
                        <span>WhatsApp Now</span>
                        <ExternalLink className="size-3" />
                      </a>
                    </Button>

                    {(selectedInquiry.phone || selectedInquiry.contact) && (
                      <Button
                        asChild
                        size="sm"
                        className="text-xs gap-1.5 border border-emerald-600/40 bg-white dark:bg-card text-emerald-950 dark:text-emerald-100 font-semibold shadow-2xs hover:bg-emerald-700 hover:text-white hover:border-emerald-700 hover:[&_svg]:text-white transition-all duration-200 cursor-pointer"
                      >
                        <a href={`tel:${selectedInquiry.phone || selectedInquiry.contact}`}>
                          <Phone className="size-3 text-emerald-700 dark:text-emerald-400 transition-colors" />
                          <span>Direct Call</span>
                        </a>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Parameters Matrix */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-lg bg-muted/40 p-3.5 border border-border/80">
                  <div>
                    <span className="block text-[10px] font-mono uppercase text-muted-foreground">
                      Preferred Studio
                    </span>
                    <strong className="text-xs text-foreground font-semibold">
                      {selectedInquiry.preferredLocation || selectedInquiry.city || "Jetpur (HQ Studio)"}
                    </strong>
                  </div>

                  <div>
                    <span className="block text-[10px] font-mono uppercase text-muted-foreground">
                      Contact Phone
                    </span>
                    <span className="text-xs text-foreground font-mono">
                      {selectedInquiry.phone || selectedInquiry.contact || "—"}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[10px] font-mono uppercase text-muted-foreground">
                      Contact Email
                    </span>
                    <span className="text-xs text-foreground truncate block">
                      {selectedInquiry.email || "—"}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[10px] font-mono uppercase text-muted-foreground">
                      Space Type
                    </span>
                    <span className="text-xs text-foreground">
                      {selectedInquiry.spaceType || "Not specified"}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[10px] font-mono uppercase text-muted-foreground">
                      Status
                    </span>
                    <span className="text-xs font-semibold capitalize text-accent">
                      {STATUS_CONFIG[selectedInquiry.status]?.label || selectedInquiry.status}
                    </span>
                  </div>

                  <div>
                    <span className="block text-[10px] font-mono uppercase text-muted-foreground">
                      Source
                    </span>
                    <span className="text-xs text-muted-foreground font-mono">
                      {selectedInquiry.source || "Website Form"}
                    </span>
                  </div>
                </div>

                {/* Full Message Text */}
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 font-mono">
                    Project Vision & Spatial Requirements
                  </h4>
                  <div className="rounded-lg border border-border bg-background p-4 leading-relaxed whitespace-pre-wrap text-foreground font-normal">
                    {selectedInquiry.message || selectedInquiry.notes || "No additional text provided."}
                  </div>
                </div>

                {/* Direct Outreach Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="flex items-center gap-2">
                    <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs gap-1.5 cursor-pointer">
                      <a href={getWhatsAppLink(selectedInquiry)} target="_blank" rel="noopener noreferrer">
                        <span>Contact on WhatsApp</span>
                        <ExternalLink className="size-3" />
                      </a>
                    </Button>

                    {(selectedInquiry.phone || selectedInquiry.contact) && (
                      <Button
                        asChild
                        size="sm"
                        className="text-xs gap-1.5 border border-emerald-600/30 bg-white dark:bg-card text-emerald-950 dark:text-emerald-100 font-semibold shadow-2xs hover:bg-emerald-700 hover:text-white hover:border-emerald-700 hover:[&_svg]:text-white transition-all duration-200 cursor-pointer"
                      >
                        <a href={`tel:${selectedInquiry.phone || selectedInquiry.contact}`}>
                          <Phone className="size-3 text-emerald-700 dark:text-emerald-400 transition-colors" />
                          <span>Call Client</span>
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button variant="outline" size="sm" onClick={() => setSelectedInquiry(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <AlertDialog
          open={Boolean(inquiryToDelete)}
          onOpenChange={(open) => !open && setInquiryToDelete(null)}
        >
          <AlertDialogContent className="bg-card border-border">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-foreground">
                Delete Client Inquiry?
              </AlertDialogTitle>
              <AlertDialogDescription className="text-muted-foreground text-xs leading-relaxed">
                Are you sure you want to delete the inquiry from{" "}
                <strong className="text-foreground">{inquiryToDelete?.name}</strong>? This action
                cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="cursor-pointer">Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => inquiryToDelete && deleteMutation.mutate(inquiryToDelete.id)}
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground cursor-pointer"
              >
                Delete Inquiry
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </AppShell>
  );
}
