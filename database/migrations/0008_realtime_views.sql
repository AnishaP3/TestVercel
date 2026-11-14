-- 0008 — Supabase Realtime publication (guarded) and read-optimised views

-- Live scoring: clients subscribe to match_events (new balls) and matches (status / scoreboard cache).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      execute 'alter publication supabase_realtime add table public.match_events';
    exception when duplicate_object then null; end;
    begin
      execute 'alter publication supabase_realtime add table public.matches';
    exception when duplicate_object then null; end;
    begin
      execute 'alter publication supabase_realtime add table public.notifications';
    exception when duplicate_object then null; end;
    begin
      execute 'alter publication supabase_realtime add table public.tournament_standings';
    exception when duplicate_object then null; end;
  end if;
end $$;

-- Replica identity so UPDATE payloads carry full rows to realtime subscribers.
alter table public.matches replica identity full;
alter table public.tournament_standings replica identity full;

-- Public user summary (safe subset of users for directories, scorecards, posts).
create or replace view public.user_summaries as
  select u.id, u.full_name, u.avatar_url, u.city, u.country, u.country_code, u.status, u.is_demo
    from public.users u
   where u.status = 'active';
grant select on public.user_summaries to anon, authenticated, service_role;

-- Live matches feed.
create or replace view public.live_matches as
  select m.id, m.title, m.status, m.format, m.scheduled_at, m.started_at, m.city, m.country,
         m.team_a_id, ta.name as team_a_name, ta.short_name as team_a_short, ta.logo_url as team_a_logo,
         m.team_b_id, tb.name as team_b_name, tb.short_name as team_b_short, tb.logo_url as team_b_logo,
         m.tournament_id, m.scoreboard, m.last_sequence, m.is_demo, m.updated_at
    from public.matches m
    join public.teams ta on ta.id = m.team_a_id
    join public.teams tb on tb.id = m.team_b_id
   where m.is_public and m.status in ('toss','live','innings_break','interrupted');
grant select on public.live_matches to anon, authenticated, service_role;

-- Team record (wins/losses) derived from completed matches.
create or replace view public.team_records as
  select t.id as team_id,
         count(m.id) filter (where m.status in ('completed','no_result','abandoned')) as matches,
         count(m.id) filter (where m.result_type in ('win','super_over') and m.winner_team_id = t.id) as wins,
         count(m.id) filter (where m.result_type in ('win','super_over') and m.winner_team_id is not null and m.winner_team_id <> t.id) as losses,
         count(m.id) filter (where m.result_type = 'tie') as ties,
         count(m.id) filter (where m.result_type in ('no_result','abandoned','draw')) as no_results
    from public.teams t
    left join public.matches m on (m.team_a_id = t.id or m.team_b_id = t.id)
   group by t.id;
grant select on public.team_records to anon, authenticated, service_role;

create table public.schema_metadata (
  key text primary key,
  value text not null
);
insert into public.schema_metadata (key, value) values ('schema_version', '0008') on conflict (key) do update set value = excluded.value;
alter table public.schema_metadata enable row level security;
create policy schema_metadata_public on public.schema_metadata for select to anon, authenticated using (true);
grant select on public.schema_metadata to anon, authenticated, service_role;
