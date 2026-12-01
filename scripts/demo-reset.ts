/**
 * 演示模式的每晚重置：删掉访客建的数据，把示例办公室恢复原样（src/lib/demo/reset.ts）。
 * 幂等，可以在有人浏览时运行。只在 DEMO_MODE=true 时执行（或加 --force）。
 *
 *   pnpm demo:reset
 */
import path from "node:path";
import { config as dotenv } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { resetDemo } from "../src/lib/demo/reset";

dotenv({ path: ".env.local", override: false, quiet: true });
dotenv({ path: ".env", override: false, quiet: true });

const on = ["true", "1", "yes", "on"].includes((process.env.DEMO_MODE ?? "").trim().toLowerCase());
if (!on && !process.argv.includes("--force")) {
  console.error("DEMO_MODE 未开启，拒绝重置（如确需，加 --force）。");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("缺少 DATABASE_URL。");
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || "./storage");
  const started = Date.now();
  const r = await resetDemo(prisma, { uploadDir });
  const { sample, ...removed } = r;
  console.log(
    `[demo:reset] ${new Date().toISOString()} 用时 ${Date.now() - started} ms；移除`,
    removed,
    `；示例：${sample.offices} 个办公室、${sample.floors} 个楼层、${sample.seats} 个座位、${sample.employees} 名员工`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
