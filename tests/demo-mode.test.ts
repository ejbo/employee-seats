import { describe, expect, it } from "vitest";
import {
  bodyTooLarge,
  effectiveFileLimits,
  guestMayManageFloor,
  guestOfficeAccess,
  guestOfficeCapabilities,
  isGuestAccount,
  isSampleDepartment,
  isSampleEmployeeKey,
  resolveDemoSettings,
  sampleFloorNames,
  type DemoEnvInput,
} from "@/lib/demo/mode";
import { DEMO_OFFICES, DEMO_DEPARTMENTS, buildDemoDataset } from "@/lib/demo";
import { DEMO_OFFICE_MARKER } from "@/lib/demo/marker";
import { ConcurrencyGate, RateLimiter, clientIp } from "@/lib/demo/rate-limit";
import { frameAncestorsCsp, parseFrameAncestors } from "@/lib/jboo/headers";
import { canEditObject } from "@/lib/objects/summary";
import { ROLE_RANK } from "@/lib/permissions";

const ENV: DemoEnvInput = {
  DEMO_MODE: true,
  DEMO_WRITES_PER_MINUTE: 60,
  DEMO_READS_PER_MINUTE: 600,
  DEMO_MAX_UPLOAD_MB: 5,
  DEMO_MAX_IMPORT_ROWS: 500,
  DEMO_MAX_OFFICES: 20,
  DEMO_MAX_OBJECTS: 40,
  MAX_UPLOAD_MB: 20,
  MAX_IMPORT_ROWS: 5000,
};

describe("demo settings", () => {
  it("is off unless DEMO_MODE", () => {
    expect(resolveDemoSettings({ ...ENV, DEMO_MODE: false })).toBeNull();
    expect(effectiveFileLimits(ENV, null)).toEqual({ maxUploadMb: 20, maxImportRows: 5000 });
  });

  it("takes the smaller upload / import limits", () => {
    const s = resolveDemoSettings(ENV)!;
    expect(s).toMatchObject({ writesPerMinute: 60, readsPerMinute: 600, maxUploadMb: 5, maxImportRows: 500, maxOffices: 20, maxObjects: 40 });
    expect(effectiveFileLimits(ENV, s)).toEqual({ maxUploadMb: 5, maxImportRows: 500 });
    // an operator who already set a lower global cap keeps it
    const lower = resolveDemoSettings({ ...ENV, MAX_UPLOAD_MB: 2, MAX_IMPORT_ROWS: 100 })!;
    expect(lower.maxUploadMb).toBe(2);
    expect(lower.maxImportRows).toBe(100);
    expect(lower.maxBodyBytes).toBe(3 * 1024 * 1024);
  });

  it("limits guests' own-key AI calls per hour (30 unless DEMO_AI_CALLS_PER_HOUR says otherwise)", () => {
    expect(resolveDemoSettings(ENV)!.aiCallsPerHour).toBe(30);
    expect(resolveDemoSettings({ ...ENV, DEMO_AI_CALLS_PER_HOUR: 5 })!.aiCallsPerHour).toBe(5);
  });

  it("runs no AI for guests unless DEMO_AI=byok (typos stay off), with a site-wide cap of 2 concurrent guest calls by default", () => {
    expect(resolveDemoSettings(ENV)!.ai).toBe("off");
    expect(resolveDemoSettings({ ...ENV, DEMO_AI: "off" })!.ai).toBe("off");
    expect(resolveDemoSettings({ ...ENV, DEMO_AI: " BYOK " })!.ai).toBe("byok");
    expect(resolveDemoSettings({ ...ENV, DEMO_AI: "byo" })!.ai).toBe("off");
    expect(resolveDemoSettings({ ...ENV, DEMO_AI: "true" })!.ai).toBe("off");
    expect(resolveDemoSettings(ENV)!.aiMaxConcurrent).toBe(2);
    expect(resolveDemoSettings({ ...ENV, DEMO_AI_MAX_CONCURRENT: 5 })!.aiMaxConcurrent).toBe(5);
  });

  it("refuses bodies above the cap only when the length is known", () => {
    expect(bodyTooLarge("6291457", 6 * 1024 * 1024)).toBe(true);
    expect(bodyTooLarge("6291456", 6 * 1024 * 1024)).toBe(false);
    expect(bodyTooLarge(null, 10)).toBe(false);
    expect(bodyTooLarge("abc", 10)).toBe(false);
  });
});

