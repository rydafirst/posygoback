import { CONCURRENT_REFRESH_GRACE_MS, decideRotation, type RotatableSession } from "./rotation.policy";

const comparer = { matches: (a: string, b: string) => a === b };
const now = new Date("2026-10-25T12:00:00Z");
const fromChrome = (hash: string) => ({ hash, userAgent: "Chrome on Mac" });
const fromSafari = (hash: string) => ({ hash, userAgent: "Safari on iPhone" });

function session(overrides: Partial<RotatableSession> = {}): RotatableSession {
  return {
    refreshTokenHash: "current",
    previousTokenHashes: ["older", "previous"],
    revokedAt: null,
    expiresAt: new Date(now.getTime() + 60_000),
    lastUsedAt: new Date(now.getTime() - 60_000),
    userAgent: "Chrome on Mac",
    ...overrides,
  };
}

describe("decideRotation", () => {
  it("rotates the current token", () => {
    expect(decideRotation(session(), fromChrome("current"), now, comparer)).toBe("ROTATE");
  });

  it("treats an older token as theft", () => {
    expect(decideRotation(session(), fromChrome("older"), now, comparer)).toBe("REUSE_DETECTED");
  });

  it("recovers the browser whose last rotation reply was lost", () => {
    expect(decideRotation(session(), fromChrome("previous"), now, comparer)).toBe("ROTATE");
  });

  it("treats the previous token from another browser as theft", () => {
    expect(decideRotation(session(), fromSafari("previous"), now, comparer)).toBe("REUSE_DETECTED");
    expect(decideRotation(session({ userAgent: null }), fromChrome("previous"), now, comparer)).toBe("REUSE_DETECTED");
  });

  it("tolerates a second tab racing the rotation it just lost", () => {
    const justRotated = session({ lastUsedAt: new Date(now.getTime() - CONCURRENT_REFRESH_GRACE_MS / 2) });
    expect(decideRotation(justRotated, fromChrome("previous"), now, comparer)).toBe("SUPERSEDED");
    expect(decideRotation(justRotated, fromChrome("older"), now, comparer)).toBe("REUSE_DETECTED");
  });

  it("rejects revoked, expired and unknown tokens", () => {
    expect(decideRotation(session({ revokedAt: now }), fromChrome("current"), now, comparer)).toBe("INVALID");
    expect(decideRotation(session({ expiresAt: now }), fromChrome("current"), now, comparer)).toBe("INVALID");
    expect(decideRotation(session(), fromChrome("forged"), now, comparer)).toBe("INVALID");
  });
});
