"use client";

/**
 * 导入名单向导：① 文件（上传 / 粘贴，模板在最前面）→ ② 对应列（自动识别，可手动改）→ ③ 预览变更 → ④ 完成。
 * 契约不变：parse 返回 rows + diff.hash；apply 事务内重算，hash 不等 → 409 preview_stale（自动重新预览）。
 */
import { useRef, useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ClipboardPaste, Download, FileUp, Loader2, Upload, XCircle } from "lucide-react";
import { api, ApiClientError, fetcher } from "@/lib/api-client";
import { errorMessage } from "@/lib/labels";
import { withBasePath } from "@/lib/base-path";
import type { ImportDiff, ImportMode, RowChange } from "@/lib/import/diff";
import { HEADER_LABELS, TEMPLATE_FIELDS, columnLetter, hasBlockingProblems, mappingProblems, type ColumnMapping, type MappingProblems, type ParsedSeatRow, type SeatRowField } from "@/lib/import/columns";
import { issueFix } from "@/lib/import/hints";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Steps } from "@/components/ui/steps";
import { cn } from "@/lib/cn";

type OfficeOpt = { id: string; name: string; city: string; region: string };
type ParseResponse = {
  officeId: string;
  mode: ImportMode;
  rows: ParsedSeatRow[];
  matched: SeatRowField[];
  unknownHeaders: string[];
  headers: string[];
  columns: ColumnMapping;
  sample: string[][];
  problems: MappingProblems;
  diff: ImportDiff | null;
};
type ApplyResponse = { batchId: string; summary: ImportDiff["summary"] };
type Step = "file" | "columns" | "preview" | "done";

const STEPS: { key: Step; label: string }[] = [
  { key: "file", label: "选择名单" },
  { key: "columns", label: "对应列" },
  { key: "preview", label: "预览变更" },
  { key: "done", label: "完成" },
];
const EMP_LABEL: Record<RowChange["employee"], string> = { create: "新建", update: "更新", reactivate: "复职", deactivate: "离职", unchanged: "—", none: "—" };
const SEAT_LABEL: Record<RowChange["seat"], string> = { assign: "落座", move: "移动", unassign: "释放", unchanged: "不变", none: "—" };
const IGNORE = "__ignore";

