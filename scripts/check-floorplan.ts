/** Read-only smoke check: recognize a supplied image without writing to the database. */
import { config } from "dotenv";
import { readFile, writeFile } from "node:fs/promises";
config({ path: [".env.local", ".env"], quiet: true });
async function main() {
  const [filename, output] = process.argv.slice(2);
  if (!filename || !output) throw new Error("Usage: pnpm exec tsx scripts/check-floorplan.ts image.png output.json");
  const { isLLMConfigured, currentLLMConfig } = await import("../src/lib/llm");
  const { createTranslator } = await import("../src/i18n/core");
  const { zh } = await import("../src/i18n/messages/zh");
  const t = createTranslator("zh", zh);
  if (!(await isLLMConfigured("vision"))) { console.log("No vision model configured; live recognition skipped."); return; }
  if (filename === "--tiles") {
    const manifest = JSON.parse(await readFile(output, "utf8")) as { base: string; output: string; tiles: { file: string; box: { x: number; y: number; w: number; h: number } }[] };
    const { recognizeFloorPlan } = await import("../src/lib/ai/floorplan-recognize");
    const { mergeWorkstations } = await import("../src/lib/ai/workstations");
    const { recognizedSchema, normalizeRecognized } = await import("../src/lib/ai/floorplan");
    let result = normalizeRecognized(recognizedSchema.parse(JSON.parse(await readFile(manifest.base, "utf8"))));
    for (let i = 0; i < manifest.tiles.length; i++) {
      const tile = manifest.tiles[i];
      try {
        const saved = recognizedSchema.parse(JSON.parse(await readFile(`${manifest.output}.tile-${i + 1}.json`, "utf8")));
        result = { ...result, workstations: mergeWorkstations(result.workstations ?? [], saved.workstations ?? [], tile.box) };
        console.log(`Reused validated tile ${i + 1}`); continue;
      } catch { /* No valid cached recognition: call the model below. */ }
      console.log(`Refining tile ${i + 1}/${manifest.tiles.length}`);
      const detail = await recognizeFloorPlan({ image: { mime: "image/jpeg", base64: (await readFile(tile.file)).toString("base64") }, pass: "workstations", hints: "逐个识别桌面及编号，不要用规则网格估算不规则工位位置。只框桌面，不包含椅子。", t });
      await writeFile(`${manifest.output}.tile-${i + 1}.json`, JSON.stringify(detail.result));
      result = { ...result, workstations: mergeWorkstations(result.workstations ?? [], detail.result.workstations ?? [], tile.box) };
      await writeFile(manifest.output, JSON.stringify(result, null, 2));
      console.log(JSON.stringify({ tile: i + 1, detected: detail.result.workstations?.length, merged: result.workstations?.length ?? 0 }));
    }
    await writeFile(manifest.output, JSON.stringify(result, null, 2));
    return;
  }
  const { recognizeFloorPlan } = await import("../src/lib/ai/floorplan-recognize");
  const cfg = await currentLLMConfig("vision");
  console.log(`Read-only recognition check using ${cfg.provider} / ${cfg.model}`);
  const mime = filename.toLowerCase().endsWith(".png") ? "image/png" : filename.toLowerCase().endsWith(".webp") ? "image/webp" : "image/jpeg";
  const { result } = await recognizeFloorPlan({ image: { mime, base64: (await readFile(filename)).toString("base64") }, hints: process.env.FLOORPLAN_HINTS || "请逐个识别真实桌面和编号。尺寸标注先辨认单位（毫米 / 米 / 英尺英寸），不要猜真实比例。", t });
  await writeFile(output, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ rooms: result.rooms.length, areas: result.seatAreas?.length ?? 0, desks: result.workstations?.length ?? 0, readableCodes: result.workstations?.filter((s) => s.code).length ?? 0, lowConfidence: result.workstations?.filter((s) => s.confidence < 0.7).length ?? 0, output }, null, 2));
}
main().catch((e) => { console.error(e instanceof Error ? e.message : "Recognition failed"); process.exitCode = 1; });
