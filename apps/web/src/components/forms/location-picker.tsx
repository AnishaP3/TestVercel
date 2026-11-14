"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { NativeSelect } from "../ui/input";
import { Field } from "../ui/label";

export interface LocationValue {
  country: string;
  countryCode: string;
  state: string | null;
  stateCode: string | null;
  city: string | null;
}

interface Country {
  code: string;
  name: string;
}
interface State {
  code: string;
  name: string;
}
interface City {
  name: string;
}

/** Dynamic country → state → city selectors backed by `/locations/*`. */
export function LocationPicker({ value, onChange, required = true, errors = {} }: { value: LocationValue; onChange: (v: LocationValue) => void; required?: boolean; errors?: Record<string, string> }) {
  const [countries, setCountries] = useState<Country[]>([]);
  const [states, setStates] = useState<State[]>([]);
  const [cities, setCities] = useState<City[]>([]);

  useEffect(() => {
    api
      .get<Country[]>("/locations/countries", { token: null })
      .then((r) => setCountries(r.data))
      .catch(() => setCountries([]));
  }, []);

  // Edit flows only know the stored names (e.g. a venue's "Canada" / "Alberta"); resolve them to codes once the lists load.
  useEffect(() => {
    if (!countries.length || value.countryCode || !value.country) return;
    const c = countries.find((x) => x.name.toLowerCase() === value.country.toLowerCase());
    if (c) onChange({ ...value, countryCode: c.code });
  }, [countries, value.country, value.countryCode]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!states.length || value.stateCode || !value.state) return;
    const s = states.find((x) => x.name.toLowerCase() === value.state!.toLowerCase());
    if (s) onChange({ ...value, stateCode: s.code });
  }, [states, value.state, value.stateCode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!value.countryCode) return setStates([]);
    api
      .get<State[]>(`/locations/countries/${value.countryCode}/states`, { token: null })
      .then((r) => setStates(r.data))
      .catch(() => setStates([]));
  }, [value.countryCode]);

  useEffect(() => {
    if (!value.countryCode || !value.stateCode) return setCities([]);
    api
      .get<City[]>(`/locations/countries/${value.countryCode}/states/${value.stateCode}/cities`, { query: { limit: 500 }, token: null })
      .then((r) => setCities(r.data))
      .catch(() => setCities([]));
  }, [value.countryCode, value.stateCode]);

  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label={`Country${required ? " *" : ""}`} error={errors.country ?? errors.countryCode}>
        <NativeSelect
          value={value.countryCode}
          onChange={(e) => {
            const c = countries.find((x) => x.code === e.target.value);
            onChange({ country: c?.name ?? "", countryCode: c?.code ?? "", state: null, stateCode: null, city: null });
          }}
        >
          <option value="">Select country</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="State / province" error={errors.state}>
        <NativeSelect
          value={value.stateCode ?? ""}
          disabled={!states.length}
          onChange={(e) => {
            const s = states.find((x) => x.code === e.target.value);
            onChange({ ...value, state: s?.name ?? null, stateCode: s?.code ?? null, city: null });
          }}
        >
          <option value="">{states.length ? "Select state" : "—"}</option>
          {states.map((s) => (
            <option key={s.code} value={s.code}>
              {s.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field label="City" error={errors.city}>
        {cities.length ? (
          <NativeSelect value={value.city ?? ""} onChange={(e) => onChange({ ...value, city: e.target.value || null })}>
            <option value="">Select city</option>
            {value.city && !cities.some((c) => c.name === value.city) ? <option value={value.city}>{value.city}</option> : null}
            {cities.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        ) : (
          <input className="flex h-10 w-full rounded-lg border border-input bg-background/60 px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40" placeholder="City" value={value.city ?? ""} onChange={(e) => onChange({ ...value, city: e.target.value || null })} />
        )}
      </Field>
    </div>
  );
}

export const EMPTY_LOCATION: LocationValue = { country: "", countryCode: "", state: null, stateCode: null, city: null };
