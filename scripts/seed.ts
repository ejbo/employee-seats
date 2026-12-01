/**
 * 开发 / 演示种子：加载示例办公室（src/lib/demo）。不建登录账号：
 * 首次打开应用在 /auth/setup 创建超级管理员（或开发登录 + SUPER_ADMIN_EMAILS）。
 * 幂等：可重复执行，已加载的示例办公室原地重置；不碰非示例数据。生产环境需 --force。
 *
 *   pnpm db:seed            加载 / 重置示例数据
 *   pnpm db:seed --reset    先移除全部示例数据再加载
 *   pnpm db:seed --remove   只移除示例数据
 */
import { config as dotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { loadDemo, removeDemo } from "../src/lib/demo/writer";

dotenv({ path: ".env.local", override: false });
dotenv({ path: ".env", override: false });

if (process.env.NODE_ENV === "production" && !process.argv.includes("--force")) {
  console.error("拒绝在生产环境写入种子数据（如确需，加 --force）。");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });

async function main() {
  if (process.argv.includes("--remove")) {
    console.log("已移除示例数据：", await removeDemo(prisma));
    return;
  }
  if (process.argv.includes("--reset")) console.log("已移除示例数据：", await removeDemo(prisma));
  console.log("示例数据已加载：", await loadDemo(prisma));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
