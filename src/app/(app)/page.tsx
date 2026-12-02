import Link from "next/link";
import { ArrowRight, Building2, MapPin } from "lucide-react";
import { requireUser } from "@/lib/auth/guards";
import { isAdmin, isSuperAdmin } from "@/lib/permissions";
import { groupOffices, listOfficesWithStats, type OfficeSummary } from "@/lib/offices/queries";
import { OccupancyBar, StatPill } from "@/components/offices/occupancy";
import { OfficeFormDialog } from "@/components/offices/office-form-dialog";
import { cn } from "@/lib/cn";
import { LoadDemoButton } from "./admin/demo-data-action";
import { getT } from "@/i18n/server";
import type { TranslatorFor } from "@/i18n/core";

// 列数随宽度 1 → 2 → 3 → 4，但不超过办公室总数（至少 2 列，免得一张卡片铺满整行）。
// 区域占的列数 = min(办公室数, 当前列数)。类名要写全，Tailwind 才能扫到。
const GRID_COLS = ["", "", "grid-cols-1 @xl:grid-cols-2", "grid-cols-1 @xl:grid-cols-2 @3xl:grid-cols-3", "grid-cols-1 @xl:grid-cols-2 @3xl:grid-cols-3 @5xl:grid-cols-4"];
const SPAN_XL = ["", "@xl:col-span-1", "@xl:col-span-2"];
const SPAN_3XL = ["", "@3xl:col-span-1", "@3xl:col-span-2", "@3xl:col-span-3"];
const SPAN_5XL = ["", "@5xl:col-span-1", "@5xl:col-span-2", "@5xl:col-span-3", "@5xl:col-span-4"];
function regionSpan(n: number, maxCols: number): string {
  return cn("col-span-1", SPAN_XL[Math.min(n, 2)], maxCols >= 3 && SPAN_3XL[Math.min(n, 3)], maxCols >= 4 && SPAN_5XL[Math.min(n, 4)]);
}

function OfficeCard({ office: o, t }: { office: OfficeSummary; t: TranslatorFor<"offices"> }) {
  return (
    <Link
      href={`/offices/${o.id}`}
      className="group flex min-w-0 flex-col rounded-2xl border border-border bg-surface p-5 transition hover:-translate-y-0.5 hover:border-border-strong hover:shadow-lift"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="flex min-w-0 items-center gap-1 text-xs text-subtle">
          <MapPin className="h-3 w-3 shrink-0" />
          <span className="truncate">{o.city}</span>
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-subtle transition group-hover:translate-x-0.5 group-hover:text-foreground" />
      </div>
      <div className="mt-2 truncate text-base font-semibold tracking-tight">{o.name}</div>
      {/* 没有地址也占一行，并排的卡片等高 */}
      <div className="mt-0.5 truncate text-xs text-muted-foreground">{o.address || "\u00a0"}</div>
      <div className="mt-auto flex items-baseline gap-4 pt-4">
        <div>
          <span className="font-mono text-2xl font-semibold tabular-nums">{o.occupied}</span>
          <span className="ml-1 text-xs text-muted-foreground">{t("seatsOf", { count: o.total })}</span>
        </div>
        <div className="text-xs text-muted-foreground">{t("floorCount", { count: o.floors.length })}</div>
      </div>
      <OccupancyBar total={o.total} occupied={o.occupied} disabled={o.disabled} className="mt-3" />
    </Link>
  );
}

export default async function HomePage() {
  const actor = await requireUser("/");
  const offices = await listOfficesWithStats();
  const groups = groupOffices(offices);
  const total = offices.reduce((a, o) => a + o.total, 0);
  const occupied = offices.reduce((a, o) => a + o.occupied, 0);
  const disabled = offices.reduce((a, o) => a + o.disabled, 0);
  const reserved = offices.reduce((a, o) => a + o.reserved, 0);
  const free = total - occupied - disabled - reserved;
  // 有区域名时每组都留标题行（没名字的组留空行），并排的卡片才对齐
  const showRegionTitles = groups.some((g) => g.region);
  const maxCols = Math.min(4, Math.max(2, offices.length));
  const t = await getT();
  const tOffices = await getT("offices");

  return (
    <div className="mx-auto max-w-6xl px-6 pb-24 pt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">{t("overview.title")}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("common.officeCount", { count: offices.length })} · {t("common.floorCount", { count: offices.reduce((a, o) => a + o.floors.length, 0) })}
          </p>
        </div>
        {isAdmin(actor.role) && <OfficeFormDialog mode="create" />}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatPill label={tOffices("stats.total")} value={total} />
        <StatPill label={tOffices("stats.occupied")} value={occupied} tone="info" />
        <StatPill label={tOffices("stats.free")} value={Math.max(0, free)} tone="success" />
        <StatPill label={tOffices("stats.reservedDisabled")} value={`${reserved} / ${disabled}`} tone="muted" />
      </div>

      {groups.length === 0 && (
        <div className="mt-10 rounded-2xl border border-dashed border-border-strong p-10 text-center">
          <Building2 className="mx-auto h-8 w-8 text-subtle" />
          <p className="mt-3 text-sm font-medium">{t("overview.empty")}</p>
          {isAdmin(actor.role) ? (
            <div className="mt-4 flex flex-wrap justify-center gap-2" data-tour="empty-create-office">
              <OfficeFormDialog mode="create" />
              {isSuperAdmin(actor.role) && <LoadDemoButton />}
            </div>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">{t("overview.askAdmin")}</p>
          )}
        </div>
      )}

      {/* 一张网格放下所有区域：区域按办公室数占列（subgrid 对齐），办公室少的区域并排，多的整行换行 */}
      {groups.length > 0 && (
        <div className="@container mt-10">
          <div className={cn("grid gap-x-3 gap-y-8", GRID_COLS[maxCols])}>
            {groups.map((g) => {
              const offices = g.cities.flatMap((c) => c.offices);
              return (
                <section key={g.region} className={cn("grid grid-cols-subgrid content-start gap-y-3", regionSpan(offices.length, maxCols))}>
                  {showRegionTitles && (
                    <h2 className="col-span-full h-7 border-b border-border text-sm font-semibold tracking-wide text-muted-foreground">{g.region}</h2>
                  )}
                  {offices.map((o) => (
                    <OfficeCard key={o.id} office={o} t={tOffices} />
                  ))}
                </section>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
