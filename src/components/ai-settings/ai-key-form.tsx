"use client";

import { useState, type ClipboardEvent, type FormEvent } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ExternalLink, Loader2, Sparkles, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import type { AiModelInfo } from "@/lib/llm/connect";
import { AI_PRESETS, CUSTOM_PRESET_ID, presetById, presetForKey, type AiPreset } from "@/lib/llm/presets";
import { BYOK_HEADER, GUEST_PRESETS, isPlausibleKey } from "@/lib/llm/byok-shared";
import type { AiSettingsView } from "@/lib/llm/admin";
import { clearGuestKey, rememberedGuestModels, rememberGuestModels, saveGuestKey, useGuestKey, type GuestKey } from "@/lib/ai/byok-client";
import { refreshAiStatus, useAiStatus } from "@/hooks/use-ai-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { describe } from "./advanced-dialog";
import { ModelPicker, ProviderMark, recommendedFor } from "./model-picker";

type Mode = "admin" | "guest";

/** 管理员的简表：有公网地址的预设（本机服务与自定义端点去完整页面）。 */
const ADMIN_PRESETS = AI_PRESETS.filter((p) => p.id !== CUSTOM_PRESET_ID && !p.local);
const optionsFor = (mode: Mode): readonly AiPreset[] => (mode === "guest" ? GUEST_PRESETS : ADMIN_PRESETS);

interface GuestConnectResult {
  preset: string;
  region: number;
  model: string;
  models: AiModelInfo[];
  listUnavailable: boolean;
}

/** 去「管理 → AI 模型」并带上当前页面（含查询串），设置完能回来。给 <Link href="/admin/ai"> 的 onClick 用。 */
export function useOpenAiSettings() {
  const pathname = usePathname();
  const router = useRouter();
  return (e?: { preventDefault(): void }) => {
    e?.preventDefault();
    router.push(`/admin/ai?back=${encodeURIComponent(`${pathname}${window.location.search}`)}`);
  };
}

/**
 * 紧凑的 AI key 表单：服务商 + key + 模型。粘贴 key 即连接（key 前缀认出别家时换到对的那家）。
 * admin：连接并保存到服务器（与「管理 → AI 模型」同一个接口与校验）；guest：演示访客自带 key，
 * 只存在本浏览器，服务器只核对、不保存。
 */
