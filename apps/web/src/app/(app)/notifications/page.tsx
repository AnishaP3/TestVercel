"use client";

import type { NotificationType } from "@smart-cricket/types";
import { Bell, BellOff, Check, CheckCheck, ExternalLink, Settings2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/misc";
import { EmptyState, ErrorState, ListSkeleton, Notice, PageHeader, Pagination } from "@/components/shared/states";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth/context";
import { useApi, useEventStream } from "@/lib/hooks";
import { cn, humanize, relativeTime } from "@/lib/utils";

interface NotificationRow {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, unknown>;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}
interface Preferences {
  emailEnabled: boolean;
  inAppEnabled: boolean;
  mutedTypes: NotificationType[];
}

const TYPE_LABELS: Record<NotificationType, string> = {
  team_invitation: "Team invitations",
  team_join_request: "Join requests",
  match_invitation: "Match invitations",
  match_scheduled: "Match scheduled",
  match_started: "Match started",
  match_result: "Match results",
  tournament_update: "Tournament updates",
  booking_update: "Booking updates",
  analysis_update: "Analysis updates",
  sponsorship_update: "Sponsorship updates",
  challenge: "Challenges",
  achievement: "Achievements",
  system: "System & account",
};

const PAGE_SIZE = 20;

export default function NotificationsPage() {
  const { user, loading: authLoading, refresh, client } = useAuth();
  const [token, setToken] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [busy, setBusy] = useState(false);
  const list = useApi<NotificationRow[]>(user ? "/notifications" : null, { query: { page, pageSize: PAGE_SIZE, unreadOnly: unreadOnly || undefined } });
  const unread = Number((list.meta as { unread?: number } | undefined)?.unread ?? 0);
  const total = Number((list.meta as { pagination?: { total?: number } } | undefined)?.pagination?.total ?? 0);

  // EventSource cannot send headers, so the stream takes the bearer token as a query parameter (API accepts it for /stream only).
  useEffect(() => {
    let cancelled = false;
    if (!user) return;
    void client.getToken().then((t) => {
      if (!cancelled) setToken(t);
    });
    return () => {
      cancelled = true;
    };
  }, [user, client]);

  // New notifications arrive over SSE; refetch the current page so the list and counters stay current.
  const connected = useEventStream(
    user && token ? "/notifications/stream" : null,
    (type) => {
      if (type === "notification") void list.refetch();
    },
    token,
  );

  useEffect(() => {
    setPage(1);
  }, [unreadOnly]);

  async function markRead(n: NotificationRow) {
    if (n.readAt) return;
    list.setData((rows) => (rows ?? []).map((r) => (r.id === n.id ? { ...r, readAt: new Date().toISOString() } : r)));
    try {
      await api.post(`/notifications/${n.id}/read`, {});
      void list.refetch();
      void refresh();
    } catch (err) {
      toast.error(errorMessage(err, "Could not mark as read"));
      void list.refetch();
    }
  }

  async function markAll() {
    setBusy(true);
    try {
      const res = await api.post<{ updated: number }>("/notifications/read-all", {});
      toast.success(res.data.updated ? `${res.data.updated} marked as read` : "Nothing unread");
      await list.refetch();
      void refresh();
    } catch (err) {
      toast.error(errorMessage(err, "Could not update notifications"));
    } finally {
      setBusy(false);
    }
  }

  if (authLoading) return <ListSkeleton rows={5} />;
  if (!user) {
    return (
      <EmptyState
        icon={Bell}
        title="Sign in to see your notifications"
        description="Team invitations, match updates, bookings and results land here."
        action={
          <Button asChild>
            <Link href="/auth/login?next=/notifications">Sign in</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <PageHeader
        title="Notifications"
        description={unread ? `${unread} unread` : "You're all caught up."}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" title={connected ? "Receiving notifications live" : "Live stream disconnected — the list still refreshes when you act"}>
              <span className={cn("size-1.5 rounded-full", connected ? "bg-emerald-400" : "bg-muted-foreground/40")} />
              {connected ? "live" : "offline"}
            </span>
            <Button variant="outline" size="sm" onClick={() => setUnreadOnly((v) => !v)} aria-pressed={unreadOnly}>
              {unreadOnly ? "Show all" : "Unread only"}
            </Button>
            <Button variant="outline" size="sm" onClick={markAll} loading={busy} disabled={!unread}>
              <CheckCheck className="size-4" /> Mark all read
            </Button>
            <Button variant={showPrefs ? "secondary" : "ghost"} size="sm" onClick={() => setShowPrefs((v) => !v)} aria-expanded={showPrefs}>
              <Settings2 className="size-4" /> Preferences
            </Button>
          </div>
        }
      />

      {showPrefs ? <PreferencesCard /> : null}

      {list.loading && !list.data ? (
        <ListSkeleton rows={6} />
      ) : list.error ? (
        <ErrorState message={list.error} retry={list.refetch} />
      ) : !list.data?.length ? (
        <EmptyState icon={unreadOnly ? CheckCheck : BellOff} title={unreadOnly ? "No unread notifications" : "No notifications yet"} description={unreadOnly ? "Everything has been read." : "When a team invites you, a match you're in starts, or a booking changes, you'll see it here."} />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
          {list.data.map((n) => (
            <li key={n.id} className={cn("flex gap-3 px-4 py-3", !n.readAt && "bg-primary/5")}>
              <span className={cn("mt-2 size-2 shrink-0 rounded-full", n.readAt ? "bg-transparent" : "bg-primary")} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("text-sm", !n.readAt && "font-semibold")}>{n.title}</span>
                  <Badge variant="muted" className="text-[10px]">
                    {humanize(n.type)}
                  </Badge>
                  <span className="ml-auto text-xs text-muted-foreground" title={new Date(n.createdAt).toLocaleString()}>
                    {relativeTime(n.createdAt)}
                  </span>
                </div>
                {n.body ? <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p> : null}
                <div className="mt-1.5 flex items-center gap-3 text-xs">
                  {n.link ? (
                    <Link href={n.link} onClick={() => void markRead(n)} className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
                      Open <ExternalLink className="size-3" />
                    </Link>
                  ) : null}
                  {!n.readAt ? (
                    <button type="button" onClick={() => void markRead(n)} className="inline-flex items-center gap-1 text-muted-foreground hover:text-foreground">
                      <Check className="size-3" /> Mark read
                    </button>
                  ) : null}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {total > PAGE_SIZE ? <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPage={setPage} /> : null}
    </div>
  );
}

function PreferencesCard() {
  const prefs = useApi<Preferences>("/notifications/preferences");
  const [draft, setDraft] = useState<Preferences | null>(null);
  const [saving, setSaving] = useState(false);
  const value = draft ?? prefs.data;

  async function save(next: Preferences) {
    setDraft(next);
    setSaving(true);
    try {
      const res = await api.put<Preferences>("/notifications/preferences", next);
      prefs.setData(res.data);
      setDraft(null);
    } catch (err) {
      toast.error(errorMessage(err, "Could not save preferences"));
      setDraft(null);
    } finally {
      setSaving(false);
    }
  }

  if (prefs.loading && !value) return <ListSkeleton rows={2} />;
  if (prefs.error || !value) return <ErrorState message={prefs.error ?? "Preferences unavailable"} retry={prefs.refetch} />;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Notification preferences</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
            <span>
              In-app notifications
              <span className="block text-xs text-muted-foreground">Bell counter and this page</span>
            </span>
            <Switch checked={value.inAppEnabled} disabled={saving} onCheckedChange={(v) => void save({ ...value, inAppEnabled: v })} />
          </label>
          <label className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
            <span>
              E-mail notifications
              <span className="block text-xs text-muted-foreground">Delivered only when an e-mail provider is configured</span>
            </span>
            <Switch checked={value.emailEnabled} disabled={saving} onCheckedChange={(v) => void save({ ...value, emailEnabled: v })} />
          </label>
        </div>
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Muted types</div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(TYPE_LABELS) as NotificationType[]).map((t) => {
              const muted = value.mutedTypes.includes(t);
              return (
                <label key={t} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
                  <span>{TYPE_LABELS[t]}</span>
                  <Switch checked={!muted} disabled={saving} onCheckedChange={(on) => void save({ ...value, mutedTypes: on ? value.mutedTypes.filter((x) => x !== t) : [...value.mutedTypes, t] })} aria-label={`${TYPE_LABELS[t]} notifications`} />
                </label>
              );
            })}
          </div>
        </div>
        <Notice tone="info">Preferences apply to notifications created from now on. Turning off in-app notifications or muting a type stops those notifications from being created, so they will not appear here later either.</Notice>
      </CardContent>
    </Card>
  );
}
