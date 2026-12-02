import "server-only";
/** MCP 工具清单（/api/mcp 的 tools/list：名称、说明、输入 JSON Schema）。 */
import { z } from "zod";
import { toolDescriptions, toolSchemas, type AssistantTool } from "./service";

export const executeSchema = z.object({ token: z.string().min(1).max(8_000_000), confirm: z.literal(true) });
export const fileSchema = z.object({ officeId: z.string().min(1), filename: z.string().max(200), base64: z.string().max(28_000_000), mode: z.enum(["merge", "replace"]).default("merge") });

export const MCP_INSTRUCTIONS = "Look up real floors and employees first. Every change starts with a preview: show the user all of it and get their confirmation before execute_proposal. For a floor plan image use recognize_floorplan, then confirm the scale and preview_layout.";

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
    { name: "preview_roster_file", description: "Upload a CSV/XLSX file as base64 and preview every roster row and seating change.", inputSchema: schemaOf(fileSchema), annotations: { readOnlyHint: true, openWorldHint: false } },
    { name: "execute_proposal", description: "Apply a preview token the user has confirmed. Always show the preview and get confirmation first; tokens expire after 15 minutes, are bound to the current user and are refused if the data changed.", inputSchema: schemaOf(executeSchema), annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false } },
  ];
}
