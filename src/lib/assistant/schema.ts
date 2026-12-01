import { z } from "zod";

export const rosterRowSchema = z.object({
  rowNo: z.number().int().min(1),
  seatCode: z.string().max(64).default(""), employeeNo: z.string().max(64).default(""),
  name: z.string().max(64).default(""), department: z.string().max(64).default(""),
  team: z.string().max(64).default(""), title: z.string().max(64).default(""),
  email: z.string().max(128).default(""), phone: z.string().max(32).default(""),
  note: z.string().max(500).default(""), floor: z.string().max(32).default(""), status: z.string().max(32).default(""),
});
export const moveInputSchema = z.object({
  sourceFloorId: z.string().min(1), targetFloorId: z.string().min(1),
  employeeNos: z.array(z.string().min(1).max(64)).min(1).max(2000).optional(),
  department: z.string().min(1).max(64).optional(),
  targetSeatCodes: z.array(z.string().min(1).max(32)).min(1).max(2000).optional(),
});
export interface AssistantProposal {
  token?: string;
  kind: "roster" | "move" | "layout";
  title: string;
  summary: Record<string, unknown>;
  changes: { name: string; from: string; to: string; detail?: string }[];
  errors: string[];
  warnings: string[];
  expiresAt?: string;
}
export interface AssistantReply {
  message: string;
  proposal?: AssistantProposal;
  download?: { filename: string; mime: string; base64: string };
}
