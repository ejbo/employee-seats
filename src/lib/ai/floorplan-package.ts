import { z } from "zod";
import { recognizedSchema } from "./floorplan";
/** A portable recognition draft, deliberately independent of database identities. */
export const floorplanPackageSchema = z.object({
  format: z.literal("office-floorplan"), version: z.literal(1),
  result: recognizedSchema,
  cmPerUnit: z.number().positive().max(50),
  image: z.object({ dataUrl: z.string().startsWith("data:image/jpeg;base64,").max(20_000_000), width: z.number().int().positive().max(30000), height: z.number().int().positive().max(30000) }),
});
