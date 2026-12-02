/**
 * Transitional Chinese-only shims for code not yet converted to i18n. The text now lives in
 * src/i18n/messages (`labels` / `errors` namespaces); new code uses `t(`labels.role.${role}`)` and
 * `t.error(err, fallback)` from `useT()` / `getT()`. Delete this file once nothing imports it.
 */
import type { GlobalRole, OfficeRole } from "@/lib/permissions";
import zhLabels from "@/i18n/messages/zh/labels";
import zhErrors from "@/i18n/messages/zh/errors";

/** @deprecated `t(`labels.role.${role}`)` */
export const ROLE_LABELS: Record<GlobalRole, string> = zhLabels.role;

/** @deprecated `t(`labels.officeRole.${role}`)` */
export const OFFICE_ROLE_LABELS: Record<OfficeRole, string> = zhLabels.officeRole;

export type SeatStatus = "ACTIVE" | "RESERVED" | "DISABLED";
export type SeatState = "free" | "occupied" | "reserved" | "disabled";

/** @deprecated `t(`labels.seatStatus.${status}`)` */
export const SEAT_STATUS_LABELS: Record<SeatStatus, string> = zhLabels.seatStatus;

/** @deprecated `t(`labels.seatState.${state}`)` */
export const SEAT_STATE_LABELS: Record<SeatState, string> = zhLabels.seatState;

/** @deprecated `t.error(err, fallback)` — API error code → Chinese text. */
export function errorMessage(code: string | undefined, fallback: string = zhErrors.fallback): string {
  if (!code) return fallback;
  const codes: Record<string, string> = zhErrors.code;
  return Object.prototype.hasOwnProperty.call(codes, code) ? codes[code] : zhErrors.withCode.replace("{message}", fallback).replace("{code}", code);
}