describe("guest scope", () => {
  const guestId = "g1";
  const sample = { createdById: null, description: DEMO_OFFICE_MARKER };
  const hq = DEMO_OFFICES[0];

  it("recognises the guest account", () => {
    expect(isGuestAccount({ provider: "demo", subject: "guest" })).toBe(true);
    expect(isGuestAccount({ provider: "demo", subject: "someone" })).toBe(false);
    expect(isGuestAccount({ provider: "local", subject: "guest" })).toBe(false);
  });

  it("classifies offices", () => {
    expect(guestOfficeAccess(sample, guestId)).toBe("sample");
    expect(guestOfficeAccess({ createdById: guestId, description: "" }, guestId)).toBe("own");
    // a guest office can never pass for a sample one, even with the marker in its description
    expect(guestOfficeAccess({ createdById: guestId, description: DEMO_OFFICE_MARKER }, guestId)).toBe("own");
    expect(guestOfficeAccess({ createdById: "owner", description: "" }, guestId)).toBe("read");
    expect(guestOfficeAccess({ createdById: "owner", description: DEMO_OFFICE_MARKER }, guestId)).toBe("read");
    expect(guestOfficeAccess({ createdById: null, description: "总部" }, guestId)).toBe("read");
  });

  it("gives edit rights but never grants or office management on sample offices", () => {
    expect(guestOfficeCapabilities("sample")).toEqual({ rank: ROLE_RANK.MANAGER, canAssign: true, canEditLayout: true, canGrantEditor: false, canManageOffice: false });
    expect(guestOfficeCapabilities("own")).toEqual({ rank: ROLE_RANK.MANAGER, canAssign: true, canEditLayout: true, canGrantEditor: false, canManageOffice: true });
    expect(guestOfficeCapabilities("read")).toEqual({ rank: ROLE_RANK.USER, canAssign: false, canEditLayout: false, canGrantEditor: false, canManageOffice: false });
  });

  it("protects the sample floors but not floors guests added", () => {
    const names = sampleFloorNames(hq);
    expect(names.size).toBe(hq.floors.length);
    const sampleFloor = hq.floors[0].name;
    expect(guestMayManageFloor("sample", hq, sampleFloor)).toBe(false);
    expect(guestMayManageFloor("sample", hq, "访客加的楼层")).toBe(true);
    expect(guestMayManageFloor("own", hq, sampleFloor)).toBe(true);
    expect(guestMayManageFloor("read", hq, "访客加的楼层")).toBe(false);
    expect(sampleFloorNames({ region: "x", city: "y", name: "z" }).size).toBe(0);
  });

  it("protects the sample departments", () => {
    expect(isSampleDepartment(DEMO_DEPARTMENTS[0].name)).toBe(true);
    expect(isSampleDepartment("访客新部门")).toBe(false);
  });

  it("knows the sample roster by employee key", () => {
    expect(isSampleEmployeeKey(buildDemoDataset().employees[0].employeeKey)).toBe(true);
    expect(isSampleEmployeeKey("g0001")).toBe(false);
  });

  it("lets guests edit only their own custom objects", () => {
    const guest = { id: guestId, role: "ADMIN" as const, guest: true };
    expect(canEditObject(guest, { createdById: guestId })).toBe(true);
    expect(canEditObject(guest, { createdById: "owner" })).toBe(false);
    expect(canEditObject(guest, { createdById: null })).toBe(false);
    expect(canEditObject({ id: "a", role: "ADMIN" }, { createdById: "owner" })).toBe(true);
  });
});

