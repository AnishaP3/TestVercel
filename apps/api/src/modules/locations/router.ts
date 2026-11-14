import { Router } from "express";
import { z } from "zod";
import { City, Country, State } from "country-state-city";
import type { AppContext } from "../../context";
import { route } from "../../lib/route";

/**
 * Dynamic, searchable country → state → city data (PDF p. 6) backed by the ISO-3166 based
 * `country-state-city` dataset — served from the API so the browser never ships the 20 MB list.
 */
export function locationsRouter(ctx: AppContext): Router {
  const r = Router();

  route(r, ctx, {
    method: "get",
    path: "/locations/countries",
    summary: "List countries (optionally filtered by search text)",
    tags: ["Locations"],
    auth: "none",
    query: z.object({ q: z.string().trim().max(60).optional() }),
    handler: async ({ query }) => {
      const q = query.q?.toLowerCase();
      return Country.getAllCountries()
        .filter((c) => !q || c.name.toLowerCase().includes(q) || c.isoCode.toLowerCase() === q)
        .map((c) => ({ code: c.isoCode, name: c.name, phoneCode: c.phonecode.startsWith("+") ? c.phonecode : `+${c.phonecode}`, flag: c.flag, currency: c.currency }));
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/locations/countries/:countryCode/states",
    summary: "States / provinces of a country",
    tags: ["Locations"],
    auth: "none",
    params: z.object({ countryCode: z.string().length(2).toUpperCase() }),
    query: z.object({ q: z.string().trim().max(60).optional() }),
    handler: async ({ params, query }) => {
      const q = query.q?.toLowerCase();
      return State.getStatesOfCountry(params.countryCode)
        .filter((s) => !q || s.name.toLowerCase().includes(q))
        .map((s) => ({ code: s.isoCode, name: s.name, countryCode: s.countryCode, latitude: s.latitude ? Number(s.latitude) : null, longitude: s.longitude ? Number(s.longitude) : null }));
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/locations/countries/:countryCode/states/:stateCode/cities",
    summary: "Cities of a state",
    tags: ["Locations"],
    auth: "none",
    params: z.object({ countryCode: z.string().length(2).toUpperCase(), stateCode: z.string().min(1).max(10) }),
    query: z.object({ q: z.string().trim().max(60).optional(), limit: z.coerce.number().int().min(1).max(500).default(200) }),
    handler: async ({ params, query }) => {
      const q = query.q?.toLowerCase();
      return City.getCitiesOfState(params.countryCode, params.stateCode)
        .filter((c) => !q || c.name.toLowerCase().includes(q))
        .slice(0, query.limit)
        .map((c) => ({ name: c.name, stateCode: c.stateCode, countryCode: c.countryCode, latitude: c.latitude ? Number(c.latitude) : null, longitude: c.longitude ? Number(c.longitude) : null }));
    },
  });

  route(r, ctx, {
    method: "get",
    path: "/locations/search",
    summary: "Search cities worldwide by name (returns country and state context)",
    tags: ["Locations"],
    auth: "none",
    query: z.object({ q: z.string().trim().min(2).max(60), countryCode: z.string().length(2).toUpperCase().optional(), limit: z.coerce.number().int().min(1).max(50).default(15) }),
    handler: async ({ query }) => {
      const q = query.q.toLowerCase();
      const cities = query.countryCode ? City.getCitiesOfCountry(query.countryCode) ?? [] : City.getAllCities();
      const out: { name: string; stateCode: string; state: string | null; countryCode: string; country: string | null; latitude: number | null; longitude: number | null }[] = [];
      for (const c of cities) {
        if (!c.name.toLowerCase().startsWith(q)) continue;
        out.push({
          name: c.name,
          stateCode: c.stateCode,
          state: State.getStateByCodeAndCountry(c.stateCode, c.countryCode)?.name ?? null,
          countryCode: c.countryCode,
          country: Country.getCountryByCode(c.countryCode)?.name ?? null,
          latitude: c.latitude ? Number(c.latitude) : null,
          longitude: c.longitude ? Number(c.longitude) : null,
        });
        if (out.length >= query.limit) break;
      }
      return out;
    },
  });

  return r;
}
