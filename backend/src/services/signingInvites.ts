export const SIGNING_INVITE_TTL_MS = 15 * 60 * 1000;

export interface SigningInviteValidity {
  createdAt: Date;
  expiresAt: Date;
  usedAt: Date | null;
}

export function isSigningInviteValid(
  invite: SigningInviteValidity,
  now = new Date()
): boolean {
  return (
    invite.usedAt === null &&
    invite.expiresAt.getTime() > now.getTime() &&
    invite.createdAt.getTime() + SIGNING_INVITE_TTL_MS > now.getTime()
  );
}
