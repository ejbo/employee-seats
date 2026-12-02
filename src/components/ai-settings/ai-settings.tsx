"use client";

import { useState, type ClipboardEvent, type FormEvent } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { ChevronDown, Loader2, MoreHorizontal, Plus, Wand2 } from "lucide-react";
import { api, fetcher } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { useT } from "@/i18n/client";
import type { AiModelInfo } from "@/lib/llm/connect";
import { AI_PRESETS, CUSTOM_PRESET_ID, knownTextOnly, presetById, providerName, type AiPreset } from "@/lib/llm/presets";
import type { AiSettingsView, AiSlotView } from "@/lib/llm/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { refreshAiStatus } from "@/hooks/use-ai-status";
import { AdvancedDialog, describe } from "./advanced-dialog";
import { ModelPicker, ProviderMark, recommendedFor } from "./model-picker";

type Slot = "chat" | "vision";
const MIN_KEY_LENGTH = 8;
const FEATURED = AI_PRESETS.filter((p) => p.featured);
const MORE = AI_PRESETS.filter((p) => !p.featured && p.id !== CUSTOM_PRESET_ID);

/**
 * 顶栏「AI 模型」对话框里管理员看到的设置（全站唯一的 AI 配置处）：主模型 + 可选的识图模型（默认同主模型）。
 * 服务商一行一个，粘贴 key 即连接（key 前缀认出别家时连到对的那家）；本机模型服务填地址即连接；
 * 自定义端点与改地址走完整表单。
 */
export function AiSettings() {
  const t = useT("ai");
  const { data, mutate, error } = useSWR<AiSettingsView>("/api/admin/ai", fetcher);
  const apply = async (view: AiSettingsView) => {
    await mutate(view, { revalidate: false });
    // 用到 AI 状态的地方（助手、识别、提示语）随之刷新
    await refreshAiStatus();
  };
  if (error) return <p className="text-sm text-danger">{describe(error, t, t("dialog.loadFailed"))}</p>;
  if (!data) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> {t("dialog.loading")}
      </div>
    );
  }
  // 主模型已知不能看图（预设写明了）：识图同主模型时提醒另选
  const textOnly = data.chat.configured && knownTextOnly(data.chat.preset, data.chat.model) ? data.chat.model : null;
  return (
    <div className="space-y-8">
      <SlotSection slot="chat" view={data.chat} onChange={apply} />
      <SlotSection slot="vision" view={data.vision} onChange={apply} borrowFrom={data.chat.configured && data.chat.hasKey ? data.chat.preset : null} textOnlyMain={textOnly} />
    </div>
  );
}

