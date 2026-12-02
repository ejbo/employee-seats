import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);

export const officeInputSchema = z.object({
  region: text(64).default(""),
  city: text(64).min(1, "city is required"),
  name: text(64).min(1, "office name is required"),
  address: text(200).default(""),
  description: text(500).default(""),
  sortOrder: z.number().int().default(0),
});
export type OfficeInput = z.infer<typeof officeInputSchema>;
export const officePatchSchema = officeInputSchema.partial();

export const floorInputSchema = z.object({
  name: text(32).min(1, "floor name is required"),
  /** 画布宽高（cm） */
  width: z.number().int().min(500).max(50000).default(4000),
  height: z.number().int().min(500).max(50000).default(3000),
  gridSize: z.number().int().min(5).max(200).default(20),
  sortOrder: z.number().int().default(0),
});
export type FloorInput = z.infer<typeof floorInputSchema>;
export const floorPatchSchema = floorInputSchema.partial();

export const departmentInputSchema = z.object({
  name: text(64).min(1, "department name is required"),
  color: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, "color must be #RRGGBB")
    .optional(),
  sortOrder: z.number().int().optional(),
});
export const departmentPatchSchema = departmentInputSchema.partial();
