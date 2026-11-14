import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { logger } from "./logger";

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, "BAD_REQUEST", message, details);
export const unauthorized = (message = "Authentication required") => new HttpError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "You do not have permission to do that") => new HttpError(403, "FORBIDDEN", message);
export const notFound = (what = "Resource") => new HttpError(404, "NOT_FOUND", `${what} not found`);
export const conflict = (message: string, details?: unknown) => new HttpError(409, "CONFLICT", message, details);
export const unprocessable = (message: string, details?: unknown) => new HttpError(422, "UNPROCESSABLE", message, details);
export const serviceUnavailable = (message: string) => new HttpError(503, "SERVICE_UNAVAILABLE", message);

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({ error: { code: "VALIDATION_ERROR", message: "Invalid request", details: err.flatten() } });
    return;
  }
  const pgCode = (err as { code?: string }).code;
  if (pgCode === "23505") {
    res.status(409).json({ error: { code: "ALREADY_EXISTS", message: "A record with the same unique value already exists", details: (err as { detail?: string }).detail } });
    return;
  }
  if (pgCode === "23503") {
    res.status(400).json({ error: { code: "INVALID_REFERENCE", message: "A referenced record does not exist", details: (err as { detail?: string }).detail } });
    return;
  }
  if (pgCode === "23514" || pgCode === "23P01") {
    res.status(400).json({ error: { code: "CONSTRAINT_VIOLATION", message: (err as Error).message } });
    return;
  }
  if (pgCode === "42501") {
    res.status(403).json({ error: { code: "FORBIDDEN", message: (err as Error).message } });
    return;
  }
  if ((err as { type?: string }).type === "entity.parse.failed") {
    res.status(400).json({ error: { code: "INVALID_JSON", message: "Request body is not valid JSON" } });
    return;
  }
  logger.error({ err, url: req.originalUrl }, "unhandled error");
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong" } });
};
