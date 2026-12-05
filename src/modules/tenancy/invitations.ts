import crypto from "crypto";

export function generateInviteToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(24).toString("base64url");
  const tokenHash = hashInviteToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashInviteToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

export function generateJoinCode(condoName: string): string {
  const prefix = condoName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, 6)
    .padEnd(4, "X");
  const suffix = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `${prefix}-${suffix}`;
}

export function isInvitationExpired(expiresAtIso: string, now: Date = new Date()): boolean {
  const expiresAt = new Date(expiresAtIso);
  return Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= now.getTime();
}
