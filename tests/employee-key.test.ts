import { describe, expect, it } from "vitest";
import { accountMatchKey, canonicalAccountText, compareSeatCodes, normalizeEmployeeNo, normalizeSeatCode, sameAccount } from "@/lib/employee-key";

describe("accountMatchKey", () => {
  it("trims, drops internal whitespace, case-folds and folds fullwidth characters", () => {
    expect(accountMatchKey(" E-1001 ")).toBe("e-1001");
    expect(accountMatchKey("e - 1001")).toBe("e-1001");
    expect(accountMatchKey("Ｅ－１００１")).toBe("e-1001");
    expect(accountMatchKey("1024\t5678")).toBe("10245678");
  });
  it("makes no assumption about the format: prefixes and separators are significant", () => {
    expect(accountMatchKey("x10245678")).toBe("x10245678");
    expect(sameAccount("x10245678", "10245678")).toBe(false);
    expect(sameAccount("E1001", "E-1001")).toBe(false);
  });
  it("keeps leading zeros and returns null for empty input", () => {
    expect(accountMatchKey("00245678")).toBe("00245678");
    expect(sameAccount("10245678", "010245678")).toBe(false);
    expect(accountMatchKey("")).toBeNull();
    expect(accountMatchKey("   ")).toBeNull();
    expect(accountMatchKey(null)).toBeNull();
  });
  it("sameAccount compares keys", () => {
    expect(sameAccount("ABC-7", "abc-7")).toBe(true);
    expect(canonicalAccountText("Ａ B c")).toBe("abc");
  });
  it("normalizeEmployeeNo keeps case but drops whitespace", () => {
    expect(normalizeEmployeeNo(" AB 12 ")).toBe("AB12");
    expect(normalizeEmployeeNo("ＡＢ１２")).toBe("AB12");
  });
});

describe("seat codes", () => {
  it("normalizes fullwidth, whitespace and case", () => {
    expect(normalizeSeatCode(" a-01 ")).toBe("A-01");
    expect(normalizeSeatCode("Ａ－０１")).toBe("A-01");
  });
  it("sorts naturally", () => {
    expect(["A-10", "A-2", "A-1"].sort(compareSeatCodes)).toEqual(["A-1", "A-2", "A-10"]);
  });
});
