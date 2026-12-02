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
import { I18nProvider } from "@/i18n/client";
import { htmlLang } from "@/i18n/config";
import { getLocale, getT, messagesFor } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("common");
  return {
    title: { default: t("appName"), template: `%s · ${t("appName")}` },
    description: t("appDescription"),
  };
}

// 在水合前就把 .dark 打上，避免深色偏好用户看到一闪白屏。
const themeScript = `(function(){try{var t=localStorage.getItem("seats-theme");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}if(t==="dark")document.documentElement.classList.add("dark")}catch(e){}})();`;

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // 只把数据库里仍然有效的会话交给客户端（用户已删除 / 停用时按未登录渲染）。
  const session = await auth();
  const live = session?.user?.id ? await getActor() : null;
  // 界面语言：cookie（中 / EN 开关）优先，否则按 Accept-Language；客户端只拿到当前语言的词典。
  const locale = await getLocale();
  // 接入 Jboo 时才有：嵌入检测（首帧前标记 <html>）、Jboo 应用 SDK（唯一的外部脚本）、桥接组件。
  const jboo = jbooSettings;
  return (
    <html lang={htmlLang(locale)} suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <head>
        <InlineScript html={themeScript} />
        {jboo && <InlineScript html={embeddedDetectScript} />}
        {jboo && <script async src={jboo.sdkUrl} data-app={jboo.appId} />}
      </head>
      <body className="min-h-full">
        <I18nProvider locale={locale} messages={messagesFor(locale)}>
          <ThemeProvider>
            <AuthProvider session={live ? session : null}>
              {children}
              <AppToaster />
              {jboo && <JbooBridge demo={isDemoMode} />}
            </AuthProvider>
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
