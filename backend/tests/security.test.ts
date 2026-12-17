import { describe, expect, it, vi } from "vitest";
import {
  hashPassword,
  signDeviceToken,
  verifyPassword,
  verifySignedDeviceToken,
} from "../src/lib/crypto";
import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from "../src/lib/jwt";

describe("goDocumento Security Primitives", () => {
  it("hashes and verifies passwords with scrypt + pepper and rejects wrong passwords", async () => {
    const hash = await hashPassword("SuperSegura2026!");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("SuperSegura2026!", hash)).toBe(true);
    expect(await verifyPassword("WrongPassword1!", hash)).toBe(false);
  });

  it("signs and verifies HMAC device tokens and rejects tampered cookies", () => {
    const signed = signDeviceToken("device_raw_abc123");
    expect(verifySignedDeviceToken(signed)).toBe("device_raw_abc123");

    const tampered = signed.replace("abc123", "xyz999");
    expect(verifySignedDeviceToken(tampered)).toBeNull();
    expect(verifySignedDeviceToken("invalid_without_dot")).toBeNull();
    expect(verifySignedDeviceToken(undefined)).toBeNull();
  });

  it("binds access and refresh JWTs to deviceId and verifies claims", () => {
    const access = signAccessToken({
      sub: "user_1",
      deviceId: "dev_1",
      sessionId: "sess_1",
      jti: "jti_1",
      tv: 1,
      role: "USER",
    });

    const decodedAccess = verifyAccessToken(access);
    expect(decodedAccess.sub).toBe("user_1");
    expect(decodedAccess.deviceId).toBe("dev_1");
    expect(decodedAccess.type).toBe("access");

    const { token: refresh, jti } = signRefreshToken({
      sub: "user_1",
      deviceId: "dev_1",
      sessionId: "sess_1",
      familyId: "fam_1",
      tv: 1,
    });
    const decodedRefresh = verifyRefreshToken(refresh);
    expect(decodedRefresh.jti).toBe(jti);
    expect(decodedRefresh.deviceId).toBe("dev_1");

    expect(() => verifyAccessToken(refresh)).toThrow();
    expect(() => verifyRefreshToken(access)).toThrow();
  });

  it("rejects Google ID tokens when email_verified is false", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "test-google-client-id.apps.googleusercontent.com");
    const googleAuthLib = await import("google-auth-library");
    const verifySpy = vi
      .spyOn(googleAuthLib.OAuth2Client.prototype, "verifyIdToken")
      .mockResolvedValue({
        getPayload: () => ({
          iss: "https://accounts.google.com",
          aud: "test-google-client-id.apps.googleusercontent.com",
          sub: "google-sub-123",
          email: "unverified@gmail.com",
          email_verified: false,
          iat: Math.floor(Date.now() / 1000),
          exp: Math.floor(Date.now() / 1000) + 3600,
        }),
      } as never);

    const { verifyGoogleIdToken } = await import("../src/lib/google");
    await expect(verifyGoogleIdToken("fake.id.token")).rejects.toThrow(
      /correo verificado/i
    );
    verifySpy.mockRestore();
  });
});
