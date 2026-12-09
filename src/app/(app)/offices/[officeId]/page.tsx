import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Layers, MapPin } from "lucide-react";
import { requireUser, loadOfficeCapabilities } from "@/lib/auth/guards";
import { getOfficeSummary } from "@/lib/offices/queries";
import { OccupancyBar, StatPill } from "@/components/offices/occupancy";
import { OfficeActions } from "@/components/offices/office-actions";
import { OfficePermissions } from "@/components/offices/office-permissions";
import { FloorFormDialog } from "@/components/offices/floor-form-dialog";
import { demoOfficeDescription } from "@/lib/demo/i18n";
import { getLocale, getT } from "@/i18n/server";

export default async function OfficePage({ params }: { params: Promise<{ officeId: string }> }) {
  const { officeId } = await params;
  const actor = await requireUser(`/offices/${officeId}`);
  const locale = await getLocale();
  const office = await getOfficeSummary(officeId, locale);
  if (!office) notFound();
  const caps = await loadOfficeCapabilities(actor, officeId);
  const free = office.total - office.occupied - office.disabled - office.reserved;
  const t = await getT("offices");
  const description = demoOfficeDescription(office.description, locale);

  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-8">
      <div className="text-xs text-muted-foreground">
        {[office.region, office.city].filter(Boolean).join(" · ")}
      </div>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{office.name}</h1>
          {office.address && (
            <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
              <MapPin className="h-3.5 w-3.5" />
              {office.address}
            </p>
          )}
          {description && <p className="mt-2 max-w-2xl text-sm text-muted-foreground">{description}</p>}
        </div>
        <OfficeActions office={office} caps={caps} />
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatPill label={t("stats.total")} value={office.total} />
        <StatPill label={t("stats.occupied")} value={office.occupied} tone="info" />
        <StatPill label={t("stats.free")} value={Math.max(0, free)} tone="success" />
        <StatPill label={t("stats.reservedDisabled")} value={`${office.reserved} / ${office.disabled}`} tone="muted" />
      </div>

      <h2 className="mt-10 text-sm font-semibold tracking-wide text-muted-foreground">{t("floors")}</h2>
      {office.floors.length === 0 ? (
        <div className="mt-3 flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border-strong p-8 text-center text-sm text-muted-foreground">
          {t("noFloors")}
          {caps.canEditLayout && (
            <div data-tour="empty-create-floor">
              <FloorFormDialog mode="create" officeId={office.id} />
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {office.floors.map((f) => (
            <Link
              key={f.id}
              href={`/offices/${office.id}/floors/${f.id}`}
              className="group flex flex-col rounded-2xl border border-border bg-surface p-5 transition hover:-translate-y-0.5 hover:border-border-strong hover:shadow-lift"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-base font-semibold">
                  <Layers className="h-4 w-4 text-subtle" />
                  {f.name}
                </div>
                <ArrowRight className="h-4 w-4 text-subtle transition group-hover:translate-x-0.5 group-hover:text-foreground" />
              </div>
              <div className="mt-4">
                <span className="font-mono text-2xl font-semibold tabular-nums">{f.occupied}</span>
                <span className="ml-1 text-xs text-muted-foreground">{t("seatsOf", { count: f.total })}</span>
              </div>
              <OccupancyBar total={f.total} occupied={f.occupied} disabled={f.disabled} className="mt-3" />
            </Link>
          ))}
        </div>
      )}
      {caps.canGrantEditor && <OfficePermissions officeId={officeId} caps={caps} />}
    </div>
  );
}