describe("concurrency gate", () => {
  it("hands out at most max slots, refuses the rest without queueing, and releases each slot once", () => {
    const gate = new ConcurrencyGate(2);
    const a = gate.tryAcquire();
    const b = gate.tryAcquire();
    expect(a && b).toBeTruthy();
    expect(gate.full).toBe(true);
    expect(gate.tryAcquire()).toBeNull();
    a!();
    a!(); // 重复释放不会多还一个名额
    expect(gate.active).toBe(1);
    const c = gate.tryAcquire();
    expect(c).not.toBeNull();
    expect(gate.tryAcquire()).toBeNull();
    b!();
    c!();
    expect(gate.active).toBe(0);
  });
});

describe("rate limiter", () => {
  it("allows a minute's burst, then refills at the per-minute rate", () => {
    let t = 0;
    const rl = new RateLimiter(6, () => t);
    for (let i = 0; i < 6; i++) expect(rl.take("1.2.3.4").ok).toBe(true);
    const refused = rl.take("1.2.3.4");
    expect(refused.ok).toBe(false);
    expect(refused.retryAfterSec).toBe(10);
    // other addresses have their own bucket
    expect(rl.take("5.6.7.8").ok).toBe(true);
    t += 9_000;
    expect(rl.take("1.2.3.4").ok).toBe(false);
    t += 1_000;
    expect(rl.take("1.2.3.4").ok).toBe(true);
    expect(rl.take("1.2.3.4").ok).toBe(false);
    // a long pause refills to the cap, not beyond
    t += 3_600_000;
    for (let i = 0; i < 6; i++) expect(rl.take("1.2.3.4").ok).toBe(true);
    expect(rl.take("1.2.3.4").ok).toBe(false);
  });

  it("supports longer windows (hourly AI quota for guests)", () => {
    let t = 0;
    const rl = new RateLimiter(30, () => t, 10_000, 3_600_000);
    for (let i = 0; i < 30; i++) expect(rl.take("ip").ok).toBe(true);
    const refused = rl.take("ip");
    expect(refused.ok).toBe(false);
    expect(refused.retryAfterSec).toBe(120);
    t += 119_000;
    expect(rl.take("ip").ok).toBe(false);
    t += 1_000;
    expect(rl.take("ip").ok).toBe(true);
  });

  it("forgets the least recently used keys when it holds too many", () => {
    const rl = new RateLimiter(1, () => 0, 10);
    for (let i = 0; i < 25; i++) rl.take(`k${i}`);
    expect(rl.size).toBeLessThanOrEqual(10);
    // the newest key is still remembered (and still empty)
    expect(rl.take("k24").ok).toBe(false);
  });

  it("reads the client address from the proxy headers", () => {
    const h = (o: Record<string, string>) => new Headers(o);
    expect(clientIp(h({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientIp(h({ "x-real-ip": "198.51.100.2", "x-forwarded-for": "10.0.0.1" }))).toBe("198.51.100.2");
    expect(clientIp(h({ "x-forwarded-for": " 192.0.2.4 , 10.0.0.1" }))).toBe("192.0.2.4");
    expect(clientIp(h({}))).toBe("unknown");
  });
});

describe("frame-ancestors", () => {
  it("parses FRAME_ANCESTORS origins", () => {
    expect(parseFrameAncestors("https://www.example.com, https://*.example.org https://a.example.net/path/ javascript:alert(1) 'self' https://www.example.com")).toEqual([
      "https://www.example.com",
      "https://*.example.org",
      "https://a.example.net",
    ]);
    expect(parseFrameAncestors("http://localhost:5173")).toEqual(["http://localhost:5173"]);
    expect(parseFrameAncestors("")).toEqual([]);
    expect(parseFrameAncestors(undefined)).toEqual([]);
  });

  it("merges them with the Jboo origin", () => {
    expect(frameAncestorsCsp(undefined, undefined, "https://www.example.com")).toBe("frame-ancestors 'self' https://www.example.com");
    expect(frameAncestorsCsp("https://jboo.example.com", "app_1", "https://www.example.com https://jboo.example.com")).toBe(
      "frame-ancestors 'self' https://jboo.example.com https://www.example.com",
    );
    expect(frameAncestorsCsp(undefined, undefined, "  ")).toBeNull();
  });
});
