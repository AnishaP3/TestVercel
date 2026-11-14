import { z } from "zod";

export const Uuid = z.string().uuid();
export type Uuid = z.infer<typeof Uuid>;

export const IsoDateTime = z.string().datetime({ offset: true });
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");
export const TimeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected HH:MM");

export const PaginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof PaginationQuery>;

export const PaginationMeta = z.object({
  page: z.number().int(),
  pageSize: z.number().int(),
  total: z.number().int(),
  totalPages: z.number().int(),
});
export type PaginationMeta = z.infer<typeof PaginationMeta>;

export interface ApiSuccess<T> {
  data: T;
  meta?: { pagination?: PaginationMeta; [key: string]: unknown };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export const LocationSchema = z.object({
  country: z.string().min(2).max(100),
  countryCode: z.string().length(2).optional(),
  state: z.string().max(120).optional().nullable(),
  stateCode: z.string().max(10).optional().nullable(),
  city: z.string().max(120).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
});
export type Location = z.infer<typeof LocationSchema>;

export const Money = z.object({
  amountMinor: z.number().int().min(0),
  currency: z.string().length(3).toUpperCase(),
});
export type Money = z.infer<typeof Money>;

/** Overs expressed as balls (integer) — the canonical representation across the platform. */
export const Balls = z.number().int().min(0);

export const IdParams = z.object({ id: Uuid });
