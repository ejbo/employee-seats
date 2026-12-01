"use server";

import { prisma } from "@/lib/db";
import { getActor } from "@/lib/auth/guards";

const PLACE_RE = /^\/offices\/([\w-]{1,64})(?:\/floors\/([\w-]{1,64}))?\/?$/;

/**
 * 「上海总部 · 3F」 for an office / floor path, for Jboo rich presence
 * (`Jboo.setActivity`). Null for any other path or a signed-out caller.
 */
export async function jbooPlaceLabel(pathname: string): Promise<string | null> {
  if (typeof pathname !== "string") return null;
  const m = PLACE_RE.exec(pathname);
  if (!m) return null;
  if (!(await getActor())) return null;
  const [, officeId, floorId] = m;
  if (floorId) {
    const floor = await prisma.floor.findUnique({
      where: { id: floorId },
      select: { name: true, officeId: true, office: { select: { name: true } } },
    });
    return floor && floor.officeId === officeId ? `${floor.office.name} · ${floor.name}` : null;
  }
  const office = await prisma.office.findUnique({ where: { id: officeId }, select: { name: true } });
  return office?.name ?? null;
}
