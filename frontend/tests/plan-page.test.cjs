const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { test } = require("node:test");

const port = 3002;

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

test(
  "plans page shows the free plan limits and temporary conversion retention",
  { timeout: 90000 },
  async () => {
    const server = spawn(
      process.execPath,
      ["node_modules/next/dist/bin/next", "start", "-p", String(port)],
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    let serverOutput = "";
    server.stdout.setEncoding("utf8").on("data", (chunk) => (serverOutput += chunk));
    server.stderr.setEncoding("utf8").on("data", (chunk) => (serverOutput += chunk));

    try {
      let response;
      for (let attempt = 0; attempt < 60; attempt += 1) {
        if (server.exitCode !== null) {
          throw new Error(`Next.js server exited before becoming ready: ${serverOutput}`);
        }
        try {
          response = await fetch(`http://127.0.0.1:${port}/planes`);
          break;
        } catch {
          await delay(500);
        }
      }

      assert.ok(response, `Next.js server did not become ready: ${serverOutput}`);
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.match(html, /2(?:<!-- -->)? contratos\/mes/);
      assert.match(html, /3(?:<!-- -->)? conversiones/);
      assert.match(html, /Sin almacenamiento/);
      assert.match(html, /Sin biblioteca/);
      assert.match(html, /24 horas/);
      assert.match(html, /4\.90/);
      assert.match(html, /9\.90/);
      assert.match(html, /19\.90/);
    } finally {
      if (server.exitCode === null) {
        server.kill();
        await Promise.race([once(server, "exit"), delay(5000)]);
      }
    }
  }
);
