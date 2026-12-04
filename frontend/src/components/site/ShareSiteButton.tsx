import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { Share2, Copy, Check, Mail, MessageSquare, ExternalLink, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/brand/BrandLogo";

interface ShareSiteButtonProps {
  title?: string;
  description?: string;
  label?: string;
  variant?: "button" | "icon";
  align?: "left" | "right";
  className?: string;
}

export function ShareSiteButton({
  title = "Right Angle Design Studio | Interior Design & Architecture",
  description = "15+ years of interior design & architectural excellence (Since 2011). Turnkey residences, penthouses, and executive spaces across Gujarat & India.",
  label = "Share",
  variant = "button",
  className,
}: ShareSiteButtonProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setCanNativeShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const getShareUrl = () => "https://right-angle-design-studio.vercel.app/";

  const handleCopy = async () => {
    const url = getShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Website link copied to clipboard!");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy link.");
    }
  };

  const handleNativeShare = async () => {
    const url = getShareUrl();
    try {
      await navigator.share({ url });
      setOpen(false);
    } catch {
      // User cancelled native share sheet
    }
  };

  const shareUrl = getShareUrl();
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(title);

  const shareLinks = [
    {
      name: "WhatsApp",
      href: `https://wa.me/?text=${encodedUrl}`,
      icon: <MessageSquare className="size-4 text-emerald-600" />,
      badgeClass: "border-emerald-500/25 hover:border-emerald-500/60 hover:bg-emerald-500/5",
    },
    {
      name: "Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
      icon: <ExternalLink className="size-4 text-[#1877F2]" />,
      badgeClass: "border-border hover:border-[#1877F2]/60 hover:bg-[#1877F2]/5",
    },
    {
      name: "X (Twitter)",
      href: `https://twitter.com/intent/tweet?url=${encodedUrl}`,
      icon: <ExternalLink className="size-4 text-foreground" />,
      badgeClass: "border-border hover:border-foreground/50 hover:bg-secondary/60",
    },
    {
      name: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
      icon: <ExternalLink className="size-4 text-[#0A66C2]" />,
      badgeClass: "border-border hover:border-[#0A66C2]/60 hover:bg-[#0A66C2]/5",
    },
    {
      name: "Email",
      href: `mailto:?subject=${encodedTitle}&body=${encodedUrl}`,
      icon: <Mail className="size-4 text-accent" />,
      badgeClass: "border-border hover:border-accent/60 hover:bg-accent/5",
    },
  ];

  const modal =
    open && mounted
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Share Right Angle Design Studio"
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
            onClick={() => setOpen(false)}
          >
            <div
              className="relative w-full max-w-md rounded-xl border border-border bg-card text-foreground shadow-2xl overflow-hidden animate-in fade-in-0 zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Card Header */}
              <div className="flex items-center justify-between gap-3 border-b border-border/80 bg-secondary/30 px-5 py-4">
                <div className="flex items-center gap-3 min-w-0">
                  <BrandLogo variant="horizontal" size="xs" />
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close share dialog"
                  className="flex size-8 items-center justify-center rounded-md border border-border/80 text-muted-foreground hover:text-foreground hover:border-foreground/40 transition-colors cursor-pointer shrink-0"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* Card Body */}
              <div className="p-5 space-y-4">
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-accent font-semibold">
                    Share Studio Page
                  </p>
                  <h3 className="mt-1 font-display text-lg font-medium text-foreground leading-snug">
                    {title}
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                    {description}
                  </p>
                </div>

                {/* Copy Link Box */}
                <div className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
                  <span className="truncate text-xs font-mono text-muted-foreground flex-1">
                    {shareUrl}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-md bg-foreground px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-background hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer shrink-0"
                  >
                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                  </button>
                </div>

                {/* Share Channels Grid */}
                <div className="grid grid-cols-2 gap-2.5">
                  {shareLinks.map((item) => (
                    <a
                      key={item.name}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium text-foreground transition-colors",
                        item.badgeClass,
                      )}
                    >
                      {item.icon}
                      <span>{item.name}</span>
                    </a>
                  ))}

                  {canNativeShare && (
                    <button
                      type="button"
                      onClick={handleNativeShare}
                      className="flex items-center gap-2.5 rounded-lg border border-border px-3.5 py-2.5 text-xs font-medium text-foreground hover:border-accent hover:bg-accent/5 transition-colors cursor-pointer"
                    >
                      <Share2 className="size-4 text-accent" />
                      <span>More Apps…</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-label="Share this page"
        title="Share Right Angle Design Studio"
        className={cn(
          variant === "icon"
            ? "flex size-9 items-center justify-center border border-border/80 text-muted-foreground transition-colors hover:border-accent hover:text-accent cursor-pointer"
            : "inline-flex items-center justify-center gap-2 rounded-md border border-border bg-card px-4 py-2.5 text-xs uppercase tracking-[0.14em] font-medium text-foreground transition-colors hover:border-accent hover:text-accent shadow-xs cursor-pointer",
          className,
        )}
      >
        <Share2 className="size-4 shrink-0" />
        {variant === "button" && <span>{label}</span>}
      </button>
      {modal}
    </>
  );
}
