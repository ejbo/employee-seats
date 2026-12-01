import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { auth, isDemoMode, jbooSettings } from "@/lib/auth";
import { getActor } from "@/lib/auth/guards";
import { AuthProvider } from "@/components/auth-provider";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { AppToaster } from "@/components/app-toaster";
import { InlineScript } from "@/components/inline-script";
import { JbooBridge } from "@/components/jboo/jboo-bridge";
import { embeddedDetectScript } from "@/components/jboo/embedded";

export const metadata: Metadata = {
  title: { default: "座位图", template: "%s · 座位图" },
  description: "办公室座位图：查看与维护员工座位",
};

// 在水合前就把 .dark 打上，避免深色偏好用户看到一闪白屏。
const themeScript = `(function(){try{var t=localStorage.getItem("seats-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}if(t==="dark")document.documentElement.classList.add("dark")}catch(e){}})();`;

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // 只把数据库里仍然有效的会话交给客户端（用户已删除 / 停用时按未登录渲染）。
  const session = await auth();
  const live = session?.user?.id ? await getActor() : null;
  // 接入 Jboo 时才有：嵌入检测（首帧前标记 <html>）、Jboo 应用 SDK（唯一的外部脚本）、桥接组件。
  const jboo = jbooSettings;
  return (
    <html lang="zh-CN" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        <InlineScript html={themeScript} />
        {jboo && <InlineScript html={embeddedDetectScript} />}
        {jboo && <script async src={jboo.sdkUrl} data-app={jboo.appId} />}
      </head>
      <body className="min-h-full">
        <ThemeProvider>
          <AuthProvider session={live ? session : null}>
            {children}
            <AppToaster />
            {jboo && <JbooBridge demo={isDemoMode} />}
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
