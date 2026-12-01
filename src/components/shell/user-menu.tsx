"use client";

import { useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import { toast } from "sonner";
import { ChevronDown, Compass, KeyRound, Loader2, LogOut, Sparkles } from "lucide-react";
import type { Actor } from "@/lib/auth/guards";
import { api, ApiClientError } from "@/lib/api-client";
import { errorMessage, ROLE_LABELS } from "@/lib/labels";
import { isAdmin } from "@/lib/permissions";
import { withBasePath } from "@/lib/base-path";
import { Button } from "@/components/ui/button";
import { useGuideStore } from "@/components/guide/guide-store";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function UserMenu({ user }: { user: Actor }) {
  const [pwOpen, setPwOpen] = useState(false);
  // 当前页面有指引时才出现（楼层页）
  const replayGuide = useGuideStore((s) => s.replay);
  async function logout() {
    // 服务端重定向不会自动带 basePath，让浏览器自己跳转到登录页。
    await signOut({ redirect: false });
    window.location.href = withBasePath("/auth/login");
  }
  const initial = user.name.slice(0, 1);
  const subtitle = user.email ?? user.employeeNo;
  return (
    <>
      {/* modal={false}：菜单关闭与对话框打开同时发生时，模态菜单会把 body 的 pointer-events 卡住。 */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 text-sm transition hover:bg-muted">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">
            {initial}
          </span>
          <span className="hidden max-w-32 truncate sm:inline">{user.name}</span>
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel>
            <div className="text-sm font-medium">{user.name}</div>
            {!user.guest && (
              <div className="mt-0.5 truncate text-xs text-muted-foreground">
                {subtitle ? `${subtitle} · ` : ""}
                {ROLE_LABELS[user.role]}
              </div>
            )}
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          {isAdmin(user.role) && (
            <DropdownMenuItem asChild>
              <Link href="/admin/ai">
                <Sparkles className="mr-2 h-4 w-4" />
                AI 模型
              </Link>
            </DropdownMenuItem>
          )}
          {replayGuide && (
            <DropdownMenuItem onSelect={() => replayGuide()}>
              <Compass className="mr-2 h-4 w-4" />
              使用指引
            </DropdownMenuItem>
          )}
          {user.canChangePassword && (
            <DropdownMenuItem onSelect={() => setPwOpen(true)}>
              <KeyRound className="mr-2 h-4 w-4" />
              修改密码
            </DropdownMenuItem>
          )}
          {/* 演示访客退出后会立刻被自动登录回来，没有意义 */}
          {!user.guest && (
            <DropdownMenuItem onSelect={() => void logout()}>
              <LogOut className="mr-2 h-4 w-4" />
              退出登录
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {user.canChangePassword && <ChangePasswordDialog open={pwOpen} onOpenChange={setPwOpen} />}
    </>
  );
}

function ChangePasswordDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  function change(o: boolean) {
    if (!o) {
      setCurrent("");
      setNext("");
      setMsg(null);
    }
    onOpenChange(o);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setMsg(null);
    try {
      await api("/api/me/password", { method: "PUT", json: { currentPassword: current, newPassword: next } });
      toast.success("密码已修改");
      change(false);
    } catch (err) {
      setMsg(err instanceof ApiClientError ? errorMessage(err.code, "修改失败") : "修改失败");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>修改密码</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="pw-current">当前密码</Label>
            <Input id="pw-current" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pw-next">新密码</Label>
            <Input
              id="pw-next"
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoComplete="new-password"
              placeholder="至少 8 位"
              minLength={8}
              required
            />
          </div>
          {msg && <p className="text-sm text-danger">{msg}</p>}
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="outline" onClick={() => change(false)} disabled={pending}>
              取消
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              保存
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
