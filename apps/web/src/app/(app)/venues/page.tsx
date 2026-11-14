"use client";

import { GroundType } from "@smart-cricket/types";
import { Car, Lightbulb, MapPin, Shirt, Star, Warehouse } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader, Pagination } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, NativeSelect } from "@/components/ui/input";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import { formatMoney, humanize } from "@/lib/utils";

export interface VenueListItem {
  id: string;
  providerId: string;
  name: string;
  slug: string;
  description: string | null;
  country: string;
  state: string | null;
  city: string;
  address: string;
  groundType: string;
  pitchType: string;
  photoUrls: string[];
  hourlyPriceMinor: number;
  currency: string;
  hasLighting: boolean;
  hasParking: boolean;
  hasChangingRooms: boolean;
  hasEquipment: boolean;
  equipmentDetails: string | null;
  capacity: number | null;
  ratingAvg: number | string | null;
  ratingCount: number;
  isVerified: boolean;
  isActive: boolean;
  isDemo: boolean;
  providerName: string;
  distanceKm?: number | null;
}

function VenuesInner() {
  const sp = useSearchParams();
  const router = useRouter();
  const { user, hasRole } = useAuth();
  const get = (k: string) => sp.get(k) ?? "";
  const dq = useDebounced(get("q"), 350);
  const dCity = useDebounced(get("city"), 350);
  const page = Number(sp.get("page") ?? 1);
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!("page" in patch)) next.delete("page");
    router.replace(`/venues?${next.toString()}`);
  };
  const { data, meta, error, loading, refetch } = useApi<VenueListItem[]>("/venues", {
    query: { q: dq || undefined, city: dCity || undefined, groundType: get("ground") || undefined, lighting: get("lighting") === "1" || undefined, parking: get("parking") === "1" || undefined, changingRooms: get("changing") === "1" || undefined, availableOn: get("date") || undefined, maxHourlyPriceMinor: get("max") ? Number(get("max")) * 100 : undefined, mine: get("mine") === "1" || undefined, page, pageSize: 18 },
    deps: [user?.id],
  });

  return (
    <>
      <PageHeader
        title="Venues"
        description="Grounds, nets and indoor arenas listed by their providers. Request a booking; the provider approves it — payment runs in test mode until a provider is configured."
        actions={
          user && hasRole("venue_provider") ? (
            <Button asChild>
              <Link href="/venues/new">List a venue</Link>
            </Button>
          ) : null
        }
      />
      <div className="mb-5 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Input placeholder="Search venues" value={get("q")} onChange={(e) => set({ q: e.target.value || null })} className="lg:col-span-2" />
        <Input placeholder="City" value={get("city")} onChange={(e) => set({ city: e.target.value || null })} />
        <NativeSelect value={get("ground")} onChange={(e) => set({ ground: e.target.value || null })}>
          <option value="">Any ground type</option>
          {GroundType.options.map((g) => (
            <option key={g} value={g}>
              {humanize(g)}
            </option>
          ))}
        </NativeSelect>
        <Input type="date" value={get("date")} onChange={(e) => set({ date: e.target.value || null })} aria-label="Available on" />
        <Input type="number" min={0} placeholder="Max price / hour" value={get("max")} onChange={(e) => set({ max: e.target.value || null })} />
        <div className="flex flex-wrap gap-3 text-sm lg:col-span-6">
          {(
            [
              ["lighting", "Floodlights"],
              ["parking", "Parking"],
              ["changing", "Changing rooms"],
            ] as const
          ).map(([k, label]) => (
            <label key={k} className="flex items-center gap-1.5">
              <input type="checkbox" checked={get(k) === "1"} onChange={(e) => set({ [k]: e.target.checked ? "1" : null })} className="accent-[var(--primary)]" /> {label}
            </label>
          ))}
          {user && hasRole("venue_provider") ? (
            <label className="flex items-center gap-1.5">
              <input type="checkbox" checked={get("mine") === "1"} onChange={(e) => set({ mine: e.target.checked ? "1" : null })} className="accent-[var(--primary)]" /> My venues
            </label>
          ) : null}
        </div>
      </div>

      {loading && !data ? (
        <ListSkeleton rows={6} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={Warehouse} title="No venues found" description="Try a different city or fewer filters." />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.map((v) => (
              <Link key={v.id} href={`/venues/${v.id}`}>
                <Card className="h-full overflow-hidden transition-colors hover:border-primary/40">
                  <div className="relative h-32 bg-gradient-to-br from-primary/20 via-secondary to-background">
                    {v.photoUrls[0] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={v.photoUrls[0]} alt="" className="size-full object-cover" />
                    ) : (
                      <Warehouse className="absolute right-4 top-4 size-8 text-primary/40" />
                    )}
                    <div className="absolute left-3 top-3 flex gap-1.5">
                      <Badge variant="secondary">{humanize(v.groundType)}</Badge>
                      <DemoBadge isDemo={v.isDemo} />
                    </div>
                  </div>
                  <div className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold">{v.name}</h3>
                      <div className="whitespace-nowrap font-mono text-sm font-semibold text-primary">
                        {formatMoney(v.hourlyPriceMinor, v.currency)}
                        <span className="text-xs font-normal text-muted-foreground">/hr</span>
                      </div>
                    </div>
                    <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="size-3" /> {[v.city, v.state, v.country].filter(Boolean).join(", ")}
                      {v.distanceKm != null ? ` · ${v.distanceKm} km` : ""}
                    </div>
                    <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
                      {v.hasLighting ? <Lightbulb className="size-4" aria-label="Floodlights" /> : null}
                      {v.hasParking ? <Car className="size-4" aria-label="Parking" /> : null}
                      {v.hasChangingRooms ? <Shirt className="size-4" aria-label="Changing rooms" /> : null}
                      <span className="ml-auto inline-flex items-center gap-1">
                        <Star className={`size-3.5 ${v.ratingCount ? "fill-gold text-gold" : ""}`} /> {v.ratingCount ? `${Number(v.ratingAvg).toFixed(1)} (${v.ratingCount})` : "No reviews yet"}
                      </span>
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
          {meta?.pagination ? <Pagination page={meta.pagination.page} totalPages={meta.pagination.totalPages} onChange={(p) => set({ page: String(p) })} /> : null}
        </>
      )}
    </>
  );
}

export default function VenuesPage() {
  return (
    <Suspense fallback={<ListSkeleton rows={6} />}>
      <VenuesInner />
    </Suspense>
  );
}