/** borrowFrom：识图模型可以沿用主模型 key 的那家服务商；textOnlyMain：主模型已知不能看图（模型 id） */
function SlotSection({ slot, view, onChange, borrowFrom = null, textOnlyMain = null }: { slot: Slot; view: AiSlotView; onChange: (v: AiSettingsView) => Promise<void>; borrowFrom?: string | null; textOnlyMain?: string | null }) {
  const t = useT("ai");
  const [changing, setChanging] = useState(false);
  const [separate, setSeparate] = useState(false);
  const [switching, setSwitching] = useState(false);
  const same = slot === "vision" && view.source === "same" && !separate;

  async function setSame(next: boolean) {
    if (!next) return setSeparate(true);
    setSeparate(false);
    if (view.source !== "db") return;
    setSwitching(true);
    try {
      await onChange(await api<AiSettingsView>("/api/admin/ai", { method: "DELETE", json: { slot } }));
    } catch (e) {
      toast.error(describe(e, t));
    } finally {
      setSwitching(false);
    }
  }

  const connected = async (v: AiSettingsView) => {
    setChanging(false);
    setSeparate(false);
    await onChange(v);
  };
  const showCard = !same && (view.source === "db" || view.source === "env");
  const showList = !same && (view.source !== "db" || changing);
  return (
    <section aria-labelledby={`ai-${slot}`}>
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 id={`ai-${slot}`} className="flex items-baseline gap-2 text-sm font-semibold">
          {slot === "chat" ? t("dialog.chat") : t("dialog.vision")}
          <span className="text-xs font-normal text-muted-foreground">{slot === "chat" ? t("dialog.usesChat") : t("dialog.usesVision")}</span>
        </h2>
        {slot === "vision" && (
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            {switching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {t("dialog.sameAsChat")}
            <Switch checked={same} disabled={switching} onCheckedChange={(v) => void setSame(v)} />
          </label>
        )}
      </div>
      {same && textOnlyMain && (
        <p role="status" className="mt-2 text-sm text-warning">
          {t("dialog.textOnly", { model: textOnlyMain })}
        </p>
      )}
      {showCard && <CurrentCard slot={slot} view={view} changing={changing} onChangeProvider={() => setChanging((v) => !v)} onChange={onChange} />}
      {showList && <ProviderList slot={slot} current={view} borrowFrom={borrowFrom} onConnected={connected} />}
    </section>
  );
}

/** 当前生效的配置：服务商、模型（可直接换）、key 末位、测试连接。 */
function CurrentCard({ slot, view, changing, onChangeProvider, onChange }: { slot: Slot; view: AiSlotView; changing: boolean; onChangeProvider: () => void; onChange: (v: AiSettingsView) => Promise<void> }) {
  const t = useT("ai");
  const name = providerName(view.preset, view.name, t);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removePending, setRemovePending] = useState(false);
  const fromDb = view.source === "db";

  async function runTest() {
    setTesting(true);
    setTest(null);
    try {
      const r = await api<{ ms: number; reply: string }>("/api/admin/ai/test", { method: "POST", json: { slot } });
      setTest({ ok: true, text: `${t("dialog.tested", { seconds: (r.ms / 1000).toFixed(1) })}${r.reply ? ` · ${r.reply}` : ""}` });
    } catch (e) {
      setTest({ ok: false, text: describe(e, t, t("dialog.testFailed")) });
    } finally {
      setTesting(false);
    }
  }

  async function remove() {
    setRemovePending(true);
    try {
      await onChange(await api<AiSettingsView>("/api/admin/ai", { method: "DELETE", json: { slot } }));
      setRemoving(false);
    } catch (e) {
      toast.error(describe(e, t));
    } finally {
      setRemovePending(false);
    }
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-surface p-3">
        <ProviderMark preset={view.preset} name={name} />
        <div className="min-w-0 flex-1 basis-40">
          <div className="flex items-center gap-2 font-medium">
            <span className="truncate">{name}</span>
            {view.source === "env" && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">{t("dialog.env")}</span>}
          </div>
          {(view.baseUrl || view.keyHint) && (
            <div className="truncate text-xs text-muted-foreground">
              {view.baseUrl}
              {view.keyHint && <span className="font-mono"> · •••• {view.keyHint}</span>}
            </div>
          )}
        </div>
        {fromDb ? <ModelMenu slot={slot} view={view} onChange={onChange} /> : <span className="max-w-60 truncate rounded-md bg-muted px-2.5 py-1 font-mono text-xs">{view.model}</span>}
        <Button variant="outline" size="sm" onClick={() => void runTest()} disabled={testing}>
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
          {t("dialog.test")}
        </Button>
        {fromDb && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t("dialog.more")}>
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onChangeProvider}>{changing ? t("dialog.hideProviders") : t("dialog.changeProvider")}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setAdvanced(true)}>{t("dialog.addressAndKey")}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-danger" onSelect={() => setRemoving(true)}>
                {slot === "vision" ? t("dialog.useChatModel") : t("dialog.remove")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {view.keyUnreadable && <p role="alert" className="mt-2 text-sm text-danger">{t("dialog.keyUnreadable")}</p>}
      {test && <p role={test.ok ? "status" : "alert"} className={cn("mt-2 text-sm", test.ok ? "text-success" : "text-danger")}>{test.text}</p>}
      {advanced && <AdvancedDialog open={advanced} onOpenChange={setAdvanced} slot={slot} presetId={view.preset ?? CUSTOM_PRESET_ID} current={view} onSaved={(v) => void onChange(v)} />}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={slot === "vision" ? t("dialog.useChatTitle") : t("dialog.removeTitle", { name })}
        description={slot === "chat" ? t("dialog.removeHint") : undefined}
        confirmLabel={slot === "vision" ? t("dialog.confirm") : t("dialog.remove")}
        destructive={slot === "chat"}
        pending={removePending}
        onConfirm={remove}
      />
    </div>
  );
}

