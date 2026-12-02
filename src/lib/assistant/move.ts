import type { TranslatorFor } from "@/i18n/core";
import { compareSeatCodes, accountMatchKey, normalizeSeatCode } from "@/lib/employee-key";

export interface MoveSeat { id: string; code: string; status: string; employeeId: string | null }
export interface MovePerson { id: string; employeeNo: string; name: string; seatId: string; code: string }
/** t：请求的语言（errors 直接显示在预览卡片上）。 */
export function planMove(people: MovePerson[], targets: MoveSeat[], codes: string[] | undefined, t: TranslatorFor<"assistant">) {
  const errors: string[] = [];
  if (!people.length) errors.push(t("move.noPeople"));
  const ids = new Set(people.map((p) => p.id));
  const sorted = codes ? people : [...people].sort((a, b) => compareSeatCodes(a.code, b.code) || (accountMatchKey(a.employeeNo) ?? "").localeCompare(accountMatchKey(b.employeeNo) ?? ""));
  const selected = codes ? codes.map((c) => targets.find((s) => normalizeSeatCode(s.code) === normalizeSeatCode(c))) : targets.filter((s) => s.status === "ACTIVE" && (!s.employeeId || ids.has(s.employeeId))).sort((a, b) => compareSeatCodes(a.code, b.code)).slice(0, people.length);
  if (codes && codes.length !== people.length) errors.push(t("move.countMismatch"));
  if (selected.length < people.length) errors.push(t("move.notEnoughSeats", { need: people.length, have: selected.length }));
  const seen = new Set<string>();
  const assignments: { employeeId: string; employeeNo: string; name: string; fromId: string; fromCode: string; toId: string; toCode: string }[] = [];
  sorted.forEach((person, i) => {
    const target = selected[i];
    if (!target) { errors.push(codes?.[i] ? t("move.noTargetCode", { name: person.name, code: codes[i] }) : t("move.noTarget", { name: person.name })); return; }
    if (seen.has(target.id)) errors.push(t("move.duplicateTarget", { code: target.code }));
    seen.add(target.id);
    if (target.status !== "ACTIVE") errors.push(t("move.notAssignable", { code: target.code }));
    if (target.employeeId && !ids.has(target.employeeId)) errors.push(t("move.occupied", { code: target.code }));
    assignments.push({ employeeId: person.id, employeeNo: person.employeeNo, name: person.name, fromId: person.seatId, fromCode: person.code, toId: target.id, toCode: target.code });
  });
  return { assignments, errors: [...new Set(errors)] };
}