export function AiKeyForm({ mode, onConnected, autoFocus, className }: { mode: Mode; onConnected?: () => void; autoFocus?: boolean; className?: string }) {
  const router = useRouter();
  const openSettings = useOpenAiSettings();
  const options = optionsFor(mode);
  const [presetId, setPresetId] = useState(options[0].id);
  const preset = options.find((p) => p.id === presetId) ?? options[0];
  const [model, setModel] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const models = preset.models;
  const chosen = model && models.includes(model) ? model : models[0];

  function pickPreset(id: string) {
    setPresetId(id);
    setModel(null);
    setError(null);
  }

  async function connect(input: string) {
    const typed = input.trim();
    if (!isPlausibleKey(typed) || pending) return;
    // key 有明显前缀：换到它自己的服务商（服务器也会这么做，这里让界面跟上）
    const detected = presetForKey(typed);
    const target = detected && options.some((p) => p.id === detected.id) ? detected : preset;
    if (target.id !== preset.id) pickPreset(target.id);
    const wanted = target.id === preset.id && model ? model : null;
    setPending(true);
    setError(null);
    try {
      let connectedModel: string;
      let name = target.name;
      if (mode === "guest") {
        const r = await api<GuestConnectResult>("/api/ai/byok", { method: "POST", json: { preset: target.id }, headers: { [BYOK_HEADER.key]: typed } });
        const usable = wanted && (r.listUnavailable ? target.models.includes(wanted) : r.models.some((m) => m.id === wanted));
        connectedModel = r.preset === target.id && usable ? wanted : r.model;
        name = presetById(r.preset)?.name ?? name;
        rememberGuestModels(r.preset, r.models);
        saveGuestKey({ preset: r.preset, region: r.region, model: connectedModel, apiKey: typed });
      } else {
        const r = await api<{ preset: string; model: string; models: AiModelInfo[]; listUnavailable: boolean; settings: AiSettingsView }>("/api/admin/ai/connect", { method: "POST", json: { slot: "chat", preset: target.id, apiKey: typed } });
        connectedModel = r.model;
        name = presetById(r.preset)?.name ?? name;
        const usable = wanted && wanted !== r.model && r.preset === target.id && (r.listUnavailable || r.models.some((m) => m.id === wanted));
        if (usable) {
          const c = r.settings.chat;
          await api("/api/admin/ai", { method: "PUT", json: { slot: "chat", preset: c.preset ?? undefined, kind: c.kind, baseUrl: c.baseUrl, model: wanted } });
          connectedModel = wanted;
        }
        await refreshAiStatus();
        // 布局里算的助手状态（服务端组件）随之刷新
        router.refresh();
      }
      setKey("");
      toast.success(`已连接 ${name} · ${connectedModel}`);
      onConnected?.();
    } catch (e) {
      setError(describe(e, "连接失败"));
    } finally {
      setPending(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void connect(key);
  };
  // key 几乎总是整段粘贴：粘贴就是连接
  const paste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData("text").trim();
    if (!isPlausibleKey(text) || pending) return;
    e.preventDefault();
    setKey(text);
    void connect(text);
  };

  return (
    <form onSubmit={submit} className={cn("space-y-2", className)} data-ai-key-form>
      <div className="flex flex-wrap gap-2">
        <Select value={preset.id} onValueChange={pickPreset} disabled={pending}>
          <SelectTrigger className="h-9 min-w-0 flex-1 basis-36" aria-label="服务商">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {options.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                <span className="flex items-center gap-2">
                  <ProviderMark preset={p.id} name={p.name} className="h-5 w-5 rounded-md [&_img]:h-3 [&_img]:w-3" />
                  {p.name}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {models.length > 0 && (
          <Select value={chosen} onValueChange={setModel} disabled={pending}>
            <SelectTrigger className="h-9 min-w-0 flex-1 basis-36 font-mono text-xs" aria-label="模型">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {models.map((m) => (
                <SelectItem key={m} value={m}>
                  <span className="font-mono text-xs">{m}</span>
                  {preset.notes?.[m] && <span className="ml-2 text-xs text-muted-foreground">{preset.notes[m]}</span>}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <div className="flex gap-2">
        <Input
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            setError(null);
          }}
          onPaste={paste}
          disabled={pending}
          placeholder="粘贴 API key"
          aria-label={`${preset.name} API key`}
          type="password"
          name={`ai-key-${preset.id}`}
          autoComplete="new-password"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
          data-autofocus={autoFocus ? "" : undefined}
          className="h-9 min-w-0 flex-1 text-sm"
        />
        <Button type="submit" disabled={pending || !isPlausibleKey(key.trim())} className="h-9">
          {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          连接
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
      <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
        {preset.keyUrl ? (
          <a href={preset.keyUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-foreground">
            获取 key
            <ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          <span />
        )}
        {mode === "guest" ? (
          <span>key 只存在本浏览器</span>
        ) : (
          <Link href="/admin/ai" onClick={openSettings} className="hover:text-foreground">
            更多设置
          </Link>
        )}
      </div>
    </form>
  );
}

/** 访客已连接的 key：服务商、换模型、清除。 */
export function GuestKeyCard({ className }: { className?: string }) {
  const key = useGuestKey();
  if (!key) return null;
  const preset = presetById(key.preset);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-surface p-3", className)}>
      <ProviderMark preset={key.preset} name={preset?.name ?? key.preset} />
      <div className="min-w-0 flex-1 basis-28">
        <div className="truncate font-medium">{preset?.name ?? key.preset}</div>
        <div className="font-mono text-xs text-muted-foreground">•••• {key.apiKey.slice(-4)}</div>
      </div>
      <GuestModelMenu guestKey={key} />
      <Button variant="ghost" size="icon-sm" aria-label="清除 key" title="清除 key" onClick={() => clearGuestKey()}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

function GuestModelMenu({ guestKey }: { guestKey: GuestKey }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listed, setListed] = useState<AiModelInfo[]>(() => rememberedGuestModels(guestKey.preset));
  const preset = presetById(guestKey.preset);

  async function load() {
    if (listed.length || loading) return;
    setLoading(true);
    setError(null);
    try {
      const r = await api<GuestConnectResult>("/api/ai/byok", { method: "POST", json: { preset: guestKey.preset }, headers: { [BYOK_HEADER.key]: guestKey.apiKey } });
      rememberGuestModels(r.preset, r.models);
      setListed(r.models);
    } catch (e) {
      setError(describe(e, "无法列出模型"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) void load();
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="max-w-52" aria-label={`模型：${guestKey.model}`}>
          <span className="truncate font-mono">{guestKey.model}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))]">
        {loading ? (
          <div className="flex items-center gap-2 p-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            载入模型…
          </div>
        ) : (
          <>
            {error && <p className="px-1 pb-2 text-xs text-danger">{error}</p>}
            <ModelPicker
              models={listed}
              recommended={recommendedFor(preset)}
              value={guestKey.model}
              onChange={(id) => {
                setOpen(false);
                saveGuestKey({ ...guestKey, model: id });
              }}
            />
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * 需要 AI 却没有可用模型时放在原位的设置：访客 = 自带 key 表单；管理员 = 服务器 key 简表（+ 完整设置页链接）；
 * 其他人 = 一句话。
 */
export function AiSetupInline({ className, title = "连接 AI 模型" }: { className?: string; title?: string }) {
  const { ai, byok } = useAiStatus();
  if (!ai) return null;
  if (!byok && !ai.canConfigure) {
    return (
      <div className={cn("flex items-center gap-2 rounded-lg border border-dashed border-border-strong px-3 py-2 text-xs text-muted-foreground", className)}>
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-subtle" />
        AI 尚未配置，请联系管理员。
      </div>
    );
  }
  return (
    <div className={cn("rounded-xl border border-border p-3", className)}>
      <div className="mb-2 flex items-center gap-1.5 text-sm font-medium">
        <Sparkles className="h-3.5 w-3.5" />
        {title}
      </div>
      <AiKeyForm mode={byok ? "guest" : "admin"} />
    </div>
  );
}
