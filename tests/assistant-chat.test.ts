import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
const mocks = vi.hoisted(() => ({ complete: vi.fn(), tool: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/llm", () => ({}));
vi.mock("@/lib/assistant/service", () => ({ toolSchemas: { list_offices: z.object({}), preview_roster: z.object({}), preview_move: z.object({}) }, toolDescriptions: { list_offices: "list", preview_roster: "roster", preview_move: "move" }, runAssistantTool: mocks.tool }));
import { answerAssistant } from "@/lib/assistant/chat";
import { parsePastedTable } from "@/lib/import/parse";
import { createTranslator } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";
import { en } from "@/i18n/messages/en";
const reminder = (kind: "setup" | "ask-admin" | "guest-key") => createTranslator("zh", zh)(`ai.reminders.${kind}`);
const provider = { id: "openai-compatible" as const, model: "m", complete: (...a: unknown[]) => mocks.complete(...a) };
const actor = { id: "u", name: "用户", email: "user@example.com", employeeNo: "001", role: "ADMIN" as const, canChangePassword: false, guest: false };
const input = { message: "把文件中所有员工搬到 3F", history: [], officeId: "o1" };
const rows = parsePastedTable("工号,姓名\n" + Array.from({ length: 45 }, (_, i) => `${1000 + i},人员${i}`).join("\n")).rows;
beforeEach(() => { vi.resetAllMocks(); mocks.tool.mockResolvedValue({ proposal: { kind: "move" } }); });
describe("assistant file and tool boundaries", () => {
  it("passes every uploaded employee to the move tool, not just the model's sample", async () => {
    mocks.complete.mockResolvedValue({ text: JSON.stringify({ tool: "preview_uploaded_move", arguments: { sourceFloorId: "2F", targetFloorId: "3F" } }) });
    await answerAssistant(actor, input, provider, undefined, rows);
    expect(mocks.tool).toHaveBeenLastCalledWith(actor, "preview_move", expect.objectContaining({ employeeNos: rows.map((r) => r.employeeNo) }), undefined, expect.anything());
    expect(rows.length).toBe(45);
  });
  it("does not let the model replace the uploaded file with fabricated rows", async () => {
    mocks.complete.mockResolvedValue({ text: JSON.stringify({ tool: "preview_roster", arguments: { rows: [] } }) });
    const res = await answerAssistant(actor, input, provider, undefined, rows);
    expect(mocks.tool).toHaveBeenCalledTimes(1); // office context only
    expect(res.message).toContain("未完成");
  });
  it("does not expose proposal execution to the language model", async () => {
    mocks.complete.mockResolvedValue({ text: JSON.stringify({ tool: "execute_proposal", arguments: { confirm: true, token: "invented" } }) });
    const res = await answerAssistant(actor, input, provider);
    expect(mocks.tool).toHaveBeenCalledTimes(1); expect(res.message).toContain("未完成");
  });
  it("without a model: previews an uploaded file as a plain merge, otherwise points to the top-bar 「AI 模型」", async () => {
    const res = await answerAssistant(actor, input, null, undefined, rows);
    expect(res.message).toContain("AI 尚未配置");
    expect(mocks.tool).toHaveBeenCalledWith(actor, "preview_roster", expect.objectContaining({ mode: "merge" }), undefined, expect.anything());
    await expect(answerAssistant(actor, input, null)).rejects.toMatchObject({ status: 503, code: "ai_not_configured", extra: { message: reminder("setup") } });
    await expect(answerAssistant({ ...actor, role: "USER" }, input, null)).rejects.toMatchObject({ status: 503, extra: { message: reminder("ask-admin") } });
    await expect(answerAssistant({ ...actor, guest: true }, input, null)).rejects.toMatchObject({ status: 503, extra: { message: reminder("guest-key") } });
    for (const kind of ["setup", "ask-admin", "guest-key"] as const) expect(reminder(kind)).toContain("顶栏「AI 模型」");
  });
  it("answers in the user's language and asks the model to reply in it", async () => {
    const tEn = createTranslator("en", en);
    mocks.tool.mockResolvedValue({ offices: [] });
    mocks.complete.mockResolvedValue({ text: JSON.stringify({ message: "", tool: null }) });
    const res = await answerAssistant(actor, { ...input, message: "Which seats are free on 3F?" }, provider, undefined, undefined, tEn);
    expect(res.message).toBe("Tell me the office, the floor and what you'd like to do.");
    expect(mocks.complete.mock.calls[0][0].system).toContain("Always write \"message\" in English");
    await expect(answerAssistant(actor, input, null, undefined, undefined, tEn)).rejects.toMatchObject({ extra: { message: "AI isn't set up yet. Set it up in AI models at the top." } });
    mocks.complete.mockClear();
    await answerAssistant(actor, input, provider);
    expect(mocks.complete.mock.calls[0][0].system).toContain("Always write \"message\" in Simplified Chinese");
  });
});
