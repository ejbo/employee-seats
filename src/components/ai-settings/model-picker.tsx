"use client";

import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import { cn } from "@/lib/cn";
import { withBasePath } from "@/lib/base-path";
import { useFormat, useT } from "@/i18n/client";
import type { AiModelInfo } from "@/lib/llm/connect";
import { noteText, PRESETS_WITH_LOGO, type AiPreset, type ModelNote } from "@/lib/llm/presets";

/** 服务商标志：白底小方块（标志都是为浅色底画的，深色模式也保持白底）；没有标志的显示首字母。 */
export function ProviderMark({ preset, name, className }: { preset: string | null | undefined; name: string; className?: string }) {
  if (preset && PRESETS_WITH_LOGO.has(preset)) {
    return (
      <span aria-hidden className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white ring-1 ring-border", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element -- 本地静态 SVG，无需优化 */}
        <img src={withBasePath(`/providers/${preset}.svg`)} alt="" width={18} height={18} className="h-[18px] w-[18px]" />
      </span>
    );
  }
  return (
    <span aria-hidden className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted text-sm font-semibold text-muted-foreground", className)}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export interface ModelChoice {
  id: string;
  /** 说明代码（ai 词典 notes），显示时按语言换成文字 */
  note?: ModelNote;
}

/** 预设推荐的模型（识图槽位优先能看图的）。 */
export function recommendedFor(preset: AiPreset | undefined, vision = false): ModelChoice[] {
  if (!preset) return [];
  const ids = vision && preset.vision?.length ? [...preset.vision, ...preset.models.filter((m) => !preset.vision!.includes(m))] : preset.models;
  return ids.map((id) => ({ id, note: preset.notes?.[id] }));
}

/**
 * 选模型：推荐的排最前（这个 key 能用的才列；列不出模型时全部列出），其后是服务商列出的全部模型（新的在前）。
 * 输入可以搜索，也可以直接填一个不在列表里的模型 ID。
 */
export function ModelPicker({ models, recommended, value, onChange, disabled }: { models: AiModelInfo[]; recommended: ModelChoice[]; value: string; onChange: (id: string) => void; disabled?: boolean }) {
  const t = useT("ai");
  const format = useFormat();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const { picks, rest } = useMemo(() => {
    const usable = models.length ? recommended.filter((r) => models.some((m) => m.id === r.id)) : recommended;
    const all = value && !models.some((m) => m.id === value) && !usable.some((r) => r.id === value) ? [{ id: value }, ...models] : models;
    const matches = (id: string, extra?: string) => `${id} ${extra ?? ""}`.toLowerCase().includes(q);
    return { picks: usable.filter((r) => matches(r.id, noteText(r.note, t))), rest: all.filter((m) => !usable.some((r) => r.id === m.id) && matches(m.id, m.name)) };
  }, [models, recommended, value, q, t]);
  const released = (created: string) => format.date(created, { year: "numeric", month: "short" });
  const typed = query.trim();
  const canUseTyped = Boolean(typed) && !models.some((m) => m.id === typed) && !recommended.some((r) => r.id === typed);
  const row = "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-sm hover:bg-muted disabled:pointer-events-none";
  const heading = "px-3 pb-1 pt-2 text-xs font-medium text-muted-foreground";
  const option = (id: string, aside: string | undefined) => (
    <button key={id} type="button" role="option" aria-selected={id === value} disabled={disabled} onClick={() => onChange(id)} className={cn(row, id === value && "bg-accent font-medium text-accent-foreground")}>
      <span className="truncate font-mono text-[13px]">{id}</span>
      <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
        {aside}
        {id === value && <Check className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
  return (
    <div className="overflow-hidden rounded-lg border border-border">
      <div className="flex items-center gap-2 border-b border-border px-3">
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <input
          aria-label={t("picker.search")}
          placeholder={models.length ? t("picker.search") : t("picker.enterId")}
          value={query}
          disabled={disabled}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && canUseTyped) {
              e.preventDefault();
              onChange(typed);
              setQuery("");
            }
          }}
          className="w-full bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="max-h-64 overflow-y-auto pb-1" role="listbox" aria-label={t("picker.models")}>
        {canUseTyped && (
          <button type="button" className={cn(row, "mt-1")} onClick={() => { onChange(typed); setQuery(""); }}>
            {t("picker.useTyped", { id: typed })}
          </button>
        )}
        {picks.length > 0 && (
          <div role="group" aria-label={t("picker.recommended")}>
            <div className={heading}>{t("picker.recommended")}</div>
            {picks.map((r) => option(r.id, noteText(r.note, t)))}
          </div>
        )}
        {rest.length > 0 && (
          <div role="group" aria-label={t("picker.allModels")}>
            {picks.length > 0 ? <div className={heading}>{t("picker.all")}</div> : <div className="pt-1" />}
            {rest.map((m) => option(m.id, m.created && released(m.created)))}
          </div>
        )}
        {!picks.length && !rest.length && !canUseTyped && <div className="px-3 py-2 text-sm text-muted-foreground">{t("picker.none")}</div>}
      </div>
    </div>
  );
}
