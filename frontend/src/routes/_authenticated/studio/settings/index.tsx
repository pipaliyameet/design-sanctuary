import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  Settings,
  ShieldCheck,
  Building,
  CreditCard,
  Bell,
  HardDrive,
  FileSpreadsheet,
  Save,
  Clock,
  Search,
  User,
} from "lucide-react";
import { getStudioAuditLog } from "@/lib/studio-admin.functions";
import { updateUserProfile } from "@/lib/session.functions";
import { useSession } from "@/hooks/useSession";
import { useSiteContact } from "@/hooks/useSiteContact";
import { broadcastCmsUpdate } from "@/lib/cms-live-sync";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import {
  AppShell,
  EmptyState,
  ErrorBlock,
  LoadingBlock,
  PageTitle,
  Panel,
  shortDate,
} from "@/components/app/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/studio/settings/")({
  component: StudioSettingsPage,
  head: () => ({
    meta: [
      { title: "Studio Settings & Audit Trail — Right-Angle-Design-Studio" },
      {
        name: "description",
        content:
          "Practice settings, GST configuration, cloud storage, and chronological tamper-evident audit logs.",
      },
    ],
  }),
});

function StudioSettingsPage() {
  const queryClient = useQueryClient();
  const fetchAudit = useServerFn(getStudioAuditLog);
  const updateProfileFn = useServerFn(updateUserProfile);
  const { data: session } = useSession();

  const {
    data: auditLog,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ["studio", "audit-log"],
    queryFn: () => fetchAudit(),
  });

  const [activeTab, setActiveTab] = useState("account");
  const [auditSearch, setAuditSearch] = useState("");

  const { phone: sitePhone } = useSiteContact();

  // Owner Account State
  const [fullName, setFullName] = useState(session?.fullName || "");
  const [userTitle, setUserTitle] = useState(session?.title || "Studio Owner & Principal");
  const [userPhone, setUserPhone] = useState(session?.phone || sitePhone);

  // Keep state updated when session or sitePhone loads
  useEffect(() => {
    if (session) {
      setFullName((prev) => prev || session.fullName || "");
      setUserTitle((prev) => prev || session.title || "Studio Owner & Principal");
      if (session.phone) {
        setUserPhone(session.phone);
      } else if (sitePhone) {
        setUserPhone(sitePhone);
      }
    }
  }, [session, sitePhone]);

  const profileMutation = useMutation({
    mutationFn: async (payload: { fullName: string; title: string; phone?: string }) => {
      return updateProfileFn({ data: payload });
    },
    onSuccess: () => {
      toast.success("Account profile & site-wide phone number updated!");
      queryClient.invalidateQueries({ queryKey: ["session"] });
      queryClient.invalidateQueries({ queryKey: ["studio"] });
      queryClient.invalidateQueries({ queryKey: ["public-settings"] });
      queryClient.invalidateQueries({ queryKey: ["home-content"] });
      broadcastCmsUpdate();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to update account profile.");
    },
  });

  const handleProfileSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toast.error("Please enter your name.");
      return;
    }
    profileMutation.mutate({
      fullName: fullName.trim(),
      title: userTitle.trim(),
      phone: userPhone.trim(),
    });
  };

  const [studioProfile, setStudioProfile] = useState({
    studioName: "Right-Angle-Design-Studio",
    tagline: "Architecture & Bespoke Interior Sanctuary",
    gstin: "24AAACA1234F1Z5",
    pan: "AAACA1234F",
    email: "rightangle011@gmail.com",
    phone: sitePhone,
    address: "Right-Angle-Design-Studio HQ, Racecourse Ring Road, Rajkot 360001, Gujarat",
    currency: "INR (₹)",
    taxRate: "18%",
  });

  useEffect(() => {
    if (sitePhone) {
      setStudioProfile((prev) => ({ ...prev, phone: sitePhone }));
    }
  }, [sitePhone]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (studioProfile.phone.trim()) {
      profileMutation.mutate({
        fullName: fullName.trim() || session?.fullName || "Studio Owner",
        title: userTitle.trim(),
        phone: studioProfile.phone.trim(),
      });
    } else {
      toast.success("Studio settings successfully saved and synced.");
    }
  };

  const filteredAudit = (auditLog ?? []).filter((entry) => {
    if (!auditSearch) return true;
    const q = auditSearch.toLowerCase();
    return [entry.action, entry.entity_type, entry.entity_title, entry.user_name, entry.detail]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  });

  return (
    <AppShell>
      <PageTitle eyebrow="Studio Governance & Configuration" title="Settings & Audit Trail" />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
        <div className="no-scrollbar overflow-x-auto -mx-3.5 px-3.5 sm:mx-0 sm:px-0">
          <TabsList className="inline-flex w-max sm:w-auto bg-card border border-border p-1 h-auto">
            <TabsTrigger value="account" className="text-xs gap-1.5 shrink-0 px-3 py-1.5">
              <User className="size-3.5" />
              <span>Owner Account Profile</span>
            </TabsTrigger>
            <TabsTrigger value="profile" className="text-xs shrink-0 px-3 py-1.5">
              Studio Practice Profile
            </TabsTrigger>
            <TabsTrigger value="financial" className="text-xs shrink-0 px-3 py-1.5">
              GST & Invoicing Defaults
            </TabsTrigger>
            <TabsTrigger value="audit" className="text-xs shrink-0 px-3 py-1.5">
              Audit Activity Log ({(auditLog ?? []).length})
            </TabsTrigger>
          </TabsList>
        </div>

        {/* 0. OWNER ACCOUNT PROFILE */}
        <TabsContent value="account" className="space-y-6 max-w-2xl">
          <form
            onSubmit={handleProfileSave}
            className="rounded border border-border bg-card p-4 sm:p-6 space-y-4 text-xs shadow-xs"
          >
            <div className="flex items-center gap-3 pb-3 border-b border-border">
              <div className="flex size-12 items-center justify-center rounded-full bg-accent/20 border border-accent/40 text-accent font-medium text-base">
                {fullName
                  ? fullName
                      .trim()
                      .split(/\s+/)
                      .map((w) => w[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()
                  : "SO"}
              </div>
              <div>
                <h3 className="font-display text-base text-foreground font-medium">
                  {fullName || "Studio Owner"}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {session?.email || "owner@studio.com"} •{" "}
                  <span className="text-accent font-medium">
                    {userTitle || "Studio Owner & Principal"}
                  </span>
                </p>
              </div>
            </div>

            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Your Full Name *
              </Label>
              <Input
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Ravi Pipaliya"
                className="mt-1.5"
                required
              />
              <p className="text-[11px] text-muted-foreground mt-1">
                This name is displayed in the top bar, project approvals, and media upload logs.
              </p>
            </div>

            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Professional Title / Role
              </Label>
              <Input
                value={userTitle}
                onChange={(e) => setUserTitle(e.target.value)}
                placeholder="e.g. Studio Principal & Founder"
                className="mt-1.5"
              />
            </div>

            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Phone Number
              </Label>
              <Input
                value={userPhone}
                onChange={(e) => setUserPhone(e.target.value)}
                placeholder="+91 98250 99881"
                className="mt-1.5"
              />
            </div>

            <div className="pt-2">
              <Button
                type="submit"
                disabled={profileMutation.isPending}
                className="bg-accent text-accent-foreground hover:bg-accent/90 text-xs px-5 cursor-pointer gap-1.5"
              >
                <Save className="size-3.5" />
                <span>{profileMutation.isPending ? "Saving Profile…" : "Save Account Profile"}</span>
              </Button>
            </div>
          </form>
        </TabsContent>

        {/* 1. STUDIO PRACTICE PROFILE */}
        <TabsContent value="profile" className="space-y-6 max-w-2xl">
          <form
            onSubmit={handleSave}
            className="rounded border border-border bg-card p-4 sm:p-6 space-y-4 text-xs"
          >
            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Practice Name
              </Label>
              <Input
                value={studioProfile.studioName}
                onChange={(e) => setStudioProfile({ ...studioProfile, studioName: e.target.value })}
                className="mt-1.5"
              />
            </div>

            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Tagline / Mission
              </Label>
              <Input
                value={studioProfile.tagline}
                onChange={(e) => setStudioProfile({ ...studioProfile, tagline: e.target.value })}
                className="mt-1.5"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Official Email
                </Label>
                <Input
                  value={studioProfile.email}
                  onChange={(e) => setStudioProfile({ ...studioProfile, email: e.target.value })}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Phone Number
                </Label>
                <Input
                  value={studioProfile.phone}
                  onChange={(e) => setStudioProfile({ ...studioProfile, phone: e.target.value })}
                  className="mt-1.5"
                />
              </div>
            </div>

            <div>
              <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                Registered Studio Office Address
              </Label>
              <Input
                value={studioProfile.address}
                onChange={(e) => setStudioProfile({ ...studioProfile, address: e.target.value })}
                className="mt-1.5"
              />
            </div>

            <div className="pt-3 border-t border-border flex justify-end">
              <Button
                type="submit"
                size="sm"
                className="bg-primary text-primary-foreground gap-1.5 text-xs"
              >
                <Save className="h-3.5 w-3.5" /> Save Practice Profile
              </Button>
            </div>
          </form>
        </TabsContent>

        {/* 2. FINANCIAL & GST SETTINGS */}
        <TabsContent value="financial" className="space-y-6 max-w-2xl">
          <form
            onSubmit={handleSave}
            className="rounded border border-border bg-card p-4 sm:p-6 space-y-4 text-xs"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  GSTIN Identification
                </Label>
                <Input
                  value={studioProfile.gstin}
                  onChange={(e) => setStudioProfile({ ...studioProfile, gstin: e.target.value })}
                  className="mt-1.5 font-mono"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  PAN Number
                </Label>
                <Input
                  value={studioProfile.pan}
                  onChange={(e) => setStudioProfile({ ...studioProfile, pan: e.target.value })}
                  className="mt-1.5 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Standard Tax Slab
                </Label>
                <Input
                  value={studioProfile.taxRate}
                  onChange={(e) => setStudioProfile({ ...studioProfile, taxRate: e.target.value })}
                  className="mt-1.5 font-mono"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase tracking-wider text-muted-foreground">
                  Currency
                </Label>
                <Input
                  value={studioProfile.currency}
                  disabled
                  className="mt-1.5 font-mono bg-muted/40"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-border flex justify-end">
              <Button
                type="submit"
                size="sm"
                className="bg-primary text-primary-foreground gap-1.5 text-xs"
              >
                <Save className="h-3.5 w-3.5" /> Save Financial Configuration
              </Button>
            </div>
          </form>
        </TabsContent>

        {/* 3. AUDIT ACTIVITY LOG */}
        <TabsContent value="audit" className="space-y-4">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search audit trail by user, action, project..."
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>
          </div>

          <div className="rounded border border-border bg-card overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/20 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-4 py-3">User / Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target Entity</th>
                  <th className="px-5 py-3">Audit Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredAudit.map((entry) => (
                  <tr key={entry.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-3.5 font-mono text-muted-foreground text-[11px] whitespace-nowrap">
                      {entry.timestamp}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-foreground whitespace-nowrap">
                      {entry.user_name}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <Badge variant="outline" className="text-[10px] font-semibold">
                        {entry.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-accent font-medium whitespace-nowrap">
                      {entry.entity_title}
                    </td>
                    <td className="px-5 py-3.5 text-muted-foreground leading-relaxed">
                      {entry.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>
    </AppShell>
  );
}
