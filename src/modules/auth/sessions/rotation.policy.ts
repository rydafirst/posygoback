export type RotationDecision = "ROTATE" | "SUPERSEDED" | "REUSE_DETECTED" | "INVALID";

export interface RotatableSession {
  refreshTokenHash: string;
  previousTokenHashes: string[];
  revokedAt: Date | null;
  expiresAt: Date;
  lastUsedAt: Date;
  userAgent: string | null;
}

export interface PresentedToken {
  hash: string;
  userAgent: string | null;
}

export interface HashComparer {
  matches(expectedHex: string, actualHex: string): boolean;
}

export const CONCURRENT_REFRESH_GRACE_MS = 15_000;

export function decideRotation(session: RotatableSession, presented: PresentedToken, now: Date, comparer: HashComparer): RotationDecision {
  if (session.revokedAt || session.expiresAt <= now) {
    return "INVALID";
  }
  if (comparer.matches(session.refreshTokenHash, presented.hash)) {
    return "ROTATE";
  }
  const previousIndex = session.previousTokenHashes.findIndex((hash) => comparer.matches(hash, presented.hash));
  if (previousIndex === -1) {
    return "INVALID";
  }
  if (previousIndex !== session.previousTokenHashes.length - 1) {
    return "REUSE_DETECTED";
  }
  if (now.getTime() - session.lastUsedAt.getTime() < CONCURRENT_REFRESH_GRACE_MS) {
    return "SUPERSEDED";
  }
  return isSameBrowser(session.userAgent, presented.userAgent) ? "ROTATE" : "REUSE_DETECTED";
}

function isSameBrowser(rotatedFor: string | null, presentedBy: string | null): boolean {
  return rotatedFor !== null && rotatedFor === presentedBy;
}
