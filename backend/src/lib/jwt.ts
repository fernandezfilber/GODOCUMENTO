import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { randomToken } from "./crypto";

export interface AccessTokenPayload {
  sub: string; // userId
  deviceId: string;
  sessionId: string;
  jti: string;
  tv: number; // tokenVersion
  role: "USER" | "ADMIN";
  type: "access";
}

export interface RefreshTokenPayload {
  sub: string; // userId
  deviceId: string;
  sessionId: string;
  familyId: string;
  jti: string;
  tv: number;
  type: "refresh";
}

export function signAccessToken(payload: Omit<AccessTokenPayload, "type">): string {
  return jwt.sign({ ...payload, type: "access" }, env.JWT_ACCESS_SECRET, {
    expiresIn: "15m",
    issuer: "godocumento-api",
    audience: "godocumento-web",
  });
}

export function signRefreshToken(
  payload: Omit<RefreshTokenPayload, "type" | "jti">
): { token: string; jti: string } {
  const jti = randomToken(16);
  const token = jwt.sign({ ...payload, jti, type: "refresh" }, env.JWT_REFRESH_SECRET, {
    expiresIn: "7d",
    issuer: "godocumento-api",
    audience: "godocumento-web",
  });
  return { token, jti };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
    issuer: "godocumento-api",
    audience: "godocumento-web",
  }) as AccessTokenPayload;

  if (decoded.type !== "access" || !decoded.sub || !decoded.deviceId) {
    throw new Error("Invalid access token payload");
  }
  return decoded;
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, env.JWT_REFRESH_SECRET, {
    issuer: "godocumento-api",
    audience: "godocumento-web",
  }) as RefreshTokenPayload;

  if (decoded.type !== "refresh" || !decoded.sub || !decoded.deviceId || !decoded.jti) {
    throw new Error("Invalid refresh token payload");
  }
  return decoded;
}
