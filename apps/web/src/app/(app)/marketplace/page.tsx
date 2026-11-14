"use client";

import { MarketplaceCategory } from "@smart-cricket/types";
import { MapPin, Plus, ShoppingBag } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge, EmptyState, ErrorState, ListSkeleton, PageHeader } from "@/components/shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi, useDebounced } from "@/lib/hooks";
import { formatMoney, humanize } from "@/lib/utils";

export interface Listing {
  id: string;
  ownerId: string;
  ownerName: string;
  ownerAvatar: string | null;
  category: string;
  title: string;
  description: string;
  priceMinor: number;
  currency: string;
  priceUnit: string;
  country: string;
  city: string;
  photoUrls: string[];
  condition: string | null;
  isActive: boolean;
  isDemo: boolean;
  createdAt: string;
}

const UNIT: Record<string, string> = { flat: "", per_hour: "/hr", per_day: "/day", per_session: "/session", per_match: "/match" };

export default function MarketplacePage() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [mine, setMine] = useState(false);
  const dq = useDebounced(q, 350);
  const dCity = useDebounced(city, 350);
  const { data, error, loading, refetch } = useApi<Listing[]>("/marketplace/listings", { query: { q: dq || undefined, category: category || undefined, city: dCity || undefined, mine: mine || undefined, pageSize: 30 }, deps: [user?.id] });
  return (
    <>
      <PageHeader
        title="Marketplace"
        description="Equipment rental and lending, used gear, nets and bowling machines, coaching, scoring, umpiring and media services from the community."
        actions={
          user ? (
            <div className="flex gap-2">
              <Button asChild variant="outline">
                <Link href="/marketplace/requests">My requests</Link>
              </Button>
              <NewListingDialog onCreated={refetch} />
            </div>
          ) : null
        }
      />
      <div className="mb-5 grid gap-2 sm:grid-cols-4">
        <Input placeholder="Search listings" value={q} onChange={(e) => setQ(e.target.value)} />
        <NativeSelect value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {MarketplaceCategory.options.map((c) => (
            <option key={c} value={c}>
              {humanize(c)}
            </option>
          ))}
        </NativeSelect>
        <Input placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} />
        {user ? (
          <label className="flex h-10 items-center gap-2 rounded-lg border border-input px-3 text-sm">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="accent-[var(--primary)]" /> My listings
          </label>
        ) : null}
      </div>
      {loading && !data ? (
        <ListSkeleton rows={6} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon={ShoppingBag} title="No listings" description="List equipment or a service to get started." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {data.map((l) => (
            <Link key={l.id} href={`/marketplace/${l.id}`}>
              <Card className="h-full overflow-hidden transition-colors hover:border-primary/40">
                <div className="relative h-28 bg-gradient-to-br from-secondary via-muted to-background">
                  {l.photoUrls[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={l.photoUrls[0]} alt="" className="size-full object-cover" />
                  ) : (
                    <ShoppingBag className="absolute right-3 top-3 size-6 text-primary/40" />
                  )}
                  <div className="absolute left-3 top-3 flex gap-1.5">
                    <Badge variant="secondary">{humanize(l.category)}</Badge>
                    <DemoBadge isDemo={l.isDemo} />
                  </div>
                </div>
                <div className="p-4">
                  <h3 className="line-clamp-1 font-semibold">{l.title}</h3>
                  <div className="mt-0.5 font-mono text-sm font-semibold text-primary">
                    {formatMoney(l.priceMinor, l.currency)}
                    <span className="text-xs font-normal text-muted-foreground">{UNIT[l.priceUnit] ?? ""}</span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3" /> {l.city}, {l.country}
                    </span>
                    {l.condition ? <span>{humanize(l.condition)}</span> : null}
                  </div>
                  {!l.isActive ? <Badge variant="muted" className="mt-2">Inactive</Badge> : null}
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function NewListingDialog({ onCreated }: { onCreated: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [f, setF] = useState({ category: "equipment_rental", title: "", description: "", price: "", currency: "USD", priceUnit: "flat", country: "", city: "", condition: "" });
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" /> New listing
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Create a listing</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <Field label="Category">
            <NativeSelect value={f.category} onChange={(e) => set("category", e.target.value)}>
              {MarketplaceCategory.options.map((c) => (
                <option key={c} value={c}>
                  {humanize(c)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Title *" error={errors.title}>
            <Input value={f.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field label="Description *" error={errors.description}>
            <Textarea rows={3} value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Price *" error={errors.price}>
              <Input type="number" min={0} step="0.01" value={f.price} onChange={(e) => set("price", e.target.value)} />
            </Field>
            <Field label="Currency">
              <Input value={f.currency} maxLength={3} onChange={(e) => set("currency", e.target.value.toUpperCase())} />
            </Field>
            <Field label="Unit">
              <NativeSelect value={f.priceUnit} onChange={(e) => set("priceUnit", e.target.value)}>
                {["flat", "per_hour", "per_day", "per_session", "per_match"].map((u) => (
                  <option key={u} value={u}>
                    {humanize(u)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Country *" error={errors.country}>
              <Input value={f.country} onChange={(e) => set("country", e.target.value)} />
            </Field>
            <Field label="City *" error={errors.city}>
              <Input value={f.city} onChange={(e) => set("city", e.target.value)} />
            </Field>
            <Field label="Condition">
              <NativeSelect value={f.condition} onChange={(e) => set("condition", e.target.value)}>
                <option value="">n/a (service)</option>
                {["new", "like_new", "good", "fair"].map((c) => (
                  <option key={c} value={c}>
                    {humanize(c)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true);
              setErrors({});
              try {
                await api.post("/marketplace/listings", { category: f.category, title: f.title, description: f.description, price: { amountMinor: Math.round(Number(f.price) * 100), currency: f.currency }, priceUnit: f.priceUnit, country: f.country, city: f.city, condition: f.condition || null });
                toast.success("Listing published");
                setOpen(false);
                onCreated();
              } catch (err) {
                if (err instanceof ApiError) setErrors(err.fieldErrors());
                toast.error(errorMessage(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            Publish listing
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
