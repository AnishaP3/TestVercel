import type { NextFunction, Request, RequestHandler, Response, Router } from "express";
import type { UserRole } from "@smart-cricket/types";
import type { ZodTypeAny, z } from "zod";
import type { AuthUser } from "../auth/users";
import type { AppContext } from "../context";
import { forbidden, unauthorized } from "./errors";
import { registerRoute } from "./openapi";
import { authenticate } from "../auth/middleware";

export type AuthMode = "none" | "optional" | "required";

export interface RouteContext<P, Q, B> {
  req: Request;
  res: Response;
  params: P;
  query: Q;
  body: B;
  /** Present when auth is "required"; may be null when "optional"/"none". */
  user: AuthUser | null;
  ctx: AppContext;
}

export interface Reply {
  __reply: true;
  data: unknown;
  meta?: Record<string, unknown>;
  status?: number;
}

export function reply(data: unknown, options: { meta?: Record<string, unknown>; status?: number } = {}): Reply {
  return { __reply: true, data, ...options };
}

export interface RouteDef<P extends ZodTypeAny | undefined, Q extends ZodTypeAny | undefined, B extends ZodTypeAny | undefined> {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  summary: string;
  description?: string;
  tags: string[];
  auth?: AuthMode;
  /** Any of these roles (administrators always pass). Implies auth "required". */
  roles?: UserRole[];
  params?: P;
  query?: Q;
  body?: B;
  /** Default success status (201 for creates). */
  status?: number;
  deprecated?: boolean;
  handler: (
    c: RouteContext<P extends ZodTypeAny ? z.infer<P> : Record<string, string>, Q extends ZodTypeAny ? z.infer<Q> : Record<string, unknown>, B extends ZodTypeAny ? z.infer<B> : unknown>,
  ) => Promise<unknown>;
}

/**
 * Declare a route once: validation (Zod), authentication/authorisation, OpenAPI registration and the
 * standard `{ data, meta }` envelope are all derived from the definition.
 */
export function route<P extends ZodTypeAny | undefined = undefined, Q extends ZodTypeAny | undefined = undefined, B extends ZodTypeAny | undefined = undefined>(
  router: Router,
  ctx: AppContext,
  def: RouteDef<P, Q, B>,
  mountPath = "",
): void {
  const authMode: AuthMode = def.roles?.length ? "required" : (def.auth ?? "required");
  /** POST creates a resource unless the route says otherwise (actions declare `status: 200`). */
  const successStatus = def.status ?? (def.method === "post" ? 201 : 200);
  registerRoute({ ...def, status: successStatus, auth: authMode, fullPath: `${mountPath}${def.path}` });

  const handler: RequestHandler = async (req, res, next) => {
    try {
      const user = await authenticate(ctx, req, authMode);
      if (authMode === "required" && !user) throw unauthorized();
      if (def.roles?.length && user && !user.roles.includes("administrator") && !def.roles.some((r) => user.roles.includes(r))) {
        throw forbidden(`This action requires one of the roles: ${def.roles.join(", ")}`);
      }
      const params = def.params ? def.params.parse(req.params) : req.params;
      const query = def.query ? def.query.parse(req.query) : req.query;
      const body = def.body ? def.body.parse(req.body ?? {}) : req.body;
      const result = await def.handler({ req, res, params, query, body, user, ctx } as never);
      if (res.headersSent) return;
      if (result && typeof result === "object" && (result as Reply).__reply) {
        const r = result as Reply;
        res.status(r.status ?? successStatus).json({ data: r.data, ...(r.meta ? { meta: r.meta } : {}) });
        return;
      }
      if (result === undefined || result === null) {
        res.status(def.status ?? 204).end();
        return;
      }
      res.status(successStatus).json({ data: result });
    } catch (err) {
      next(err);
    }
  };
  router[def.method](def.path, handler);
}

export type Handler = (req: Request, res: Response, next: NextFunction) => void;
