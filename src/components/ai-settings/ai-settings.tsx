"use client";

import { useState, type ClipboardEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { toast } from "sonner";
import { ChevronDown, Loader2, MoreHorizontal, Plus, Wand2 } from "lucide-react";
import { api, fetcher } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import type { AiModelInfo } from "@/lib/llm/connect";
import { AI_PRESETS, CUSTOM_PRESET_ID, presetById, type AiPreset } from "@/lib/llm/presets";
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

/** 每个槽位的模型给哪些功能用（标题旁一行小字）。 */
export const AI_USES: Record<Slot, string[]> = { chat: ["AI 助手"], vision: ["户型图识别", "照片生成物件"] };

/**
 * 「管理 → AI 模型」：主模型 + 可选的识图模型。服务商一行一个，粘贴 key 即连接（key 前缀认出别家时连到对的那家）；
 * 本机模型服务填地址即连接；自定义端点与改地址走完整表单。
 */
export function AiSettings({ readOnly }: { readOnly: boolean }) {
  const router = useRouter();
  const { data, mutate, error } = useSWR<AiSettingsView>("/api/admin/ai", fetcher);
  const apply = async (view: AiSettingsView) => {
    await mutate(view, { revalidate: false });
    // 「AI 助手」的状态在布局里算，刷新服务端组件；用到 AI 状态的地方也刷新
    await refreshAiStatus();
    router.refresh();
  };
  if (error) return <p className="mt-6 text-sm text-danger">{describe(error, "加载失败")}</p>;
  if (!data) {
    return (
      <div className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> 载入中…
      </div>
    );
  }
  return (
    <div className="mt-6 space-y-10">
      <SlotSection slot="chat" view={data.chat} readOnly={readOnly} onChange={apply} />
      <SlotSection slot="vision" view={data.vision} readOnly={readOnly} onChange={apply} borrowFrom={data.chat.configured && data.chat.hasKey ? data.chat.preset : null} />
    </div>
  );
}

/** borrowFrom：识图模型可以沿用主模型 key 的那家服务商 */
function SlotSection({ slot, view, readOnly, onChange, borrowFrom = null }: { slot: Slot; view: AiSlotView; readOnly: boolean; onChange: (v: AiSettingsView) => Promise<void>; borrowFrom?: string | null }) {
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
      toast.error(describe(e));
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
          {slot === "chat" ? "主模型" : "识图模型"}
          <span className="text-xs font-normal text-muted-foreground">{AI_USES[slot].join(" · ")}</span>
        </h2>
        {slot === "vision" && (
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            {switching && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            同主模型
            <Switch checked={same} disabled={readOnly || switching} onCheckedChange={(v) => void setSame(v)} />
          </label>
        )}
      </div>
      {showCard && <CurrentCard slot={slot} view={view} readOnly={readOnly} changing={changing} onChangeProvider={() => setChanging((v) => !v)} onChange={onChange} />}
      {showList && <ProviderList slot={slot} readOnly={readOnly} current={view} borrowFrom={borrowFrom} onConnected={connected} />}
    </section>
  );
}

/** 当前生效的配置：服务商、模型（可直接换）、key 末位、测试连接。 */
function CurrentCard({ slot, view, readOnly, changing, onChangeProvider, onChange }: { slot: Slot; view: AiSlotView; readOnly: boolean; changing: boolean; onChangeProvider: () => void; onChange: (v: AiSettingsView) => Promise<void> }) {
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
      setTest({ ok: true, text: `已连通 · ${(r.ms / 1000).toFixed(1)} s${r.reply ? ` · ${r.reply}` : ""}` });
    } catch (e) {
      setTest({ ok: false, text: describe(e, "测试失败") });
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
      toast.error(describe(e));
    } finally {
      setRemovePending(false);
    }
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-surface p-3">
        <ProviderMark preset={view.preset} name={view.name} />
        <div className="min-w-0 flex-1 basis-40">
          <div className="flex items-center gap-2 font-medium">
            <span className="truncate">{view.name}</span>
            {view.source === "env" && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">环境变量</span>}
          </div>
          {(view.baseUrl || view.keyHint) && (
            <div className="truncate text-xs text-muted-foreground">
              {view.baseUrl}
              {view.keyHint && <span className="font-mono"> · •••• {view.keyHint}</span>}
            </div>
          )}
        </div>
        {fromDb && !readOnly ? <ModelMenu slot={slot} view={view} onChange={onChange} /> : <span className="max-w-60 truncate rounded-md bg-muted px-2.5 py-1 font-mono text-xs">{view.model}</span>}
        <Button variant="outline" size="sm" onClick={() => void runTest()} disabled={readOnly || testing}>
          {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
          测试连接
        </Button>
        {fromDb && (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild disabled={readOnly}>
              <Button variant="ghost" size="icon-sm" aria-label="更多">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onChangeProvider}>{changing ? "收起服务商" : "更换服务商"}</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setAdvanced(true)}>地址与 key</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-danger" onSelect={() => setRemoving(true)}>
                {slot === "vision" ? "改为同主模型" : "移除"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {view.keyUnreadable && <p role="alert" className="mt-2 text-sm text-danger">保存的 API key 无法解密（AUTH_SECRET 变过），请重新输入。</p>}
      {test && <p role={test.ok ? "status" : "alert"} className={cn("mt-2 text-sm", test.ok ? "text-success" : "text-danger")}>{test.text}</p>}
      {advanced && <AdvancedDialog open={advanced} onOpenChange={setAdvanced} slot={slot} presetId={view.preset ?? CUSTOM_PRESET_ID} current={view} onSaved={(v) => void onChange(v)} />}
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        title={slot === "vision" ? "识图改用主模型？" : `移除 ${view.name}？`}
        description={slot === "chat" ? "保存的 key 会从服务器删除。" : undefined}
        confirmLabel={slot === "vision" ? "确定" : "移除"}
        destructive={slot === "chat"}
        pending={removePending}
        onConfirm={remove}
      />
    </div>
  );
}

/** 模型菜单：打开时才向服务商要模型列表。 */
function ModelMenu({ slot, view, onChange }: { slot: Slot; view: AiSlotView; onChange: (v: AiSettingsView) => Promise<void> }) {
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
      toast.error(describe(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-60" aria-label={`模型：${view.model}`}>
          {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          <span className="truncate font-mono">{view.model}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))]">
        {isLoading ? (
          <div className="flex items-center gap-2 p-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />载入模型…</div>
        ) : (
          <>
            {error && <p className="px-1 pb-2 text-xs text-danger">{describe(error, "无法列出模型")}</p>}
            <ModelPicker models={data?.models ?? []} recommended={recommendedFor(presetById(view.preset), slot === "vision")} value={view.model} onChange={(id) => void pick(id)} />
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ProviderList({ slot, readOnly, current, borrowFrom, onConnected }: { slot: Slot; readOnly: boolean; current: AiSlotView; borrowFrom: string | null; onConnected: (v: AiSettingsView) => Promise<void> }) {
  const [showMore, setShowMore] = useState(() => Boolean(borrowFrom && MORE.some((p) => p.id === borrowFrom)));
  const [custom, setCustom] = useState(false);
  const row = (p: AiPreset) => <ProviderRow key={p.id} slot={slot} preset={p} readOnly={readOnly} borrow={p.id === borrowFrom} onConnected={onConnected} />;
  return (
    <div className="mt-3">
      <ul className="divide-y divide-border border-y border-border" aria-label="服务商">
        {FEATURED.map(row)}
        {showMore && MORE.map(row)}
      </ul>
      <div className="mt-3 flex items-center justify-between gap-3">
        <Button variant="ghost" size="sm" aria-expanded={showMore} onClick={() => setShowMore((v) => !v)}>
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showMore && "rotate-180")} />
          {showMore ? "收起" : "更多"}
        </Button>
        <Button variant="outline" size="sm" disabled={readOnly} onClick={() => setCustom(true)}>
          <Plus className="h-3.5 w-3.5" />
          自定义
        </Button>
      </div>
      {custom && <AdvancedDialog open={custom} onOpenChange={setCustom} slot={slot} presetId={CUSTOM_PRESET_ID} current={current.source === "db" && current.preset === CUSTOM_PRESET_ID ? current : null} onSaved={(v) => void onConnected(v)} />}
    </div>
  );
}

/** 一行一个服务商：粘贴 key 即连接；本机服务填地址点连接；borrow = 识图模型可直接沿用主模型的 key。 */
function ProviderRow({ slot, preset, readOnly, borrow, onConnected }: { slot: Slot; preset: AiPreset; readOnly: boolean; borrow: boolean; onConnected: (v: AiSettingsView) => Promise<void> }) {
  const [value, setValue] = useState(preset.noKey ? preset.baseUrl : "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect(input: string) {
    setPending(true);
    setError(null);
    try {
      const r = await api<{ preset: string; model: string; settings: AiSettingsView }>("/api/admin/ai/connect", { method: "POST", json: preset.noKey ? { slot, preset: preset.id, baseUrl: input } : { slot, preset: preset.id, apiKey: input || undefined } });
      const name = presetById(r.preset)?.name ?? preset.name;
      toast.success(r.preset !== preset.id ? `这是 ${name} 的 key，已连接 ${name} · ${r.model}` : `已连接 ${name} · ${r.model}`);
      setValue(preset.noKey ? preset.baseUrl : "");
      await onConnected(r.settings);
    } catch (e) {
      setError(describe(e, "连接失败"));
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
          <ProviderMark preset={preset.id} name={preset.name} />
          <span className="truncate text-sm font-medium">{preset.name}</span>
        </div>
        <Input
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(null); }}
          onPaste={paste}
          disabled={readOnly || pending}
          placeholder={preset.noKey ? "地址" : borrow ? "沿用主模型的 key" : "API key"}
          aria-label={`${preset.name} ${preset.noKey ? "地址" : "API key"}`}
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
            <Button type="submit" size="sm" variant={preset.noKey ? "outline" : "default"} disabled={readOnly || !ready}>连接</Button>
          ) : preset.keyUrl ? (
            <a href={preset.keyUrl} target="_blank" rel="noreferrer" className="whitespace-nowrap text-xs text-muted-foreground hover:text-foreground">获取 key</a>
          ) : null}
        </div>
      </form>
      {error && <p role="alert" className="mt-1.5 text-xs text-danger sm:pl-[9.75rem]">{error}</p>}
    </li>
  );
}
