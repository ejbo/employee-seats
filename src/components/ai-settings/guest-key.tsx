"use client";

import { useState, type ClipboardEvent, type FormEvent } from "react";
import { toast } from "sonner";
import { ChevronDown, ExternalLink, Loader2, Trash2 } from "lucide-react";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { useT } from "@/i18n/client";
import type { AiModelInfo } from "@/lib/llm/connect";
import { noteText, presetById, presetForKey, providerName } from "@/lib/llm/presets";
import { BYOK_HEADER, GUEST_PRESETS, isPlausibleKey } from "@/lib/llm/byok-shared";
import { clearGuestKey, rememberedGuestModels, rememberGuestModels, saveGuestKey, useGuestKey, type GuestKey } from "@/lib/ai/byok-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { describe } from "./advanced-dialog";
import { ModelPicker, ProviderMark, recommendedFor } from "./model-picker";

interface GuestConnectResult {
  preset: string;
  region: number;
  model: string;
  models: AiModelInfo[];
  listUnavailable: boolean;
}

/**
 * 公开演示的访客（DEMO_AI=byok）在顶栏「AI 模型」里用自己的 key：有 key 显示已连接的卡片，没有显示表单。
 * key 只存在本浏览器（lib/ai/byok-client.ts），服务器只核对、不保存。
 */
export function GuestKeySettings() {
  const key = useGuestKey();
  return key ? <GuestKeyCard /> : <GuestKeyForm autoFocus />;
}

/** 服务商 + 模型 + key。粘贴 key 即连接（key 前缀认出别家时换到对的那家）。 */
function GuestKeyForm({ autoFocus }: { autoFocus?: boolean }) {
  const t = useT("ai");
  const [presetId, setPresetId] = useState(GUEST_PRESETS[0].id);
  const preset = GUEST_PRESETS.find((p) => p.id === presetId) ?? GUEST_PRESETS[0];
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
    const target = detected && GUEST_PRESETS.some((p) => p.id === detected.id) ? detected : preset;
    if (target.id !== preset.id) pickPreset(target.id);
    const wanted = target.id === preset.id && model ? model : null;
    setPending(true);
    setError(null);
    try {
      const r = await api<GuestConnectResult>("/api/ai/byok", { method: "POST", json: { preset: target.id }, headers: { [BYOK_HEADER.key]: typed } });
      const usable = wanted && (r.listUnavailable ? target.models.includes(wanted) : r.models.some((m) => m.id === wanted));
      const connectedModel = r.preset === target.id && usable ? wanted : r.model;
      rememberGuestModels(r.preset, r.models);
      saveGuestKey({ preset: r.preset, region: r.region, model: connectedModel, apiKey: typed });
      setKey("");
      toast.success(t("dialog.connected", { name: providerName(r.preset, target.name, t), model: connectedModel }));
    } catch (e) {
      setError(describe(e, t, t("dialog.connectFailed")));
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
    <form onSubmit={submit} className="space-y-2" data-ai-key-form>
      <div className="flex flex-wrap gap-2">
        <Select value={preset.id} onValueChange={pickPreset} disabled={pending}>
          <SelectTrigger className="h-9 min-w-0 flex-1 basis-36" aria-label={t("guest.provider")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="max-h-72">
            {GUEST_PRESETS.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                <span className="flex items-center gap-2">
                  <ProviderMark preset={p.id} name={providerName(p.id, p.name, t)} className="h-5 w-5 rounded-md [&_img]:h-3 [&_img]:w-3" />
                  {providerName(p.id, p.name, t)}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {models.length > 0 && (
          <Select value={chosen} onValueChange={setModel} disabled={pending}>
            <SelectTrigger className="h-9 min-w-0 flex-1 basis-36 font-mono text-xs" aria-label={t("dialog.model")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              {models.map((m) => (
                <SelectItem key={m} value={m}>
                  <span className="font-mono text-xs">{m}</span>
                  {preset.notes?.[m] && <span className="ml-2 text-xs text-muted-foreground">{noteText(preset.notes[m], t)}</span>}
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
          placeholder={t("guest.pasteKey")}
          aria-label={`${providerName(preset.id, preset.name, t)} API key`}
          type="password"
          name={`ai-key-${preset.id}`}
          autoComplete="new-password"
          spellCheck={false}
          data-1p-ignore
          data-lpignore="true"
          autoFocus={autoFocus}
          className="h-9 min-w-0 flex-1 text-sm"
        />
        <Button type="submit" disabled={pending || !isPlausibleKey(key.trim())} className="h-9">
          {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {t("dialog.connect")}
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
            {t("dialog.getKey")}
            <ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          <span />
        )}
        <span>{t("guest.keyStaysHere")}</span>
      </div>
    </form>
  );
}

/** 访客已连接的 key：服务商、换模型、清除。 */
function GuestKeyCard({ className }: { className?: string }) {
  const t = useT("ai");
  const key = useGuestKey();
  if (!key) return null;
  const name = providerName(key.preset, key.preset, t);
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border bg-surface p-3", className)}>
      <ProviderMark preset={key.preset} name={name} />
      <div className="min-w-0 flex-1 basis-28">
        <div className="truncate font-medium">{name}</div>
        <div className="font-mono text-xs text-muted-foreground">•••• {key.apiKey.slice(-4)}</div>
      </div>
      <GuestModelMenu guestKey={key} />
      <Button variant="ghost" size="icon-sm" aria-label={t("guest.clearKey")} title={t("guest.clearKey")} onClick={() => clearGuestKey()}>
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

function GuestModelMenu({ guestKey }: { guestKey: GuestKey }) {
  const t = useT("ai");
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
      setError(describe(e, t, t("dialog.listFailed")));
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
        <Button variant="outline" size="sm" className="max-w-52" aria-label={t("dialog.modelLabel", { model: guestKey.model })}>
          <span className="truncate font-mono">{guestKey.model}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))]">
        {loading ? (
          <div className="flex items-center gap-2 p-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("dialog.loadingModels")}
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
