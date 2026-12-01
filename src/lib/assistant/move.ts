import { compareSeatCodes, accountMatchKey, normalizeSeatCode } from "@/lib/employee-key";

export interface MoveSeat { id: string; code: string; status: string; employeeId: string | null }
export interface MovePerson { id: string; employeeNo: string; name: string; seatId: string; code: string }
export function planMove(people: MovePerson[], targets: MoveSeat[], codes?: string[]) {
  const errors: string[] = [];
  if (!people.length) errors.push("来源楼层没有符合条件的在职员工");
  const ids = new Set(people.map((p) => p.id));
  const sorted = codes ? people : [...people].sort((a, b) => compareSeatCodes(a.code, b.code) || (accountMatchKey(a.employeeNo) ?? "").localeCompare(accountMatchKey(b.employeeNo) ?? ""));
  const selected = codes ? codes.map((c) => targets.find((s) => normalizeSeatCode(s.code) === normalizeSeatCode(c))) : targets.filter((s) => s.status === "ACTIVE" && (!s.employeeId || ids.has(s.employeeId))).sort((a, b) => compareSeatCodes(a.code, b.code)).slice(0, people.length);
  if (codes && codes.length !== people.length) errors.push("目标编号数量必须与员工数量相同");
  if (selected.length < people.length) errors.push(`可用工位不足：需要 ${people.length} 个，只有 ${selected.length} 个`);
  const seen = new Set<string>();
  const assignments: { employeeId: string; employeeNo: string; name: string; fromId: string; fromCode: string; toId: string; toCode: string }[] = [];
  sorted.forEach((person, i) => {
    const target = selected[i];
    if (!target) { errors.push(`找不到 ${person.name} 的目标工位${codes?.[i] ? ` ${codes[i]}` : ""}`); return; }
    if (seen.has(target.id)) errors.push(`目标工位 ${target.code} 重复`);
    seen.add(target.id);
    if (target.status !== "ACTIVE") errors.push(`${target.code} 不是可分配工位`);
    if (target.employeeId && !ids.has(target.employeeId)) errors.push(`${target.code} 已被其他员工占用`);
    assignments.push({ employeeId: person.id, employeeNo: person.employeeNo, name: person.name, fromId: person.seatId, fromCode: person.code, toId: target.id, toCode: target.code });
  });
  return { assignments, errors: [...new Set(errors)] };
}