export function ImportWizard({
  defaultOfficeId,
  defaultFloorId,
  trigger,
  onDone,
  open: openProp,
  onOpenChange,
}: {
  defaultOfficeId?: string;
  /** 从楼层页打开：表里「楼层」留空的行按这一层匹配座位编号 */
  defaultFloorId?: string;
  /** 自定义触发按钮；受控打开（open/onOpenChange）且不传 trigger 时不渲染触发器 */
  trigger?: React.ReactNode;
  onDone?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [openState, setOpenState] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : openState;
  const setOpen = (o: boolean) => {
    if (!controlled) setOpenState(o);
    onOpenChange?.(o);
  };
  const [step, setStep] = useState<Step>("file");
  const [officeId, setOfficeId] = useState(defaultOfficeId ?? "");
  const [mode, setMode] = useState<ImportMode>("merge");
  const [source, setSource] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [headerRow, setHeaderRow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [parsed, setParsed] = useState<ParseResponse | null>(null);
  const [columns, setColumns] = useState<ColumnMapping>([]);
  const [result, setResult] = useState<ApplyResponse | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const { data: officesData } = useSWR<{ offices: OfficeOpt[] }>(open ? "/api/offices" : null, fetcher);
  const offices = officesData?.offices ?? [];
  // 只有一个办公室时默认选中它（派生，不用 effect）
  const effectiveOfficeId = officeId || (offices.length === 1 ? offices[0].id : "");
  const officeName = offices.find((o) => o.id === effectiveOfficeId)?.name;
  const hasInput = source === "file" ? Boolean(file) : Boolean(text.trim());

  function reset() {
    setStep("file");
    setFile(null);
    setText("");
    setParsed(null);
    setColumns([]);
    setResult(null);
    setHeaderRow(true);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function runParse(opts: { columns?: ColumnMapping | null; headerRow?: boolean; auto?: boolean } = {}) {
    if (!effectiveOfficeId) {
      toast.error("请先选择办公室");
      return;
    }
    if (!hasInput) {
      toast.error(source === "file" ? "请选择文件" : "请粘贴表格内容");
      return;
    }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("officeId", effectiveOfficeId);
      fd.append("mode", mode);
      if (defaultFloorId && effectiveOfficeId === defaultOfficeId) fd.append("floorId", defaultFloorId);
      if (source === "file" && file) fd.append("file", file);
      else fd.append("text", text);
      fd.append("headerRow", (opts.headerRow ?? headerRow) ? "1" : "0");
      if (opts.columns) fd.append("columns", JSON.stringify(opts.columns));
      const res = await api<ParseResponse>("/api/imports/parse", { method: "POST", body: fd });
      setParsed(res);
      setColumns(res.columns);
      // 自动识别有遗漏 / 不可用 → 先去对应列；手动对应后能预览就直接预览
      if (!res.diff) setStep("columns");
      else if (opts.auto && res.unknownHeaders.length > 0) setStep("columns");
      else setStep("preview");
    } catch (err) {
      toast.error(err instanceof ApiClientError ? (typeof err.body?.message === "string" ? err.body.message : errorMessage(err.code, "解析失败")) : "解析失败");
    } finally {
      setBusy(false);
    }
  }

  async function doApply() {
    if (!parsed?.diff) return;
    setBusy(true);
    try {
      const res = await api<ApplyResponse>("/api/imports/apply", {
        method: "POST",
        json: { officeId: parsed.officeId, mode: parsed.mode, rows: parsed.rows, expectedHash: parsed.diff.hash },
      });
      setResult(res);
      setStep("done");
      onDone?.();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "preview_stale") {
        toast.error(errorMessage(err.code));
        setBusy(false);
        await runParse({ columns });
        return;
      }
      toast.error(err instanceof ApiClientError ? errorMessage(err.code, "导入失败") : "导入失败");
    } finally {
      setBusy(false);
    }
  }

  const diff = parsed?.diff ?? null;
  const problems = mappingProblems(columns);
  const blocked = Boolean(diff?.errors.length);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) reset();
      }}
    >
      {(trigger || !controlled) && (
        <DialogTrigger asChild>
          {trigger ?? (
            <Button variant="outline" data-tour="import-roster">
              <Upload className="h-4 w-4" />
              导入名单
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent className="max-w-3xl" aria-describedby={undefined}>
        <DialogHeader className="gap-3 space-y-0">
          <DialogTitle>导入名单{defaultOfficeId && officeName ? <span className="ml-2 text-sm font-normal text-muted-foreground">{officeName}</span> : null}</DialogTitle>
          <Steps
            steps={STEPS}
            current={step}
            done={(k) => (step === "done" ? k !== "done" : k === "file" ? step !== "file" : k === "columns" ? Boolean(parsed) && step === "preview" : false)}
            onSelect={step === "done" ? undefined : setStep}
          />
        </DialogHeader>

        {step === "file" && (
          <div className="grid gap-4">
            <div className="flex flex-wrap items-end gap-3">
              {!defaultOfficeId && (
                <div className="min-w-56 flex-1 space-y-1.5">
                  <Label>办公室</Label>
                  <Select value={effectiveOfficeId} onValueChange={setOfficeId}>
                    <SelectTrigger>
                      <SelectValue placeholder="选择办公室" />
                    </SelectTrigger>
                    <SelectContent>
                      {offices.map((o) => (
                        <SelectItem key={o.id} value={o.id}>
                          {[o.region, o.city, o.name].filter(Boolean).join(" · ")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <Button variant="outline" asChild={Boolean(effectiveOfficeId)} disabled={!effectiveOfficeId} className={defaultOfficeId ? "" : "shrink-0"}>
                {effectiveOfficeId ? (
                  <a href={withBasePath(`/api/imports/template?officeId=${effectiveOfficeId}`)} download data-tour="import-template">
                    <Download className="h-4 w-4" />
                    下载模板（含本办公室座位清单）
                  </a>
                ) : (
                  <span>
                    <Download className="h-4 w-4" />
                    下载模板
                  </span>
                )}
              </Button>
            </div>

            <div className="grid gap-2">
              <div className="flex items-center gap-1 rounded-lg bg-muted p-1 text-sm">
                {(
                  [
                    { key: "file", label: "上传 Excel / CSV", icon: FileUp },
                    { key: "paste", label: "从表格粘贴", icon: ClipboardPaste },
                  ] as const
                ).map(({ key, label, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setSource(key)}
                    className={cn("flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition", source === key ? "bg-surface shadow-sm" : "text-muted-foreground hover:text-foreground")}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
              {source === "file" ? (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) setFile(f);
                  }}
                  className={cn(
                    "flex min-h-36 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-6 text-sm transition hover:bg-muted",
                    file || dragOver ? "border-info/60 bg-info/5" : "border-border-strong",
                  )}
                >
                  <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                  <FileUp className="h-6 w-6 text-subtle" />
                  {file ? (
                    <span>
                      {file.name} <span className="text-xs text-muted-foreground">（{Math.max(1, Math.round(file.size / 1024))} KB）</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">拖入或点击选择 .xlsx / .csv</span>
                  )}
                </label>
              ) : (
                <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} placeholder={"座位编号\t工号\t姓名\t部门\nA01\t00123456\t张三\t研发一部"} className="min-h-36 font-mono text-xs" />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <ModePicker mode={mode} onChange={setMode} />
              <Button onClick={() => void runParse({ auto: true, columns: null })} disabled={busy || !hasInput || !effectiveOfficeId}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                下一步
              </Button>
            </div>
          </div>
        )}

        {step === "columns" && parsed && (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <MappingAlerts problems={problems} noRows={parsed.rows.length === 0 && !hasBlockingProblems(parsed.problems)} />
              <label className="ml-auto flex items-center gap-2 text-muted-foreground">
                <Switch
                  checked={headerRow}
                  onCheckedChange={(v) => {
                    setHeaderRow(v);
                    void runParse({ headerRow: v, columns: null });
                  }}
                />
                第一行是表头
              </label>
            </div>
            <div className="max-h-[50vh] overflow-auto rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-10">列</TableHead>
                    {headerRow && <TableHead>表头</TableHead>}
                    <TableHead>示例</TableHead>
                    <TableHead className="w-44">导入为</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {parsed.headers.map((h, i) => {
                    const f = columns[i] ?? null;
                    const dup = f !== null && problems.duplicates.includes(f);
                    const samples = parsed.sample.map((r) => r[i]).filter(Boolean).slice(0, 3);
                    return (
                      <TableRow key={i} className={f ? "" : "text-muted-foreground"}>
                        <TableCell className="font-mono text-xs text-subtle">{columnLetter(i)}</TableCell>
                        {headerRow && <TableCell className="font-medium">{h || <span className="text-subtle">（空）</span>}</TableCell>}
                        <TableCell className="max-w-56 truncate text-xs">{samples.join(" · ") || "—"}</TableCell>
                        <TableCell>
                          <Select
                            value={f ?? IGNORE}
                            onValueChange={(v) => setColumns((cur) => cur.map((c, j) => (j === i ? (v === IGNORE ? null : (v as SeatRowField)) : c)))}
                          >
                            <SelectTrigger className={cn("h-8 text-xs", dup && "border-danger text-danger", !f && "text-muted-foreground")}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value={IGNORE}>不导入</SelectItem>
                              {TEMPLATE_FIELDS.map((k) => (
                                <SelectItem key={k} value={k}>
                                  {HEADER_LABELS[k]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <div className="flex justify-between gap-2">
              <Button variant="ghost" onClick={() => setStep("file")}>
                返回
              </Button>
              <Button onClick={() => void runParse({ columns })} disabled={busy || hasBlockingProblems(problems)}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                预览变更
              </Button>
            </div>
          </div>
        )}

        {step === "preview" && diff && parsed && (
          <div className="grid gap-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <Chip label="行" value={diff.summary.rows} />
              <Chip label="新建" value={diff.summary.created} tone="success" />
              <Chip label="更新" value={diff.summary.updated} />
              <Chip label="复职" value={diff.summary.reactivated} />
              <Chip label="离职" value={diff.summary.deactivated} tone="warning" />
              <Chip label="落座" value={diff.summary.assigned} tone="success" />
              <Chip label="移动" value={diff.summary.moved} />
              <Chip label="释放" value={diff.summary.unassigned} tone="warning" />
              <Chip label="不变" value={diff.summary.unchanged} />
            </div>

            {diff.errors.length > 0 && (
              <div className="max-h-48 overflow-y-auto rounded-xl border border-danger/30 bg-danger/5 p-3 text-xs">
                <div className="mb-1.5 flex items-center gap-1.5 font-medium text-danger">
                  <XCircle className="h-3.5 w-3.5" />
                  {diff.errors.length} 个错误，改好表格后重新上传
                </div>
                <ul className="space-y-1">
                  {diff.errors.map((e, i) => (
                    <li key={i} className="grid grid-cols-[4.5rem_1fr] gap-2">
                      <span className="font-mono text-muted-foreground">第 {e.rowNo} 行</span>
                      <span>
                        {e.message}
                        {issueFix(e.code) && <span className="block text-muted-foreground">→ {issueFix(e.code)}</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {diff.warnings.length > 0 && (
              <div className="max-h-32 overflow-y-auto rounded-xl border border-warning/40 bg-warning/5 p-3 text-xs">
                <div className="mb-1 flex items-center gap-1.5 font-medium text-warning">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {diff.warnings.length} 条提醒（不影响导入）
                </div>
                <ul className="space-y-0.5">
                  {diff.warnings.map((w, i) => (
                    <li key={i}>
                      {w.rowNo > 0 && <span className="font-mono text-muted-foreground">第 {w.rowNo} 行 </span>}
                      {w.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="max-h-72 overflow-auto rounded-xl border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-14">行</TableHead>
                    <TableHead>工号</TableHead>
                    <TableHead>姓名</TableHead>
                    <TableHead>员工</TableHead>
                    <TableHead>座位</TableHead>
                    <TableHead>说明</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {diff.changes.map((c) => (
                    <TableRow key={c.rowNo} className={c.employee === "unchanged" && (c.seat === "unchanged" || c.seat === "none") ? "opacity-50" : ""}>
                      <TableCell className="font-mono text-xs text-muted-foreground">{c.rowNo}</TableCell>
                      <TableCell className="font-mono text-xs">{c.employeeNo}</TableCell>
                      <TableCell>{c.name}</TableCell>
                      <TableCell>
                        <Tag kind={c.employee === "create" || c.employee === "reactivate" ? "success" : c.employee === "deactivate" ? "warning" : c.employee === "update" ? "info" : "muted"}>{EMP_LABEL[c.employee]}</Tag>
                      </TableCell>
                      <TableCell>
                        <Tag kind={c.seat === "assign" || c.seat === "move" ? "success" : c.seat === "unassign" ? "warning" : "muted"}>
                          {SEAT_LABEL[c.seat]}
                          {c.seatCode && c.seat !== "none" ? ` ${c.seatCode}` : ""}
                        </Tag>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {c.fields.length > 0 && <span>改：{c.fields.join("、")} </span>}
                        {c.from && <span>从 {c.from.floorName} {c.from.code} </span>}
                        {c.displaced && <span className="text-warning">挤出 {c.displaced.name}</span>}
                      </TableCell>
                    </TableRow>
                  ))}
                  {diff.unassigns.map((u) => (
                    <TableRow key={`u-${u.seatId}-${u.employeeId}`}>
                      <TableCell className="font-mono text-xs text-muted-foreground">—</TableCell>
                      <TableCell className="font-mono text-xs">{u.employeeNo}</TableCell>
                      <TableCell>{u.name}</TableCell>
                      <TableCell>
                        <Tag kind="muted">—</Tag>
                      </TableCell>
                      <TableCell>
                        <Tag kind="warning">释放 {u.code}</Tag>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {u.reason === "not_in_sheet" ? "不在表内（全量替换）" : u.reason === "blank_seat" ? "表内座位留空" : u.reason === "deactivated" ? "离职" : u.reason === "displaced" ? "座位被他人占用" : "清空座位"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="flex justify-between gap-2">
              <Button variant="ghost" onClick={() => setStep(blocked ? "file" : "columns")}>
                {blocked ? "重新选择文件" : "返回"}
              </Button>
              <Button onClick={doApply} disabled={busy || blocked || diff.changes.length + diff.unassigns.length === 0}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                确认导入
              </Button>
            </div>
          </div>
        )}

        {step === "done" && result && (
          <div className="grid gap-4">
            <div className="flex items-center gap-3 rounded-xl border border-success/30 bg-success/5 p-4">
              <CheckCircle2 className="h-6 w-6 text-success" />
              <div className="text-sm">
                <div className="font-medium">导入完成</div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  新建 {result.summary.created} · 更新 {result.summary.updated} · 复职 {result.summary.reactivated} · 离职 {result.summary.deactivated} · 落座 {result.summary.assigned} · 移动 {result.summary.moved} · 释放 {result.summary.unassigned}
                </div>
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setOpen(false)}>完成</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ModePicker({ mode, onChange }: { mode: ImportMode; onChange: (m: ImportMode) => void }) {
  const options: { key: ImportMode; label: string; title: string }[] = [
    { key: "merge", label: "合并", title: "只改表里出现的人和座位" },
    { key: "replace", label: "全量替换", title: "表就是全部：不在表内的人会被释放座位" },
  ];
  return (
    <div className="flex items-center gap-2 text-xs">
      <div className="flex items-center rounded-lg border border-border bg-muted p-0.5">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            title={o.title}
            onClick={() => onChange(o.key)}
            className={cn("h-7 rounded-md px-2.5 font-medium transition", mode === o.key ? "bg-surface text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {o.label}
          </button>
        ))}
      </div>
      <span className={cn("text-muted-foreground", mode === "replace" && "text-warning")}>{options.find((o) => o.key === mode)?.title}</span>
    </div>
  );
}

function MappingAlerts({ problems, noRows }: { problems: MappingProblems; noRows: boolean }) {
  const items: { tone: "danger" | "warning"; text: string }[] = [];
  if (problems.missingKey) items.push({ tone: "danger", text: "至少要有「工号」或「座位编号」一列" });
  for (const f of problems.duplicates) items.push({ tone: "danger", text: `「${HEADER_LABELS[f]}」对应了多列` });
  if (!problems.missingKey && problems.missingEmployeeNo) items.push({ tone: "warning", text: "没有工号列：只能清空座位，不能落座" });
  if (noRows) items.push({ tone: "warning", text: "没有读到数据行" });
  if (items.length === 0) return <span className="text-muted-foreground">按表头自动识别，有误可逐列修改</span>;
  return (
    <>
      {items.map((it, i) => (
        <span key={i} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5", it.tone === "danger" ? "bg-danger/10 text-danger" : "bg-warning/10 text-warning")}>
          {it.tone === "danger" ? <XCircle className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
          {it.text}
        </span>
      ))}
    </>
  );
}

function Chip({ label, value, tone }: { label: string; value: number; tone?: "success" | "warning" }) {
  return (
    <span className={cn("rounded-full border border-border px-2 py-0.5", value > 0 && tone === "success" && "border-success/40 text-success", value > 0 && tone === "warning" && "border-warning/40 text-warning")}>
      {label} <span className="font-mono">{value}</span>
    </span>
  );
}

function Tag({ kind, children }: { kind: "success" | "warning" | "info" | "muted"; children: React.ReactNode }) {
  const cls = kind === "success" ? "bg-success/10 text-success" : kind === "warning" ? "bg-warning/10 text-warning" : kind === "info" ? "bg-info/10 text-info" : "bg-muted text-muted-foreground";
  return <span className={cn("inline-block rounded-full px-2 py-0.5 text-[11px] font-medium", cls)}>{children}</span>;
}
