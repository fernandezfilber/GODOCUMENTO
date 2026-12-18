import { describe, expect, it, vi } from "vitest";
import { createHmac } from "crypto";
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
import { addBillingPeriod, calculatePrice } from "../src/lib/mercadoPago";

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

  it("calculates the agreed annual discount and calendar subscription periods", () => {
    expect(calculatePrice(4.9, "ANNUAL")).toBe(47.04);
    expect(calculatePrice(9.9, "ANNUAL")).toBe(95.04);
    expect(calculatePrice(19.9, "ANNUAL")).toBe(191.04);
    expect(addBillingPeriod(new Date("2024-01-31T12:00:00.000Z"), "MONTHLY").toISOString()).toBe(
      "2024-02-29T12:00:00.000Z"
    );
    expect(addBillingPeriod(new Date("2024-02-29T12:00:00.000Z"), "ANNUAL").toISOString()).toBe(
      "2025-02-28T12:00:00.000Z"
    );
  });

  it("verifies Mercado Pago webhook signatures and rejects tampering", async () => {
    const secret = "local-webhook-test-secret";
    vi.stubEnv("MERCADO_PAGO_WEBHOOK_SECRET", secret);
    vi.resetModules();
    const { verifyMercadoPagoSignature } = await import("../src/lib/mercadoPago");
    const requestId = "request-123";
    const paymentId = "987654";
    const timestamp = "1734300000";
    const manifest = `id:${paymentId};request-id:${requestId};ts:${timestamp};`;
    const digest = createHmac("sha256", secret).update(manifest).digest("hex");

    expect(
      verifyMercadoPagoSignature({
        paymentId,
        requestId,
        signature: `ts=${timestamp},v1=${digest}`,
      })
    ).toBe(true);
    expect(
      verifyMercadoPagoSignature({
        paymentId,
        requestId,
        signature: `ts=${timestamp},v1=${"0".repeat(64)}`,
      })
    ).toBe(false);
    vi.unstubAllEnvs();
  });

  it("rejects Google ID tokens when email_verified is false", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "test-google-client-id.apps.googleusercontent.com");
    vi.resetModules();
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
