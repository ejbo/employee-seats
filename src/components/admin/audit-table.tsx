"use client";

import { useEffect, useState } from "react";
import useSWR from "swr";
import { ChevronLeft, ChevronRight, Loader2, Search } from "lucide-react";
import { fetcher } from "@/lib/api-client";
import { useFormat, useT } from "@/i18n/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface AuditRow {
  id: string;
  action: string;
  summary: string;
  actorName: string;
  actorLabel: string;
  officeName: string | null;
  floorName: string | null;
  batchId: string | null;
  createdAt: string;
}

/** Action filter: audit action codes are "<group>.<verb>"; the API filters by prefix. Labels: admin.audit.group.*, action.* */
const ACTION_GROUPS = ["seat", "layout", "import", "employee", "permission", "user", "office", "floor", "assistant", "ai"] as const;

const PAGE_SIZE = 50;

export function AuditTable({ offices, officeId: fixedOffice }: { offices: { id: string; name: string }[]; officeId?: string }) {
  const [officeId, setOfficeId] = useState(fixedOffice ?? "all");
  const [action, setAction] = useState("all");
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [page, setPage] = useState(1);
  const t = useT("admin.audit");
  const fmt = useFormat();
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(timer);
  }, [q]);
  const params = new URLSearchParams();
  if (officeId !== "all") params.set("officeId", officeId);
  if (action !== "all") params.set("action", action);
  if (debounced) params.set("q", debounced);
  params.set("page", String(page));
  params.set("pageSize", String(PAGE_SIZE));
  const { data, isLoading } = useSWR<{ items: AuditRow[]; total: number }>(`/api/audit?${params.toString()}`, fetcher, { keepPreviousData: true });
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder={t("searchPlaceholder")}
            className="pl-8"
          />
        </div>
        {!fixedOffice && (
          <Select
            value={officeId}
            onValueChange={(v) => {
              setOfficeId(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("allOffices")}</SelectItem>
              {offices.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select
          value={action}
          onValueChange={(v) => {
            setAction(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("allActions")}</SelectItem>
            {ACTION_GROUPS.map((g) => (
              <SelectItem key={g} value={`${g}.`}>
                {t(`group.${g}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-40">{t("col.time")}</TableHead>
              <TableHead className="w-24">{t("col.action")}</TableHead>
              <TableHead>{t("col.summary")}</TableHead>
              <TableHead className="w-36">{t("col.place")}</TableHead>
              <TableHead className="w-44">{t("col.actor")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.items.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">{fmt.dateTime(r.createdAt, { dateStyle: "short", timeStyle: "medium" })}</TableCell>
                <TableCell>
                  <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-xs">{t.maybe(`action.${r.action}`) ?? r.action}</span>
                </TableCell>
                <TableCell className="text-sm">{r.summary}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{[r.officeName, r.floorName].filter(Boolean).join(" · ") || "—"}</TableCell>
                <TableCell className="max-w-44 text-xs">
                  <div>{r.actorName}</div>
                  {r.actorLabel && <div className="truncate text-muted-foreground">{r.actorLabel}</div>}
                </TableCell>
              </TableRow>
            ))}
            {isLoading && !data && (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin text-muted-foreground" />
                </TableCell>
              </TableRow>
            )}
            {data?.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                  {t("empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
        <span>{t("total", { count: data?.total ?? 0 })}</span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label={t("prev")}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="font-mono">
            {page} / {pages}
          </span>
          <Button variant="ghost" size="icon-sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label={t("next")}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
