import "server-only";
/** MCP 工具清单：/api/mcp 的 tools/list 与「MCP 接入」页共用同一份（名称、说明、输入 JSON Schema）。 */
import { z } from "zod";
import { toolDescriptions, toolSchemas, type AssistantTool } from "./service";

export const executeSchema = z.object({ token: z.string().min(1).max(8_000_000), confirm: z.literal(true) });
export const fileSchema = z.object({ officeId: z.string().min(1), filename: z.string().max(200), base64: z.string().max(28_000_000), mode: z.enum(["merge", "replace"]).default("merge") });

export const MCP_INSTRUCTIONS = "先查询真实楼层/员工信息；修改必须先 preview，向用户展示全部变更并获得确认后才能 execute_proposal。上传图纸用 recognize_floorplan，再校准比例、preview_layout。";

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: { type: "object" };
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: boolean };
}

const schemaOf = (s: z.ZodType) => z.toJSONSchema(s, { target: "draft-7" }) as { type: "object" };

export function mcpToolDefinitions(): McpToolDefinition[] {
  return [
    ...Object.entries(toolSchemas).map(([name, schema]) => ({ name, description: toolDescriptions[name as AssistantTool], inputSchema: schemaOf(schema), annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: name === "recognize_floorplan" } })),
    { name: "preview_roster_file", description: "上传 CSV/XLSX 的 base64，预览全部花名册行与落座变更。", inputSchema: schemaOf(fileSchema), annotations: { readOnlyHint: true, openWorldHint: false } },
    { name: "execute_proposal", description: "执行用户已确认的预览 token。必须先向用户展示预览并取得确认；token 15 分钟过期，绑定当前用户，数据变化时拒绝执行。", inputSchema: schemaOf(executeSchema), annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } },
  ];
}