/** 模型菜单：打开时才向服务商要模型列表。 */
function ModelMenu({ slot, view, onChange }: { slot: Slot; view: AiSlotView; onChange: (v: AiSettingsView) => Promise<void> }) {
  const t = useT("ai");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const { data, error, isLoading } = useSWR<{ models: AiModelInfo[] }>(open ? ["ai-models", slot, view.preset, view.baseUrl, view.keyHint] : null, () => api("/api/admin/ai/models", { method: "POST", json: { slot } }), { revalidateOnFocus: false, shouldRetryOnError: false });

  async function pick(model: string) {
    setOpen(false);
    if (model === view.model) return;
    setSaving(true);
    try {
      await onChange(await api<AiSettingsView>("/api/admin/ai", { method: "PUT", json: { slot, preset: view.preset ?? undefined, kind: view.kind, baseUrl: view.baseUrl, model } }));
    } catch (e) {
      toast.error(describe(e, t));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-60" aria-label={t("dialog.modelLabel", { model: view.model })}>
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span className="truncate font-mono">{view.model}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))]">
        {isLoading ? (
          <div className="flex items-center gap-2 p-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{t("dialog.loadingModels")}</div>
        ) : (
          <>
            {error && <p className="px-1 pb-2 text-xs text-danger">{describe(error, t, t("dialog.listFailed"))}</p>}
            <ModelPicker models={data?.models ?? []} recommended={recommendedFor(presetById(view.preset), slot === "vision")} value={view.model} onChange={(id) => void pick(id)} />
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ProviderList({ slot, current, borrowFrom, onConnected }: { slot: Slot; current: AiSlotView; borrowFrom: string | null; onConnected: (v: AiSettingsView) => Promise<void> }) {
  const t = useT("ai");
  const [showMore, setShowMore] = useState(() => Boolean(borrowFrom && MORE.some((p) => p.id === borrowFrom)));
  const [custom, setCustom] = useState(false);
  const row = (p: AiPreset) => <ProviderRow key={p.id} slot={slot} preset={p} borrow={p.id === borrowFrom} onConnected={onConnected} />;
  return (
    <div className="mt-3">
      <ul className="divide-y divide-border border-y border-border" aria-label={t("dialog.providers")}>
        {FEATURED.map(row)}
        {showMore && MORE.map(row)}
      </ul>
      <div className="mt-3 flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)}>
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showMore && "rotate-180")} />
          {showMore ? t("dialog.less") : t("dialog.more")}
        </Button>
        <Button variant="outline" size="sm" onClick={() => setCustom(true)}>
          <Plus className="h-3.5 w-3.5" />
          {t("dialog.custom")}
        </Button>
      </div>
      {custom && <AdvancedDialog open={custom} onOpenChange={setCustom} slot={slot} presetId={CUSTOM_PRESET_ID} current={current.source === "db" && current.preset === CUSTOM_PRESET_ID ? current : null} onSaved={(v) => void onConnected(v)} />}
    </div>
  );
}

/** 一行一个服务商：粘贴 key 即连接；本机服务填地址点连接；borrow = 识图模型可直接沿用主模型的 key。 */
function ProviderRow({ slot, preset, borrow, onConnected }: { slot: Slot; preset: AiPreset; borrow: boolean; onConnected: (v: AiSettingsView) => Promise<void> }) {
  const t = useT("ai");
  const label = providerName(preset.id, preset.name, t);
  const [value, setValue] = useState(preset.noKey ? preset.baseUrl : "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect(input: string) {
    setPending(true);
    setError(null);
    try {
      const r = await api<{ preset: string; model: string; settings: AiSettingsView }>("/api/admin/ai/connect", { method: "POST", json: preset.noKey ? { slot, preset: preset.id, baseUrl: input } : { slot, preset: preset.id, apiKey: input || undefined } });
      const name = providerName(r.preset, presetById(r.preset)?.name ?? label, t);
      toast.success(r.preset !== preset.id ? t("dialog.detected", { name, model: r.model }) : t("dialog.connected", { name, model: r.model }));
      setValue(preset.noKey ? preset.baseUrl : "");
      await onConnected(r.settings);
    } catch (e) {
      setError(describe(e, t, t("dialog.connectFailed")));
    } finally {
      setPending(false);
    }
  }

  const typed = value.trim();
  const ready = preset.noKey ? Boolean(typed) : typed.length >= MIN_KEY_LENGTH || (borrow && !typed);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready && !pending) void connect(typed);
  };
  // key 几乎总是整段粘贴：粘贴就是连接
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    if (preset.noKey) return;
    const text = e.clipboardData.getData("text").trim();
    if (text.length < MIN_KEY_LENGTH || /\s/.test(text) || pending) return;
    e.preventDefault();
    setValue(text);
    void connect(text);
  };
  return (
    <li className="py-2.5" data-provider={preset.id}>
      <form onSubmit={submit} className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex w-36 min-w-0 items-center gap-2.5">
          <ProviderMark preset={preset.id} name={label} />
          <span className="truncate text-sm font-medium">{label}</span>
        </div>
        <Input
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(null); }}
          onPaste={paste}
          disabled={pending}
          placeholder={preset.noKey ? t("dialog.address") : borrow ? t("dialog.borrowKey") : "API key"}
          aria-label={`${label} ${preset.noKey ? t("dialog.address") : "API key"}`}
          name={`${preset.id}-${preset.noKey ? "url" : "key"}`}
          type={preset.noKey ? "text" : "password"}
          autoComplete={preset.noKey ? "off" : "new-password"}
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
          className="h-8 min-w-0 flex-1 basis-48 text-xs"
        />
        <div className="flex w-20 justify-end">
          {pending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-muted-foreground" />
          ) : ready || preset.noKey ? (
            <Button type="submit" size="sm" variant={preset.noKey ? "outline" : "default"} disabled={!ready}>{t("dialog.connect")}</Button>
          ) : preset.keyUrl ? (
            <a href={preset.keyUrl} target="_blank" rel="noreferrer" className="whitespace-nowrap text-xs text-muted-foreground hover:text-foreground">{t("dialog.getKey")}</a>
          ) : null}
        </div>
      </form>
      {error && <p role="alert" className="mt-1.5 text-xs text-danger sm:pl-[9.75rem]">{error}</p>}
    </li>
  );
}
