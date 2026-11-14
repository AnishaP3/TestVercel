import { OpenAPIRegistry, OpenApiGeneratorV3, extendZodWithOpenApi } from "@asteasolutions/zod-to-openapi";
import { z, type ZodTypeAny } from "zod";

extendZodWithOpenApi(z);

interface RegisteredRoute {
  method: "get" | "post" | "put" | "patch" | "delete";
  fullPath: string;
  summary: string;
  description?: string;
  tags: string[];
  auth: "none" | "optional" | "required";
  roles?: string[];
  params?: ZodTypeAny;
  query?: ZodTypeAny;
  body?: ZodTypeAny;
  status?: number;
  deprecated?: boolean;
}

const routes: RegisteredRoute[] = [];
let cachedDocument: unknown = null;

export function registerRoute(r: RegisteredRoute): void {
  routes.push(r);
  cachedDocument = null;
}

export function listRoutes(): readonly RegisteredRoute[] {
  return routes;
}

function toOpenApiPath(expressPath: string): string {
  return expressPath.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
}

const Envelope = (inner: ZodTypeAny) => z.object({ data: inner, meta: z.record(z.unknown()).optional() });
const ErrorBody = z.object({ error: z.object({ code: z.string(), message: z.string(), details: z.unknown().optional() }) });

export function buildOpenApiDocument(serverUrl: string): unknown {
  if (cachedDocument) return cachedDocument;
  const registry = new OpenAPIRegistry();
  registry.registerComponent("securitySchemes", "bearerAuth", { type: "http", scheme: "bearer", bearerFormat: "JWT", description: "Supabase access token" });

  for (const r of routes) {
    const description = [r.description, r.auth === "required" ? `Requires authentication${r.roles?.length ? ` (roles: ${r.roles.join(", ")})` : ""}.` : r.auth === "optional" ? "Authentication optional; richer data when signed in." : "Public."]
      .filter(Boolean)
      .join(" ");
    registry.registerPath({
      method: r.method,
      path: toOpenApiPath(r.fullPath),
      summary: r.summary,
      description,
      tags: r.tags,
      deprecated: r.deprecated,
      security: r.auth === "none" ? [] : [{ bearerAuth: [] }],
      request: {
        params: r.params as z.AnyZodObject | undefined,
        query: r.query as z.AnyZodObject | undefined,
        body: r.body ? { content: { "application/json": { schema: r.body } } } : undefined,
      },
      responses: {
        [String(r.status ?? (r.method === "post" ? 201 : 200))]: { description: "Success", content: { "application/json": { schema: Envelope(z.unknown()) } } },
        400: { description: "Validation error", content: { "application/json": { schema: ErrorBody } } },
        401: { description: "Unauthenticated", content: { "application/json": { schema: ErrorBody } } },
        403: { description: "Forbidden", content: { "application/json": { schema: ErrorBody } } },
        404: { description: "Not found", content: { "application/json": { schema: ErrorBody } } },
        409: { description: "Conflict", content: { "application/json": { schema: ErrorBody } } },
      },
    });
  }

  const generator = new OpenApiGeneratorV3(registry.definitions);
  cachedDocument = generator.generateDocument({
    openapi: "3.0.3",
    info: {
      title: "SMART CRICKET API",
      version: "1.0.0",
      description:
        "REST API for SMART CRICKET — The Global Cricket Operating System. All responses use `{ data, meta? }`; errors use `{ error: { code, message, details? } }`. Scoring is event-sourced: append events to `/matches/{id}/events`; scoreboards are derived.",
    },
    servers: [{ url: serverUrl }],
  });
  return cachedDocument;
}

export const docsHtml = (specUrl: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>SMART CRICKET API docs</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head>
<body><div id="swagger"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js" crossorigin></script>
<script>window.ui = SwaggerUIBundle({ url: ${JSON.stringify(specUrl)}, dom_id: '#swagger', deepLinking: true });</script>
</body></html>`;
