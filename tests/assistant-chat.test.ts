import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
const mocks = vi.hoisted(() => ({ complete: vi.fn(), tool: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/llm", () => ({ isLLMConfigured: () => true, getProvider: () => ({ complete: mocks.complete }) }));
vi.mock("@/lib/assistant/service", () => ({ toolSchemas: { list_offices: z.object({}), preview_roster: z.object({}), preview_move: z.object({}) }, toolDescriptions: { list_offices: "list", preview_roster: "roster", preview_move: "move" }, runAssistantTool: mocks.tool }));
import { answerAssistant } from "@/lib/assistant/chat";
import { parsePastedTable } from "@/lib/import/parse";
const actor = { id: "u", name: "用户", email: "user@example.com", employeeNo: "001", role: "ADMIN" as const, canChangePassword: false, guest: false };
const input = { message: "把文件中所有员工搬到 3F", history: [], officeId: "o1" };
const rows = parsePastedTable("工号,姓名\n" + Array.from({ length: 45 }, (_, i) => `${1000 + i},人员${i}`).join("\n")).rows;
beforeEach(() => { vi.resetAllMocks(); mocks.tool.mockResolvedValue({ proposal: { kind: "move" } }); });
describe("assistant file and tool boundaries", () => {
  it("passes every uploaded employee to the move tool, not just the model's sample", async () => {
    mocks.complete.mockResolvedValue({ text: JSON.stringify({ tool: "preview_uploaded_move", arguments: { sourceFloorId: "2F", targetFloorId: "3F" } }) });
    await answerAssistant(actor, input, undefined, rows);
    expect(mocks.tool).toHaveBeenLastCalledWith(actor, "preview_move", expect.objectContaining({ employeeNos: rows.map((r) => r.employeeNo) }), undefined);
    expect(rows.length).toBe(45);
  });
  it("does not let the model replace the uploaded file with fabricated rows", async () => {
    mocks.complete.mockResolvedValue({ text: JSON.stringify({ tool: "preview_roster", arguments: { rows: [] } }) });
    const res = await answerAssistant(actor, input, undefined, rows);
    expect(mocks.tool).toHaveBeenCalledTimes(1); // office context only
    expect(res.message).toContain("未完成");
  });
  it("does not expose proposal execution to the language model", async () => {
    mocks.complete.mockResolvedValue({ text: JSON.stringify({ tool: "execute_proposal", arguments: { confirm: true, token: "invented" } }) });
    const res = await answerAssistant(actor, input);
    expect(mocks.tool).toHaveBeenCalledTimes(1); expect(res.message).toContain("未完成");
  });
});
