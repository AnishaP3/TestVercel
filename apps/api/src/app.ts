import cors from "cors";
import express, { type Express } from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { corsOrigins } from "./config/env";
import type { AppContext } from "./context";
import { errorHandler, notFound } from "./lib/errors";
import { logger } from "./lib/logger";
import { buildOpenApiDocument, docsHtml } from "./lib/openapi";
import { adminRouter } from "./modules/admin/router";
import { aiRouter } from "./modules/ai/router";
import { analysisRouter } from "./modules/analysis/router";
import { authRouter } from "./modules/auth/router";
import { communityRouter } from "./modules/community/router";
import { discoveryRouter } from "./modules/discovery/router";
import { formatsRouter } from "./modules/formats/router";
import { healthRouter } from "./modules/health/router";
import { locationsRouter } from "./modules/locations/router";
import { marketplaceRouter } from "./modules/marketplace/router";
import { matchesRouter } from "./modules/matches/router";
import { mediaRouter } from "./modules/media/router";
import { notificationsRouter } from "./modules/notifications/router";
import { organisationsRouter } from "./modules/organisations/router";
import { paymentsRouter } from "./modules/payments/router";
import { playersRouter } from "./modules/players/router";
import { sponsorshipRouter } from "./modules/sponsorship/router";
import { statisticsRouter } from "./modules/statistics/router";
import { teamsRouter } from "./modules/teams/router";
import { tournamentsRouter } from "./modules/tournaments/router";
import { venuesRouter } from "./modules/venues/router";

export const API_PREFIX = "/api/v1";

export function createApp(ctx: AppContext): Express {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(
    cors({
      origin(origin, cb) {
        const allowed = corsOrigins(ctx.env);
        console.log("Request Origin: ", origin);
        console.log("Allowed Origin: ", allowed);
        if (!origin || allowed.includes("*") || allowed.includes(origin)) return cb(null, true);
        console.log("CORS didn't match");
        return cb(new Error(`Origin ${origin} is not allowed by CORS`));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: "2mb" }));
  if (ctx.env.NODE_ENV !== "test") app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url?.endsWith("/health") ?? false } }));

  const api = express.Router();
  api.get("/openapi.json", (_req, res) => res.json(buildOpenApiDocument(API_PREFIX)));
  api.get("/docs", (_req, res) => res.type("html").send(docsHtml(`${API_PREFIX}/openapi.json`)));

  for (const r of [
    healthRouter,
    authRouter,
    locationsRouter,
    playersRouter,
    teamsRouter,
    matchesRouter,
    statisticsRouter,
    tournamentsRouter,
    formatsRouter,
    discoveryRouter,
    venuesRouter,
    analysisRouter,
    sponsorshipRouter,
    communityRouter,
    notificationsRouter,
    marketplaceRouter,
    organisationsRouter,
    paymentsRouter,
    adminRouter,
    mediaRouter,
    aiRouter,
  ]) {
    api.use(r(ctx));
  }

  app.use(API_PREFIX, api);
  app.get("/", (_req, res) => res.json({ name: "SMART CRICKET API", docs: `${API_PREFIX}/docs`, health: `${API_PREFIX}/health` }));
  app.use((req, _res, next) => next(notFound(`Route ${req.method} ${req.path}`)));
  app.use(errorHandler);
  return app;
}
