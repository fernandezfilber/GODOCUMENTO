import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./lib/prisma";
import { redis } from "./lib/redis";
import { startTemporaryFileCleanup } from "./services/temporaryFiles";

async function bootstrap() {
  try {
    await prisma.$connect();
    await redis.connect();
    startTemporaryFileCleanup();
    const app = createApp();
    app.listen(env.PORT, () => {
      console.log(`goDocumento API listening on http://localhost:${env.PORT}`);
    });
  } catch (err) {
    console.error("Failed to start goDocumento API:", err);
    process.exit(1);
  }
}

bootstrap();
