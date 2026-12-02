import { describe, expect, it } from "vitest";
import { signProposal, verifyProposal } from "@/lib/assistant/token";
import { planMove as plan, type MovePerson, type MoveSeat } from "@/lib/assistant/move";
import { createTranslator } from "@/i18n/core";
import { zh } from "@/i18n/messages/zh";
import { en } from "@/i18n/messages/en";
const t = createTranslator<typeof zh.assistant>("zh", zh, "assistant");
const planMove = (p: MovePerson[], s: MoveSeat[], codes?: string[]) => plan(p, s, codes, t);
const people: MovePerson[] = [{ id: "e1", employeeNo: "001", name: "甲", seatId: "old1", code: "N2" }, { id: "e2", employeeNo: "002", name: "乙", seatId: "old2", code: "N10" }];
const seats: MoveSeat[] = [{ id: "new10", code: "S10", status: "ACTIVE", employeeId: null }, { id: "new2", code: "S2", status: "ACTIVE", employeeId: null }];
describe("assistant move preview", () => {
  it("uses natural seat numbering for a complete floor move", () => {
    const p = planMove(people, seats);
    expect(p.errors).toEqual([]); expect(p.assignments.map((a) => a.toCode)).toEqual(["S2", "S10"]);
  });
  it("keeps explicit employee-to-seat ordering", () => {
    expect(planMove([...people].reverse(), seats, ["S10", "S2"]).assignments[0]).toMatchObject({ employeeId: "e2", toCode: "S10" });
  });
  it("blocks shortages, occupied, disabled and duplicate target seats", () => {
    expect(planMove(people, seats.slice(0, 1)).errors.length).toBeGreaterThan(0);
    expect(planMove(people, [{ ...seats[0], employeeId: "other" }, { ...seats[1], status: "DISABLED" }], ["S10", "S2"]).errors).toEqual(expect.arrayContaining(["S10 已被其他员工占用", "S2 不是可分配工位"]));
    expect(planMove(people, seats, ["S2", "S2"]).errors).toContain("目标工位 S2 重复");
  });
  it("reports problems in the request's language", () => {
    const tEn = createTranslator<typeof zh.assistant>("en", en, "assistant");
    expect(plan(people, seats, ["S2", "S2"], tEn).errors).toContain("Target seat S2 is used twice");
  });
  it("allows swaps within the moving group", () => {
    expect(planMove(people, [{ ...seats[0], employeeId: "e2" }, { ...seats[1], employeeId: "e1" }], ["S10", "S2"]).errors).toEqual([]);
  });
});
describe("signed previews", () => {
  it("binds exact payload, actor and expiry", () => {
    const signed = signProposal("a", { kind: "move", target: "3F" }, "secret", 1000);
    expect(verifyProposal(signed.token, "a", "secret", 1001).payload).toEqual({ kind: "move", target: "3F" });
    expect(() => verifyProposal(signed.token, "b", "secret", 1001)).toThrow("invalid_proposal");
    expect(() => verifyProposal(signed.token, "a", "secret", 901000)).toThrow("proposal_expired");
    const [data, signature] = signed.token.split(".");
    const modified = Buffer.from(Buffer.from(data, "base64url").toString().replace("3F", "9F")).toString("base64url");
    expect(() => verifyProposal(`${modified}.${signature}`, "a", "secret", 1001)).toThrow("invalid_proposal");
  });
  it("rejects invalid signatures and creates separate proposal identities", () => {
    const a = signProposal("a", {}, "secret"), b = signProposal("a", {}, "secret");
    expect(a.token).not.toBe(b.token);
    expect(() => verifyProposal(a.token, "a", "wrong")).toThrow("invalid_proposal");
    expect(() => verifyProposal("not.a.token", "a", "secret")).toThrow("invalid_proposal");
  });
});
