"use client";

import { useEffect, useState } from "react";
import { Check, ExternalLink, Loader2, Wand2 } from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { useT } from "@/i18n/client";
import type { Translator } from "@/i18n/core";
import type { AiModelInfo } from "@/lib/llm/connect";
import { CUSTOM_PRESET_ID, presetById, providerName, type AiKind } from "@/lib/llm/presets";
import type { AiSettingsView, AiSlotView } from "@/lib/llm/admin";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModelPicker, ProviderMark, recommendedFor } from "./model-picker";

/** 报错给人看：服务端的话（已按请求的语言）优先，其次按错误码；fallback 缺省为通用的「操作失败」。 */
export const describe = (e: unknown, t: Pick<Translator, "error">, fallback?: string) =>
  e instanceof ApiClientError ? (typeof e.body?.message === "string" ? e.body.message : t.error(e, fallback)) : e instanceof Error ? e.message : t.error(null, fallback);

const sameAddress = (a: string, b: string) => a.trim().replace(/\/+$/, "") === b.trim().replace(/\/+$/, "");

type Discovery = { key: string; models: AiModelInfo[]; listUnavailable?: boolean; baseUrl?: string; error?: string };

/**
 * 完整表单：自定义端点（OpenAI / Anthropic 兼容），或改某个已连接服务商的地址 / key / 模型。
 * 地址与 key 停下 0.6 秒后自动列模型；没改地址时沿用已保存的 key（服务端按地址核对）。
 */
export function AdvancedDialog({ open, onOpenChange, slot, presetId, current, onSaved }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  slot: "chat" | "vision";
  /** 预设 id；自定义为 "custom" */
  presetId: string;
  /** 正在修改的已保存配置（新建自定义时为 null） */
  current: AiSlotView | null;
  onSaved: (view: AiSettingsView) => void;
}) {
  const t = useT("ai");
  const preset = presetById(presetId);
  const isCustom = presetId === CUSTOM_PRESET_ID;
  const [kind, setKind] = useState<AiKind>(current?.kind ?? preset?.kind ?? "openai");
  const [baseUrl, setBaseUrl] = useState(current?.baseUrl || preset?.baseUrl || "");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState(current?.model ?? "");
  const [discovery, setDiscovery] = useState<Discovery | null>(null);
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<"test" | "save" | null>(null);

  // 已保存的 key 只在接口风格与地址都没变时沿用
  const savedKeyUsable = Boolean(current?.hasKey) && current?.kind === kind && sameAddress(current?.baseUrl ?? "", baseUrl);
  const draftKey = `${kind}|${baseUrl.trim()}|${apiKey.trim()}`;
  const draft = { slot, preset: presetId, kind, baseUrl: baseUrl.trim(), apiKey: apiKey.trim() || undefined };
  const checking = open && Boolean(baseUrl.trim()) && discovery?.key !== draftKey;

  useEffect(() => {
    if (!open || !baseUrl.trim()) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const r = await api<{ models: AiModelInfo[]; baseUrl: string; listUnavailable?: boolean }>("/api/admin/ai/models", { method: "POST", json: { slot, preset: presetId, kind, baseUrl: baseUrl.trim(), apiKey: apiKey.trim() || undefined } });
        if (cancelled) return;
        setDiscovery({ key: draftKey, ...r });
        setModel((m) => m || recommendedFor(preset, slot === "vision").find((c) => r.models.some((x) => x.id === c.id))?.id || r.models[0]?.id || "");
      } catch (e) {
        if (!cancelled) setDiscovery({ key: draftKey, models: [], error: describe(e, t, t("dialog.connectFailed")) });
      }
    }, 600);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // draftKey 由 kind / baseUrl / apiKey 组成
  }, [open, draftKey]); // eslint-disable-line react-hooks/exhaustive-deps

  async function runTest() {
    setBusy("test");
    setTest(null);
    try {
      const r = await api<{ ms: number; reply: string }>("/api/admin/ai/test", { method: "POST", json: { ...draft, model } });
      setTest({ ok: true, text: `${t("dialog.tested", { seconds: (r.ms / 1000).toFixed(1) })}${r.reply ? ` · ${r.reply}` : ""}` });
    } catch (e) {
      setTest({ ok: false, text: describe(e, t, t("dialog.testFailed")) });
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setBusy("save");
    try {
      const view = await api<AiSettingsView>("/api/admin/ai", { method: "PUT", json: { ...draft, model } });
      onSaved(view);
      onOpenChange(false);
    } catch (e) {
      setTest({ ok: false, text: describe(e, t, t("dialog.saveFailed")) });
    } finally {
      setBusy(null);
    }
  }

  const name = isCustom ? t("dialog.custom") : providerName(presetId, current?.name ?? "", t);
  const listed = discovery?.key === draftKey ? discovery : null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5">
            <ProviderMark preset={isCustom ? null : presetId} name={name} />
            {name}
            {preset?.keyUrl && (
              <a href={preset.keyUrl} target="_blank" rel="noreferrer" className="ml-auto mr-8 flex items-center gap-1 text-xs font-normal text-muted-foreground hover:text-foreground">
                {t("dialog.getKey")} <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="ai-base-url">Base URL</Label>
              <Input id="ai-base-url" value={baseUrl} onChange={(e) => { setBaseUrl(e.target.value); setTest(null); }} placeholder="https://api.example.com/v1" autoComplete="off" spellCheck={false} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ai-kind">{t("dialog.api")}</Label>
              <select id="ai-kind" value={kind} onChange={(e) => { setKind(e.target.value as AiKind); setTest(null); }} className="block h-9 rounded-md border border-border bg-surface px-2 text-sm">
                <option value="openai">{t("dialog.openaiCompatible")}</option>
                <option value="anthropic">{t("dialog.anthropicCompatible")}</option>
              </select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ai-key">API key</Label>
            <Input
              id="ai-key"
              type="password"
              value={apiKey}
              onChange={(e) => { setApiKey(e.target.value); setTest(null); }}
              placeholder={savedKeyUsable ? (current?.keyHint ? `•••• ${current.keyHint}` : t("dialog.savedKey")) : preset?.noKey || isCustom ? t("dialog.keyOptional") : ""}
              autoComplete="new-password"
              spellCheck={false}
              data-1p-ignore
              data-lpignore="true"
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label>{t("dialog.model")}</Label>
              {checking ? (
                <span className="flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" />{t("dialog.connecting")}</span>
              ) : listed && !listed.error ? (
                <span className="flex items-center gap-1 text-xs text-success"><Check className="h-3 w-3" />{t("dialog.connectedShort")}</span>
              ) : null}
            </div>
            {listed?.error && <p role="alert" className="text-xs text-danger">{listed.error}</p>}
            <ModelPicker models={listed?.models ?? []} recommended={recommendedFor(isCustom ? undefined : preset, slot === "vision")} value={model} onChange={(id) => { setModel(id); setTest(null); }} />
          </div>
          {test && <p role={test.ok ? "status" : "alert"} className={test.ok ? "text-sm text-success" : "text-sm text-danger"}>{test.text}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={() => void runTest()} disabled={!model || !baseUrl.trim() || busy !== null}>
              {busy === "test" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
              {t("dialog.test")}
            </Button>
            <Button onClick={() => void save()} disabled={!model || !baseUrl.trim() || busy !== null}>
              {busy === "save" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t("dialog.save")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
