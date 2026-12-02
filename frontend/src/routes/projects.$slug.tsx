import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, MapPin, Maximize2, Calendar, Sparkles } from "lucide-react";
import { PublicShell } from "@/components/site/PublicShell";
import { DriveImage } from "@/components/site/DriveImage";
import { getCaseStudy } from "@/lib/public.functions";
import { buildSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/projects/$slug")({
  loader: async ({ params }) => {
    try {
      return await getCaseStudy({ data: { slug: params.slug } });
    } catch {
      return { study: null, photos: [], materials: [] };
    }
  },
  head: ({ loaderData, params }) => {
    const study = loaderData?.study;
    if (!study) {
      return buildSeoHead({
        title: "Project Portfolio | Right Angle Design Studio",
        ogTitle: "Project Portfolio | Right Angle Design Studio",
        description:
          "Explore turnkey residential and commercial interior architecture projects by Right Angle Design Studio.",
        path: `/projects/${params.slug}`,
      });
    }

    const intro = study.summary || study.subtitle || "";
    const spaceType = (study as any).space_type || (study as any).spaceType;
    const heroImage = (study as any).hero_image || (study as any).heroImage;
    const metaParts = [spaceType, study.location].filter(Boolean).join(" · ");
    const description = [metaParts, intro].filter(Boolean).join(" — ").slice(0, 220);

    return buildSeoHead({
      title: `${study.title} | Right Angle Design Studio`,
      ogTitle: study.title,
      description,
      path: `/projects/${study.slug || params.slug}`,
      image: heroImage,
      type: "website",
    });
  },
  component: ProjectDetailPage,
});

function ProjectDetailPage() {
  const data = Route.useLoaderData();
  const study: any = data?.study;

  if (!study) {
    return (
      <PublicShell>
        <div className="mx-auto max-w-4xl px-4 py-24 text-center space-y-4">
          <h1 className="font-display text-3xl text-foreground">Project Not Found</h1>
          <p className="text-sm text-muted-foreground">
            This architectural portfolio project could not be found.
          </p>
          <Link
            to="/gallery"
            className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-2.5 text-xs uppercase tracking-wider text-primary-foreground"
          >
            <ArrowLeft className="size-3.5" />
            Explore Gallery
          </Link>
        </div>
      </PublicShell>
    );
  }

  const spaceType = study.space_type || study.spaceType;
  const areaSqft = study.area_sqft || study.areaSqft || 0;
  const heroImage = study.hero_image || study.heroImage;
  const clientBrief = study.client_brief || study.clientBrief;

  return (
    <PublicShell>
      <article className="mx-auto max-w-6xl px-4 sm:px-8 py-10 sm:py-16 space-y-10">
        <div className="space-y-4">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="size-3.5" />
            Back to Studio
          </Link>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-muted-foreground uppercase tracking-wider">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="size-3 text-accent" />
              {spaceType}
            </span>
            {study.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3 text-accent" />
                {study.location}
              </span>
            )}
            {areaSqft > 0 && (
              <span className="inline-flex items-center gap-1">
                <Maximize2 className="size-3 text-accent" />
                {areaSqft.toLocaleString()} sq ft
              </span>
            )}
            {study.year && (
              <span className="inline-flex items-center gap-1">
                <Calendar className="size-3 text-accent" />
                {study.year}
              </span>
            )}
          </div>
          <h1 className="font-display text-3xl sm:text-5xl font-light tracking-tight text-foreground">
            {study.title}
          </h1>
          {study.subtitle && (
            <p className="text-base sm:text-lg text-muted-foreground max-w-3xl">{study.subtitle}</p>
          )}
        </div>

        <div className="relative aspect-[16/9] w-full overflow-hidden rounded-xl border border-border bg-stone">
          <DriveImage
            src={heroImage}
            alt={study.title}
            priority
            className="size-full object-cover"
            wrapperClassName="size-full"
          />
        </div>

        {study.summary && (
          <p className="text-base leading-relaxed text-foreground/90 max-w-4xl">{study.summary}</p>
        )}

        <div className="grid gap-6 md:grid-cols-3 border-t border-border pt-8">
          {clientBrief && (
            <div className="space-y-2">
              <h2 className="text-xs font-mono uppercase tracking-wider text-accent">Client Brief</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">{clientBrief}</p>
            </div>
          )}
          {study.concept && (
            <div className="space-y-2">
              <h2 className="text-xs font-mono uppercase tracking-wider text-accent">Design Concept</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">{study.concept}</p>
            </div>
          )}
          {study.execution && (
            <div className="space-y-2">
              <h2 className="text-xs font-mono uppercase tracking-wider text-accent">Execution</h2>
              <p className="text-sm text-muted-foreground leading-relaxed">{study.execution}</p>
            </div>
          )}
        </div>

        {Array.isArray(study.gallery) && study.gallery.length > 0 && (
          <div className="space-y-4 border-t border-border pt-8">
            <h2 className="font-display text-2xl text-foreground">Project Photography</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {study.gallery.map((item: any, idx: number) => (
                <figure
                  key={idx}
                  className="overflow-hidden rounded-lg border border-border bg-card"
                >
                  <div className="aspect-[4/3] w-full overflow-hidden bg-stone">
                    <DriveImage
                      src={item.url}
                      alt={item.caption || study.title}
                      className="size-full object-cover"
                      wrapperClassName="size-full"
                    />
                  </div>
                  {(item.caption || item.space) && (
                    <figcaption className="p-3 text-xs text-muted-foreground">
                      {item.space ? <strong className="text-foreground">{item.space}: </strong> : null}
                      {item.caption}
                    </figcaption>
                  )}
                </figure>
              ))}
            </div>
          </div>
        )}
      </article>
    </PublicShell>
  );
}
