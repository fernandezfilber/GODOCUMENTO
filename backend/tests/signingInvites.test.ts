import { describe, expect, it } from "vitest";
import {
  isSigningInviteValid,
  SIGNING_INVITE_TTL_MS,
} from "../src/services/signingInvites";

describe("signing invite validity", () => {
  const createdAt = new Date("2026-01-01T12:00:00.000Z");
  const invite = {
    createdAt,
    expiresAt: new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000),
    usedAt: null,
  };

  it("accepts a new, unused invite before its 15-minute limit", () => {
    const now = new Date(createdAt.getTime() + SIGNING_INVITE_TTL_MS - 1);
    expect(isSigningInviteValid(invite, now)).toBe(true);
  });

  it("rejects invites at the 15-minute limit, including old seven-day invites", () => {
    const now = new Date(createdAt.getTime() + SIGNING_INVITE_TTL_MS);
    expect(isSigningInviteValid(invite, now)).toBe(false);
  });

  it("rejects used and expired invites", () => {
    expect(
      isSigningInviteValid({ ...invite, usedAt: new Date() }, createdAt)
    ).toBe(false);
    expect(
      isSigningInviteValid(
        { ...invite, expiresAt: createdAt },
        new Date(createdAt.getTime() + 1)
      )
    ).toBe(false);
  });
});
