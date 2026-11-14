-- 0009 — LISTEN/NOTIFY bridge so API instances can fan out live scoring and notifications over SSE
--        without depending on Supabase Realtime (which remains available for browser clients).

create or replace function public.notify_smart_cricket() returns trigger language plpgsql as $$
declare
  channel text;
  body jsonb;
begin
  if tg_table_name = 'match_events' then
    channel := 'match:' || new.match_id;
    body := jsonb_build_object('channel', channel, 'type', 'event', 'payload', jsonb_build_object('sequence', new.sequence, 'eventType', new.event_type));
  elsif tg_table_name = 'matches' then
    channel := 'match:' || new.id;
    body := jsonb_build_object('channel', channel, 'type', 'match', 'payload', jsonb_build_object('status', new.status, 'lastSequence', new.last_sequence, 'stateVersion', new.state_version));
  elsif tg_table_name = 'notifications' then
    channel := 'user:' || new.user_id;
    body := jsonb_build_object('channel', channel, 'type', 'notification', 'payload', jsonb_build_object('id', new.id, 'notificationType', new.type, 'title', new.title));
  else
    return new;
  end if;
  -- NOTIFY payloads are limited to 8000 bytes; we only send identifiers and let clients fetch details.
  perform pg_notify('smart_cricket', body::text);
  return new;
end $$;

create trigger match_events_notify after insert on public.match_events for each row execute function public.notify_smart_cricket();
create trigger matches_notify after update of status, last_sequence, scoreboard on public.matches for each row execute function public.notify_smart_cricket();
create trigger notifications_notify after insert on public.notifications for each row execute function public.notify_smart_cricket();

update public.schema_metadata set value = '0009' where key = 'schema_version';
