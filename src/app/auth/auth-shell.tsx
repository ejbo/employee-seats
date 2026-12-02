import { MapPinned } from "lucide-react";
import { LocaleToggle } from "@/components/shell/locale-toggle";

/** 登录 / 初始化 / 注册 / 出错页共用的外壳：右上角语言开关，内容居中。 */
export function AuthFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <LocaleToggle className="absolute right-3 top-3" />
      {children}
    </main>
  );
}

/** 登录 / 初始化 / 注册页：图标 + 标题 + 内容。 */
export function AuthShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <AuthFrame>
      <div className="animate-rise w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lift">
            <MapPinned className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        </div>
        {children}
      </div>
    </AuthFrame>
  );
}

export function firstParam(v: string | string[] | undefined): string {
  return Array.isArray(v) ? (v[0] ?? "") : (v ?? "");
}
