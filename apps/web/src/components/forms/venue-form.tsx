"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EMPTY_LOCATION, LocationPicker, type LocationValue } from "@/components/forms/location-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { api, ApiError, errorMessage } from "@/lib/api";
import { humanize } from "@/lib/utils";

/** Mirrors `VenueInput` in packages/types (the API validates with the same schema). */
export interface VenueFormValues {
  name: string;
  description: string;
  location: LocationValue;
  address: string;
  postalCode: string;
  latitude: string;
  longitude: string;
  groundType: string;
  pitchType: string;
  hourlyPrice: string;
  currency: string;
  hasLighting: boolean;
  hasParking: boolean;
  hasChangingRooms: boolean;
  hasEquipment: boolean;
  equipmentDetails: string;
  capacity: string;
  isActive: boolean;
}

export const GROUND_TYPES = ["turf", "artificial", "matting", "concrete", "indoor", "hard_tennis_ball", "other"] as const;
export const PITCH_TYPES = ["natural_turf", "artificial", "matting", "concrete", "indoor", "other"] as const;
const CURRENCIES = ["CAD", "USD", "GBP", "AUD", "INR", "EUR", "NZD", "ZAR", "AED", "PKR", "LKR", "BDT"];

export const EMPTY_VENUE: VenueFormValues = {
  name: "",
  description: "",
  location: EMPTY_LOCATION,
  address: "",
  postalCode: "",
  latitude: "",
  longitude: "",
  groundType: "turf",
  pitchType: "natural_turf",
  hourlyPrice: "",
  currency: "CAD",
  hasLighting: false,
  hasParking: false,
  hasChangingRooms: false,
  hasEquipment: false,
  equipmentDetails: "",
  capacity: "",
  isActive: true,
};

/** Convert an API venue row into form state (used by the provider "edit listing" flow). */
export function venueToForm(v: {
  name: string;
  description: string | null;
  country: string;
  state: string | null;
  city: string;
  address: string;
  postalCode: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  groundType: string;
  pitchType: string;
  hourlyPriceMinor: number;
  currency: string;
  hasLighting: boolean;
  hasParking: boolean;
  hasChangingRooms: boolean;
  hasEquipment: boolean;
  equipmentDetails: string | null;
  capacity: number | null;
  isActive: boolean;
}): VenueFormValues {
  return {
    name: v.name,
    description: v.description ?? "",
    location: { country: v.country, countryCode: "", state: v.state ?? "", stateCode: "", city: v.city },
    address: v.address,
    postalCode: v.postalCode ?? "",
    latitude: v.latitude == null ? "" : String(v.latitude),
    longitude: v.longitude == null ? "" : String(v.longitude),
    groundType: v.groundType,
    pitchType: v.pitchType,
    hourlyPrice: (v.hourlyPriceMinor / 100).toFixed(2),
    currency: v.currency,
    hasLighting: v.hasLighting,
    hasParking: v.hasParking,
    hasChangingRooms: v.hasChangingRooms,
    hasEquipment: v.hasEquipment,
    equipmentDetails: v.equipmentDetails ?? "",
    capacity: v.capacity == null ? "" : String(v.capacity),
    isActive: v.isActive,
  };
}

function toPayload(f: VenueFormValues) {
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  return {
    name: f.name.trim(),
    description: f.description.trim() || null,
    country: f.location.country,
    state: f.location.state || null,
    city: f.location.city,
    address: f.address.trim(),
    postalCode: f.postalCode.trim() || null,
    latitude: num(f.latitude),
    longitude: num(f.longitude),
    groundType: f.groundType,
    pitchType: f.pitchType,
    photoUrls: [],
    hourlyPrice: { amountMinor: Math.round(Number(f.hourlyPrice || "0") * 100), currency: f.currency },
    hasLighting: f.hasLighting,
    hasParking: f.hasParking,
    hasChangingRooms: f.hasChangingRooms,
    hasEquipment: f.hasEquipment,
    equipmentDetails: f.hasEquipment ? f.equipmentDetails.trim() || null : null,
    capacity: num(f.capacity),
    isActive: f.isActive,
  };
}

