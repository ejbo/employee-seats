"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { toast } from "sonner";
import { Ban, KeyRound, Loader2, MoreHorizontal, Pencil, Plus, RotateCcw, Search, Shuffle } from "lucide-react";
import { api, fetcher } from "@/lib/api-client";
import type { GlobalRole, OfficeRole } from "@/lib/permissions";
import { useFormat, useT } from "@/i18n/client";
import type { Translator } from "@/i18n/core";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

interface UserRow {
  id: string;
  name: string;
  email: string | null;
  employeeNo: string | null;
  role: GlobalRole;
  isActive: boolean;
  hasPassword: boolean;
  lastLoginAt: string | null;
  employee: { name: string; department: { name: string } | null } | null;
  grants: { role: OfficeRole; office: { id: string; name: string } }[];
}

const GLOBAL_ROLES: GlobalRole[] = ["USER", "ADMIN", "SUPER_ADMIN"];

function failed(t: Translator, err: unknown, fallback: string) {
  toast.error(t.error(err, fallback));
}

export function UserAdminTable({
  isSuper,
  selfId,
  passwordLogin,
}: {
  isSuper: boolean;
  selfId: string;
  /** 启用了本地账号：可以设置 / 重置密码。 */
  passwordLogin: boolean;
}) {
  const t = useT();
  const tu = useT("admin.users");
  const fmt = useFormat();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q.trim()), 250);
    return () => clearTimeout(timer);
  }, [q]);
  const { data, mutate, isLoading } = useSWR<{ items: UserRow[]; total: number }>(`/api/admin/users?q=${encodeURIComponent(debounced)}`, fetcher, { keepPreviousData: true });
  const [pending, setPending] = useState<string | null>(null);
  const [form, setForm] = useState<{ mode: "create" } | { mode: "edit"; user: UserRow } | null>(null);
  const [resetFor, setResetFor] = useState<UserRow | null>(null);
  const [disableFor, setDisableFor] = useState<UserRow | null>(null);

  const canManage = (u: UserRow) => u.id === selfId || isSuper || u.role === "USER";

  async function setRole(u: UserRow, role: GlobalRole) {
    setPending(u.id);
    try {
      await api(`/api/admin/users/${u.id}/role`, { method: "PUT", json: { role } });
      toast.success(tu("roleSet", { name: u.name, role: t(`labels.role.${role}`) }));
      await mutate();
    } catch (err) {
      failed(t, err, tu("changeFailed"));
    } finally {
      setPending(null);
    }
  }

  async function setActive(u: UserRow, isActive: boolean) {
    setPending(u.id);
    try {
      await api(`/api/admin/users/${u.id}`, { method: "PATCH", json: { isActive } });
      toast.success(isActive ? tu("enabled", { name: u.name }) : tu("disabled", { name: u.name }));
      setDisableFor(null);
      await mutate();
    } catch (err) {
      failed(t, err, t("errors.fallback"));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tu("searchPlaceholder")} className="pl-8" />
        </div>
        <Button onClick={() => setForm({ mode: "create" })}>
          <Plus className="h-4 w-4" />
          {tu("create")}
        </Button>
      </div>
      <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-surface">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{tu("col.user")}</TableHead>
              <TableHead>{tu("col.department")}</TableHead>
              <TableHead>{tu("col.role")}</TableHead>
              <TableHead>{tu("col.grants")}</TableHead>
              <TableHead>{tu("col.lastLogin")}</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.items.map((u) => (
              <TableRow key={u.id} className={u.isActive ? undefined : "opacity-60"}>
                <TableCell>
                  <div className="flex items-center gap-2 font-medium">
                    {u.name}
                    {!u.isActive && <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">{tu("inactive")}</span>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {[u.email, u.employeeNo].filter(Boolean).join(" · ") || "—"}
                  </div>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{u.employee?.department?.name ?? "—"}</TableCell>
                <TableCell>
                  {isSuper && u.id !== selfId ? (
                    <Select value={u.role} onValueChange={(v) => void setRole(u, v as GlobalRole)} disabled={pending === u.id}>
                      <SelectTrigger className="h-8 w-36 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {GLOBAL_ROLES.map((r) => (
                          <SelectItem key={r} value={r}>
                            {t(`labels.role.${r}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <span className={`rounded-full px-2 py-0.5 text-xs ${u.role === "USER" ? "bg-muted text-muted-foreground" : "bg-accent text-accent-foreground"}`}>{t(`labels.role.${u.role}`)}</span>
                  )}
                </TableCell>
                <TableCell className="text-xs">
                  {u.grants.length === 0 ? (
                    <span className="text-subtle">—</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {u.grants.map((g) => (
                        <Link key={g.office.id} href={`/offices/${g.office.id}`} className="rounded-full border border-border px-2 py-0.5 hover:bg-muted">
                          {g.office.name} · {t(`labels.officeRole.${g.role}`)}
                        </Link>
                      ))}
                    </div>
                  )}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{u.lastLoginAt ? fmt.dateTime(u.lastLoginAt, { dateStyle: "short", timeStyle: "short" }) : tu("neverSignedIn")}</TableCell>
                <TableCell className="text-right">
                  {canManage(u) && (
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={tu("actions")} disabled={pending === u.id}>
                          {pending === u.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreHorizontal className="h-4 w-4" />}
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-40">
                        <DropdownMenuItem onSelect={() => setForm({ mode: "edit", user: u })}>
                          <Pencil className="mr-2 h-4 w-4" />
                          {t("common.edit")}
                        </DropdownMenuItem>
                        {passwordLogin && u.email && (
                          <DropdownMenuItem onSelect={() => setResetFor(u)}>
                            <KeyRound className="mr-2 h-4 w-4" />
                            {u.hasPassword ? tu("resetPassword") : tu("setPassword")}
                          </DropdownMenuItem>
                        )}
                        {u.id !== selfId && (
                          <>
                            <DropdownMenuSeparator />
                            {u.isActive ? (
                              <DropdownMenuItem onSelect={() => setDisableFor(u)} className="text-danger">
                                <Ban className="mr-2 h-4 w-4" />
                                {tu("disable")}
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem onSelect={() => void setActive(u, true)}>
                                <RotateCcw className="mr-2 h-4 w-4" />
                                {tu("enable")}
                              </DropdownMenuItem>
                            )}
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {isLoading && !data && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center">
                  <Loader2 className="mx-auto h-4 w-4 animate-spin text-muted-foreground" />
                </TableCell>
              </TableRow>
            )}
            {data?.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                  {tu("empty")}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">{tu("total", { count: data?.total ?? 0 })}</p>

      {form && (
        <UserFormDialog
          key={form.mode === "edit" ? form.user.id : "create"}
          user={form.mode === "edit" ? form.user : null}
          passwordLogin={passwordLogin}
          onClose={() => setForm(null)}
          onSaved={() => void mutate()}
        />
      )}
      {resetFor && <ResetPasswordDialog user={resetFor} onClose={() => setResetFor(null)} onSaved={() => void mutate()} />}
      <ConfirmDialog
        open={disableFor !== null}
        onOpenChange={(o) => !o && setDisableFor(null)}
        title={disableFor ? tu("disableTitle", { name: disableFor.name }) : ""}
        description={tu("disableDescription")}
        confirmLabel={tu("disable")}
        destructive
        pending={pending !== null}
        onConfirm={() => (disableFor ? setActive(disableFor, false) : undefined)}
      />
    </div>
  );
}

function UserFormDialog({
  user,
  passwordLogin,
  onClose,
  onSaved,
}: {
  user: UserRow | null;
  passwordLogin: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [employeeNo, setEmployeeNo] = useState(user?.employeeNo ?? "");
  const t = useT();
  const tu = useT("admin.users");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      if (user) {
        await api(`/api/admin/users/${user.id}`, {
          method: "PATCH",
          json: { name, email: email.trim() || null, employeeNo: employeeNo.trim() || null },
        });
        toast.success(t("common.saved"));
      } else {
        await api("/api/admin/users", {
          method: "POST",
          json: { name, email, employeeNo: employeeNo.trim() || undefined, password: password || undefined },
        });
        toast.success(tu("created", { name: name || email }));
      }
      onSaved();
      onClose();
    } catch (err) {
      failed(t, err, t("common.saveFailed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{user ? tu("editTitle") : tu("create")}</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="user-name">{tu("name")}</Label>
              <Input id="user-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={64} required={Boolean(user)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="user-employee-no">{tu("employeeNo")}</Label>
              <Input id="user-employee-no" value={employeeNo} onChange={(e) => setEmployeeNo(e.target.value)} maxLength={32} placeholder={t("common.optional")} className="font-mono" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="user-email">{tu("email")}</Label>
            <Input id="user-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required={!user || user.hasPassword} />
          </div>
          {!user && passwordLogin && (
            <PasswordField id="user-password" label={tu("initialPassword")} value={password} onChange={setPassword} required={false} />
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {user ? t("common.save") : t("common.create")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ user, onClose, onSaved }: { user: UserRow; onClose: () => void; onSaved: () => void }) {
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const t = useT();
  const tu = useT("admin.users");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      await api(`/api/admin/users/${user.id}/password`, { method: "PUT", json: { password } });
      toast.success(tu("passwordSet", { name: user.name }));
      onSaved();
      onClose();
    } catch (err) {
      failed(t, err, tu("setFailed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>
            {user.hasPassword ? tu("resetPassword") : tu("setPassword")} · {user.name}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3">
          <PasswordField id="reset-password" label={tu("newPassword")} value={password} onChange={setPassword} required />
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={onClose} disabled={pending}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t("common.save")}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** 明文显示的密码框（管理员要把它转告本人），带「随机生成」。 */
function PasswordField({
  id,
  label,
  value,
  onChange,
  required,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  required: boolean;
}) {
  const tu = useT("admin.users");
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="new-password"
          placeholder={required ? tu("passwordRequired") : tu("passwordOptional")}
          minLength={value ? 8 : undefined}
          required={required}
          className="font-mono"
        />
        <Button type="button" variant="outline" size="icon" aria-label={tu("generate")} title={tu("generate")} onClick={() => onChange(randomPassword())}>
          <Shuffle className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";

function randomPassword(length = 12): string {
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}
