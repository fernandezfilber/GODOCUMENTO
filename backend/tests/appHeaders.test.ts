import { createServer } from "node:http";
import { describe, expect, it } from "vitest";
import { env } from "../src/config/env";
import { createApp } from "../src/app";

describe("application security headers", () => {
  it("allows the configured frontend to frame API responses", async () => {
    const server = createServer(createApp());
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });

    try {
      const address = server.address();
      if (!address || typeof address === "string") {
        throw new Error("Could not determine the test server address.");
      }

      const response = await fetch(`http://127.0.0.1:${address.port}/health`);
      const policy = response.headers.get("content-security-policy") || "";

      expect(policy).toContain("frame-ancestors 'self'");
      expect(policy).toContain(env.FRONTEND_URL);
      expect(response.headers.get("x-frame-options")).toBe("SAMEORIGIN");
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });
});
