import type { NextConfig } from "next";

// 子路径部署：构建时设置 NEXT_BASE_PATH（如 "/seats"）。以 "/" 开头、无尾斜杠，
// 并与 AUTH_URL、反向代理的 location 保持一致（见 docs/deploy.md）。
// 根域名 / 本地开发不设置即可。
const basePath = process.env.NEXT_BASE_PATH || "";

const nextConfig: NextConfig = {
  ...(basePath ? { basePath } : {}),
  // 同一个变量同时驱动 Next 路由 basePath 和客户端 URL 前缀（withBasePath / AuthProvider / 路由处理器）。
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  // 自包含产物（.next/standalone/server.js），Docker 镜像只拷它，不装完整 node_modules。
  output: "standalone",
  // 以本项目为追踪根：避免在父目录还有 lockfile 时（monorepo / git worktree）把产物嵌套到子路径里。
  outputFileTracingRoot: __dirname,
  // 上传目录是运行时配置（UPLOAD_DIR），文件读写会让追踪器保守地带上整个工程；
  // 源码、文档、本地密钥与上传文件运行时都用不到，排除在产物之外。
  outputFileTracingExcludes: {
    "/*": [
      "./.env*",
      "./storage/**",
      "./src/**",
      "./docs/**",
      "./tests/**",
      "./scripts/**",
      "./deploy/**",
      "./.github/**",
      "./.claude/**",
      "./*.md",
      "./pnpm-lock.yaml",
      "./pnpm-workspace.yaml",
      "./tsconfig.json",
      "./eslint.config.mjs",
      "./vitest.config.mts",
      "./postcss.config.mjs",
      "./Dockerfile",
      "./docker-compose.yml",
    ],
  },
  // exceljs 是重度 CJS 包，保持外部化避免被打进 RSC bundle。
  serverExternalPackages: ["exceljs"],
};

export default nextConfig;
