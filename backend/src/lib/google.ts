import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env";
import { randomToken } from "./crypto";
import { redis } from "./redis";

export interface VerifiedGoogleProfile {
  sub: string;
  email: string;
  emailVerified: boolean;
  fullName: string;
  avatarUrl?: string;
}

const VALID_ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);

function createOAuthClient(): OAuth2Client {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new Error("GOOGLE_CLIENT_ID is not configured on the server");
  }
  return new OAuth2Client(
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET || undefined,
    env.GOOGLE_REDIRECT_URI || undefined
  );
}

/**
 * Cryptographically verifies a Google ID token against Google's JWKS.
 * Enforces audience, issuer, and `email_verified === true`.
 */
export async function verifyGoogleIdToken(idToken: string): Promise<VerifiedGoogleProfile> {
  const client = createOAuthClient();
  const ticket = await client.verifyIdToken({
    idToken,
    audience: env.GOOGLE_CLIENT_ID,
  });

  const payload = ticket.getPayload();
  if (!payload) {
    throw new Error("Google token payload is empty");
  }

  if (!payload.iss || !VALID_ISSUERS.has(payload.iss)) {
    throw new Error("Invalid Google token issuer");
  }

  if (payload.aud !== env.GOOGLE_CLIENT_ID) {
    throw new Error("Google token audience mismatch");
  }

  if (!payload.sub || !payload.email) {
    throw new Error("Google token missing required identity claims");
  }

  if (payload.email_verified !== true) {
    throw new Error("Tu cuenta de Google no tiene el correo verificado");
  }

  return {
    sub: payload.sub,
    email: payload.email.toLowerCase(),
    emailVerified: true,
    fullName: payload.name || payload.email.split("@")[0],
    avatarUrl: payload.picture,
  };
}

/**
 * Creates a CSRF-protected Google OAuth2 authorization URL backed by Redis state.
 */
export async function createGoogleAuthUrl(deviceId: string): Promise<string> {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    throw new Error("Google OAuth2 credentials are not configured");
  }
  const client = createOAuthClient();
  const state = randomToken(24);
  const nonce = randomToken(16);

  await redis.set(
    `oauth_state:${state}`,
    JSON.stringify({ deviceId, nonce, createdAt: Date.now() }),
    "EX",
    600
  );

  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "select_account",
    scope: ["openid", "email", "profile"],
    state,
  });
}

export async function verifyGoogleOAuthCallback(
  code: string,
  state: string,
  currentDeviceId: string
): Promise<VerifiedGoogleProfile> {
  const rawState = await redis.getdel(`oauth_state:${state}`);
  if (!rawState) {
    throw new Error("OAuth state expired or invalid");
  }
  const parsed = JSON.parse(rawState) as { deviceId: string };
  if (parsed.deviceId !== currentDeviceId) {
    throw new Error("Device mismatch during Google OAuth verification");
  }

  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);
  if (!tokens.id_token) {
    throw new Error("Google did not return an ID token");
  }

  return verifyGoogleIdToken(tokens.id_token);
}