export function VenueForm({ initial, venueId, onSaved, submitLabel }: { initial?: VenueFormValues; venueId?: string; onSaved: (venue: { id: string }) => void; submitLabel?: string }) {
  const [f, setF] = useState<VenueFormValues>(initial ?? EMPTY_VENUE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof VenueFormValues>(k: K, v: VenueFormValues[K]) => setF((p) => ({ ...p, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (f.name.trim().length < 2) local.name = "Give the venue a name";
    if (!f.location.country || !f.location.city) local.location = "Country and city are required";
    if (f.address.trim().length < 3) local.address = "Street address is required";
    if (!(Number(f.hourlyPrice) >= 0) || f.hourlyPrice.trim() === "") local.hourlyPrice = "Enter an hourly price (0 is allowed for free grounds)";
    setErrors(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      const res = venueId ? await api.patch<{ id: string }>(`/venues/${venueId}`, toPayload(f)) : await api.post<{ id: string }>("/venues", toPayload(f));
      toast.success(venueId ? "Venue updated" : "Venue listed");
      onSaved(res.data);
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors());
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Venue</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field label="Name" htmlFor="v-name" required error={errors.name}>
            <Input id="v-name" value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="Riverbend Oval" maxLength={120} />
          </Field>
          <Field label="Description" htmlFor="v-desc" hint="What teams should know: boundaries, nets, lighting hours, parking directions.">
            <Textarea id="v-desc" rows={4} value={f.description} onChange={(e) => set("description", e.target.value)} maxLength={3000} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ground type" htmlFor="v-ground">
              <NativeSelect id="v-ground" value={f.groundType} onChange={(e) => set("groundType", e.target.value)}>
                {GROUND_TYPES.map((g) => (
                  <option key={g} value={g}>
                    {humanize(g)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Pitch type" htmlFor="v-pitch">
              <NativeSelect id="v-pitch" value={f.pitchType} onChange={(e) => set("pitchType", e.target.value)}>
                {PITCH_TYPES.map((g) => (
                  <option key={g} value={g}>
                    {humanize(g)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Location</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <LocationPicker value={f.location} onChange={(v) => set("location", v)} required errors={errors.location ? { country: errors.location } : {}} />
          <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
            <Field label="Street address" htmlFor="v-address" required error={errors.address}>
              <Input id="v-address" value={f.address} onChange={(e) => set("address", e.target.value)} placeholder="1200 Riverbend Rd NW" maxLength={300} />
            </Field>
            <Field label="Postal code" htmlFor="v-postal" error={errors.postalCode}>
              <Input id="v-postal" value={f.postalCode} onChange={(e) => set("postalCode", e.target.value)} maxLength={20} />
            </Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Latitude" htmlFor="v-lat" hint="Optional — enables distance search." error={errors.latitude}>
              <Input id="v-lat" type="number" step="any" min={-90} max={90} value={f.latitude} onChange={(e) => set("latitude", e.target.value)} />
            </Field>
            <Field label="Longitude" htmlFor="v-lng" error={errors.longitude}>
              <Input id="v-lng" type="number" step="any" min={-180} max={180} value={f.longitude} onChange={(e) => set("longitude", e.target.value)} />
            </Field>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Pricing &amp; facilities</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Hourly price" htmlFor="v-price" required error={errors.hourlyPrice ?? errors["hourlyPrice.amountMinor"]}>
              <Input id="v-price" type="number" min={0} step="0.01" inputMode="decimal" value={f.hourlyPrice} onChange={(e) => set("hourlyPrice", e.target.value)} placeholder="60.00" />
            </Field>
            <Field label="Currency" htmlFor="v-currency">
              <NativeSelect id="v-currency" value={f.currency} onChange={(e) => set("currency", e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Capacity (spectators)" htmlFor="v-cap" error={errors.capacity}>
              <Input id="v-cap" type="number" min={0} value={f.capacity} onChange={(e) => set("capacity", e.target.value)} />
            </Field>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["hasLighting", "Floodlights"],
                ["hasParking", "Parking"],
                ["hasChangingRooms", "Changing rooms"],
                ["hasEquipment", "Equipment available"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="flex cursor-pointer items-center gap-2 rounded-lg border border-border/60 p-3 text-sm hover:bg-muted/40">
                <input type="checkbox" className="accent-primary" checked={f[k]} onChange={(e) => set(k, e.target.checked)} /> {label}
              </label>
            ))}
          </div>
          {f.hasEquipment ? (
            <Field label="Equipment details" htmlFor="v-equip" hint="Stumps, mats, bowling machine, balls…">
              <Textarea id="v-equip" rows={2} value={f.equipmentDetails} onChange={(e) => set("equipmentDetails", e.target.value)} maxLength={1000} />
            </Field>
          ) : null}
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="accent-primary" checked={f.isActive} onChange={(e) => set("isActive", e.target.checked)} /> Listing is active and visible in search
          </label>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button type="submit" loading={busy}>
          {submitLabel ?? (venueId ? "Save changes" : "List venue")}
        </Button>
      </div>
    </form>
  );
}

/* ----------------------------- availability ----------------------------- */

export interface AvailabilitySlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  priceOverride: { amountMinor: number; currency: string } | null;
}

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Weekly opening hours + blackout dates. Saves with `PUT /venues/:id/availability` (replaces the whole schedule). */
export function AvailabilityEditor({ venueId, currency, initialSlots, initialBlackouts, onSaved }: { venueId: string; currency: string; initialSlots: AvailabilitySlot[]; initialBlackouts: string[]; onSaved?: () => void }) {
  const [slots, setSlots] = useState<AvailabilitySlot[]>(initialSlots);
  const [blackouts, setBlackouts] = useState<string[]>(initialBlackouts);
  const [newDate, setNewDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (i: number, patch: Partial<AvailabilitySlot>) => setSlots((p) => p.map((s, idx) => (idx === i ? { ...s, ...patch } : s)));
  const addSlot = () => setSlots((p) => [...p, { dayOfWeek: 6, startTime: "09:00", endTime: "18:00", priceOverride: null }]);
  const applyToAllDays = () => {
    const template = slots[0];
    if (!template) return;
    setSlots([0, 1, 2, 3, 4, 5, 6].map((d) => ({ ...template, dayOfWeek: d })));
  };

  const save = async () => {
    setError(null);
    for (const s of slots) if (s.endTime <= s.startTime) return setError(`${DAY_NAMES[s.dayOfWeek]}: the slot ends before it starts.`);
    setBusy(true);
    try {
      await api.put(`/venues/${venueId}/availability`, { slots: slots.map((s) => ({ ...s, startTime: s.startTime.slice(0, 5), endTime: s.endTime.slice(0, 5) })), blackoutDates: blackouts });
      toast.success("Availability saved");
      onSaved?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-4">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Weekly opening hours</h3>
          <div className="flex gap-2">
            {slots.length ? (
              <Button type="button" variant="ghost" size="sm" onClick={applyToAllDays}>
                Copy first row to every day
              </Button>
            ) : null}
            <Button type="button" variant="outline" size="sm" onClick={addSlot}>
              <Plus className="size-3.5" /> Add slot
            </Button>
          </div>
        </div>
        {slots.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No opening hours yet — the calendar shows every day as closed until you add at least one slot.</p> : null}
        <div className="grid gap-2">
          {slots
            .map((s, i) => ({ s, i }))
            .sort((a, b) => a.s.dayOfWeek - b.s.dayOfWeek || a.s.startTime.localeCompare(b.s.startTime))
            .map(({ s, i }) => (
              <div key={i} className="grid items-end gap-2 rounded-lg border border-border/60 p-2 sm:grid-cols-[1.2fr_1fr_1fr_1fr_auto]">
                <Field label="Day">
                  <NativeSelect value={s.dayOfWeek} onChange={(e) => update(i, { dayOfWeek: Number(e.target.value) })}>
                    {DAY_NAMES.map((d, idx) => (
                      <option key={d} value={idx}>
                        {d}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="Opens">
                  <Input type="time" value={s.startTime.slice(0, 5)} onChange={(e) => update(i, { startTime: e.target.value })} />
                </Field>
                <Field label="Closes">
                  <Input type="time" value={s.endTime.slice(0, 5)} onChange={(e) => update(i, { endTime: e.target.value })} />
                </Field>
                <Field label={`Price override (${currency}/h)`}>
                  <Input type="number" min={0} step="0.01" placeholder="default" value={s.priceOverride ? (s.priceOverride.amountMinor / 100).toFixed(2) : ""} onChange={(e) => update(i, { priceOverride: e.target.value === "" ? null : { amountMinor: Math.round(Number(e.target.value) * 100), currency } })} />
                </Field>
                <Button type="button" variant="ghost" size="icon" aria-label="Remove slot" onClick={() => setSlots((p) => p.filter((_, idx) => idx !== i))}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-semibold">Blackout dates</h3>
        <div className="flex flex-wrap items-center gap-2">
          {blackouts.map((d) => (
            <span key={d} className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2.5 py-1 text-xs">
              {d}
              <button type="button" aria-label={`Remove ${d}`} className="text-muted-foreground hover:text-destructive" onClick={() => setBlackouts((p) => p.filter((x) => x !== d))}>
                ×
              </button>
            </span>
          ))}
          <Input type="date" className="w-44" value={newDate} onChange={(e) => setNewDate(e.target.value)} />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!newDate}
            onClick={() => {
              if (newDate && !blackouts.includes(newDate)) setBlackouts((p) => [...p, newDate].sort());
              setNewDate("");
            }}
          >
            Add blackout
          </Button>
        </div>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      <div className="flex justify-end">
        <Button type="button" onClick={save} loading={busy}>
          Save availability
        </Button>
      </div>
    </div>
  );
}
