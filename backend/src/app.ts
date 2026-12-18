import cookieParser from "cookie-parser";
import cors from "cors";
import express, { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { ensureDeviceContext } from "./middleware/device";
import authRoutes from "./routes/auth.routes";
import companyRoutes from "./routes/company.routes";
import contractsRoutes from "./routes/contracts.routes";
import conversionsRoutes from "./routes/conversions.routes";
import filesRoutes from "./routes/files.routes";
import plansRoutes from "./routes/plans.routes";
import subscriptionsRoutes from "./routes/subscriptions.routes";
import supportRoutes from "./routes/support.routes";
import teamRoutes from "./routes/team.routes";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          frameAncestors: ["'self'", env.FRONTEND_URL],
        },
      },
      crossOriginResourcePolicy: { policy: "cross-origin" },
    })
  );

  app.use(
    cors({
      origin: env.FRONTEND_URL,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: [
        "Content-Type",
        "Authorization",
        "Idempotency-Key",
        "X-Device-Fingerprint",
        "X-Device-Platform",
      ],
    })
  );

  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "godocumento-api" });
  });

  // Device recognition middleware runs on all /api routes
  app.use("/api", ensureDeviceContext);

  app.use("/api/auth", authRoutes);
  app.use("/api/contracts", contractsRoutes);
  app.use("/api/company", companyRoutes);
  app.use("/api/files", filesRoutes);
  app.use("/api/conversions", conversionsRoutes);
  app.use("/api/plans", subscriptionsRoutes);
  app.use("/api/plans", plansRoutes);
  app.use("/api/support", supportRoutes);
  app.use("/api/team", teamRoutes);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error("[API Error]", err);
    res.status(500).json({
      error: "INTERNAL_ERROR",
      message: "Ocurrió un error interno en el servidor.",
    });
  });

  return app;
}
