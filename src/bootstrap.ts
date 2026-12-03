import { type INestApplication, VersioningType } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import { json, raw } from "express";
import helmet from "helmet";

import type { CorsOptions } from "@nestjs/common/interfaces/external/cors-options.interface";

import type { AppConfig } from "./config/config.schema";
import { PUBLISHABLE_KEY_HEADER } from "./shared";

const EMBED_PATH = "/v1/embed/";
import { RealtimeAdapter } from "./infrastructure/realtime/realtime.adapter";

export function configureApp(app: INestApplication, config: AppConfig): void {
  const express = app as NestExpressApplication;
  express.set("trust proxy", config.TRUST_PROXY_HOPS);
  express.disable("x-powered-by");
  app.use("/v1/vendor/orders/imports", json({ limit: "300kb" }));
  app.use("/v1/integration/stores", raw({ type: () => true, limit: "1mb" }));
  express.useBodyParser("json", { limit: "100kb" });

  const appCors: CorsOptions = {
    origin: [new URL(config.WEB_PUBLIC_URL).origin],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type", "X-Correlation-Id", "Idempotency-Key", "X-Requested-With", "X-Shopify-Retry-Invalid-Session-Request"],
    exposedHeaders: ["X-Correlation-Id", "Retry-After"],
    maxAge: 600,
  };
  const embedCors: CorsOptions = { origin: true, credentials: false, methods: ["GET"], allowedHeaders: [PUBLISHABLE_KEY_HEADER], exposedHeaders: ["Retry-After"], maxAge: 600 };
  app.enableCors((request: { url?: string }, callback: (error: Error | null, options: CorsOptions) => void) => callback(null, request.url?.startsWith(EMBED_PATH) ? embedCors : appCors));
  app.use(
    helmet({
      contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"], formAction: ["'none'"] } },
      crossOriginResourcePolicy: { policy: "same-site" },
      hsts: { maxAge: 63_072_000, includeSubDomains: true, preload: true },
      referrerPolicy: { policy: "no-referrer" },
    }),
  );
  app.use(cookieParser());
  app.enableVersioning({ type: VersioningType.URI });
  app.useWebSocketAdapter(new RealtimeAdapter(app, config));
  app.enableShutdownHooks();
}
