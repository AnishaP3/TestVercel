-- 0005 — matches, participants, the append-only scoring event log, derived performance rows,
--        tournament fixtures & standings caches

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  title text,
  created_by uuid not null references public.users(id) on delete restrict,
  team_a_id uuid not null references public.teams(id) on delete restrict,
  team_b_id uuid not null references public.teams(id) on delete restrict,
  tournament_id uuid references public.tournaments(id) on delete set null,
  fixture_id uuid,                                  -- FK added below
  venue_id uuid references public.venues(id) on delete set null,
  ground_name text,
  city text,
  country text,
  scheduled_at timestamptz not null,
  started_at timestamptz,
  completed_at timestamptz,
  status match_status not null default 'scheduled',

  -- configuration (MatchConfig)
  format match_format not null default 't20',
  overs_per_innings smallint,                       -- null = unlimited (multi-day)
  balls_per_over smallint not null default 6 check (balls_per_over between 4 and 10),
  players_per_side smallint not null default 11 check (players_per_side between 2 and 15),
  innings_per_side smallint not null default 1 check (innings_per_side in (1, 2)),
  max_overs_per_bowler smallint,
  free_hit_on_no_ball boolean not null default true,
  no_ball_runs smallint not null default 1,
  wide_runs smallint not null default 1,
  super_over_on_tie boolean not null default false,
  super_over_balls smallint not null default 6,
  custom_format_id uuid references public.custom_formats(id) on delete set null,
  modifiers jsonb not null default '{}'::jsonb,
  performance_rule_set_id uuid references public.performance_rule_sets(id) on delete set null,
  ball_type ball_type not null default 'leather_white',
  playing_conditions text,
  skill_level skill_level,
  is_public boolean not null default true,
  looking_for_players boolean not null default false,

  -- toss & result (denormalised from the event log for querying; the log is the source of truth)
  toss_won_by_team_id uuid references public.teams(id) on delete set null,
  toss_decision toss_decision,
  result_type match_result_type,
  winner_team_id uuid references public.teams(id) on delete set null,
  result_summary text,
  verification verification_level not null default 'self_reported',
  verified_by uuid references public.users(id) on delete set null,
  verified_at timestamptz,

  -- derived-state cache (recomputed from match_events inside the same transaction as every append)
  last_sequence integer not null default 0,
  state_cache jsonb,
  scoreboard jsonb,
  state_version integer not null default 1,

  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (team_a_id <> team_b_id)
);
create index matches_status_time_idx on public.matches (status, scheduled_at);
create index matches_team_a_idx on public.matches (team_a_id, scheduled_at desc);
create index matches_team_b_idx on public.matches (team_b_id, scheduled_at desc);
create index matches_tournament_idx on public.matches (tournament_id) where tournament_id is not null;
create index matches_live_idx on public.matches (scheduled_at) where status in ('toss','live','innings_break','interrupted');
create index matches_open_idx on public.matches (country, city) where looking_for_players and status = 'scheduled';
create trigger matches_set_updated_at before update on public.matches for each row execute function public.set_updated_at();

alter table public.player_achievements add constraint player_achievements_match_fk foreign key (match_id) references public.matches(id) on delete set null;
alter table public.venue_bookings add constraint venue_bookings_match_fk foreign key (match_id) references public.matches(id) on delete set null;

create table public.match_players (
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id uuid not null references public.users(id) on delete cascade,
  is_playing_xi boolean not null default true,
  is_substitute boolean not null default false,
  is_impact_player boolean not null default false,
  is_captain boolean not null default false,
  is_wicketkeeper boolean not null default false,
  batting_order smallint check (batting_order between 1 and 15),
  confirmed boolean not null default false,
  primary key (match_id, player_id)
);
create index match_players_team_idx on public.match_players (match_id, team_id);
create index match_players_player_idx on public.match_players (player_id);

create table public.match_officials (
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role match_participant_role not null check (role <> 'player'),
  assigned_by uuid references public.users(id) on delete set null,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (match_id, user_id, role)
);
create index match_officials_user_idx on public.match_officials (user_id);

create table public.match_invitations (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  role match_participant_role not null,
  invited_user_id uuid references public.users(id) on delete cascade,
  invited_email citext,
  invited_by uuid not null references public.users(id) on delete cascade,
  message text,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  status invitation_status not null default 'pending',
  expires_at timestamptz not null,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  check (invited_user_id is not null or invited_email is not null)
);
create index match_invitations_user_idx on public.match_invitations (invited_user_id) where status = 'pending';
create index match_invitations_match_idx on public.match_invitations (match_id);

-- ---------------------------------------------------------------------------
-- Event-sourced scoring log. Every delivery/incident is one row; the scoreboard is derived.
-- Rows are never updated or deleted: corrections are new `void` / `correct` events.
-- ---------------------------------------------------------------------------
create table public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  sequence integer not null check (sequence > 0),
  event_type text not null,
  innings_number smallint,
  payload jsonb not null,
  client_event_id text,
  recorded_by uuid references public.users(id) on delete set null,
  recorded_at timestamptz not null default now(),
  unique (match_id, sequence)
);
create unique index match_events_client_id_idx on public.match_events (match_id, client_event_id) where client_event_id is not null;
create index match_events_match_type_idx on public.match_events (match_id, event_type);

create trigger match_events_append_only before update or delete on public.match_events
  for each row execute function public.reject_mutation();

-- Enforce monotonic sequences per match (the API also serialises appends with SELECT … FOR UPDATE on matches).
create or replace function public.match_events_check_sequence() returns trigger language plpgsql as $$
declare expected integer;
begin
  select last_sequence + 1 into expected from public.matches where id = new.match_id for update;
  if expected is null then
    raise exception 'match % does not exist', new.match_id using errcode = '23503';
  end if;
  if new.sequence <> expected then
    raise exception 'event sequence % does not follow last sequence % for match %', new.sequence, expected - 1, new.match_id
      using errcode = '40001';   -- serialization_failure → clients retry with the latest state
  end if;
  update public.matches set last_sequence = new.sequence where id = new.match_id;
  return new;
end $$;
create trigger match_events_sequence before insert on public.match_events
  for each row execute function public.match_events_check_sequence();

-- Scorer sessions: who currently holds scoring rights (prevents two scorers appending blindly).
create table public.match_scoring_sessions (
  match_id uuid primary key references public.matches(id) on delete cascade,
  scorer_id uuid not null references public.users(id) on delete cascade,
  device_label text,
  started_at timestamptz not null default now(),
  heartbeat_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Derived per-player performance rows (recomputed from the event log after every append;
-- used for statistics, leaderboards, awards and sponsor/analyst views).
-- ---------------------------------------------------------------------------
create table public.player_match_performances (
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.users(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  format match_format not null,
  verification verification_level not null default 'self_reported',
  match_date date not null,
  competition_level competition_level not null default 'social',
  batted boolean not null default false,
  batting_innings smallint not null default 0,
  runs integer not null default 0,
  balls_faced integer not null default 0,
  fours integer not null default 0,
  sixes integer not null default 0,
  not_out boolean not null default false,
  dismissal_type dismissal_type,
  highest_innings_runs integer not null default 0,
  bowled boolean not null default false,
  balls_bowled integer not null default 0,
  runs_conceded integer not null default 0,
  wickets integer not null default 0,
  maidens integer not null default 0,
  dots integer not null default 0,
  wides integer not null default 0,
  no_balls integer not null default 0,
  hat_tricks integer not null default 0,
  catches integer not null default 0,
  run_outs_direct integer not null default 0,
  run_outs_assisted integer not null default 0,
  stumpings integer not null default 0,
  dropped_catches integer not null default 0,
  misfields integer not null default 0,
  runs_saved integer not null default 0,
  boundary_saves integer not null default 0,
  successful_throws integer not null default 0,
  wicketkeeping_contributions integer not null default 0,
  fielding_points numeric(10,2) not null default 0,
  batting_points numeric(10,2) not null default 0,
  bowling_points numeric(10,2) not null default 0,
  total_points numeric(10,2) not null default 0,
  is_player_of_the_match boolean not null default false,
  awards text[] not null default '{}',
  points_breakdown jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (match_id, player_id)
);
create index pmp_player_idx on public.player_match_performances (player_id, match_date desc);
create index pmp_team_idx on public.player_match_performances (team_id, match_date desc);
create index pmp_leaderboard_idx on public.player_match_performances (format, verification, total_points desc);

create table public.match_summaries (
  match_id uuid primary key references public.matches(id) on delete cascade,
  headline text not null,
  paragraphs text[] not null default '{}',
  facts jsonb not null default '{}'::jsonb,
  ai_generated boolean not null default false,
  model text,
  generated_at timestamptz not null default now()
);

create table public.match_disputes (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  raised_by uuid not null references public.users(id) on delete cascade,
  category text not null check (category in ('scoring_error','result','conduct','eligibility','other')),
  description text not null,
  status text not null default 'open' check (status in ('open','under_review','resolved','rejected')),
  resolution text,
  resolved_by uuid references public.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index match_disputes_match_idx on public.match_disputes (match_id);

create table public.sportsmanship_ratings (
  match_id uuid not null references public.matches(id) on delete cascade,
  rater_id uuid not null references public.users(id) on delete cascade,
  rated_team_id uuid not null references public.teams(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  primary key (match_id, rater_id, rated_team_id)
);

-- ---------------------------------------------------------------------------
-- Tournament fixtures and standings cache
-- ---------------------------------------------------------------------------
create table public.tournament_fixtures (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  code text not null,                        -- stable generator code, e.g. "R1M3", "SF1"
  stage fixture_stage not null,
  round smallint not null default 1,
  match_number smallint not null,
  group_key text,
  home_slot jsonb not null,                  -- {kind:"team",teamId} | {kind:"placeholder",label,sourceCode?}
  away_slot jsonb not null,
  home_team_id uuid references public.teams(id) on delete set null,
  away_team_id uuid references public.teams(id) on delete set null,
  venue_id uuid references public.venues(id) on delete set null,
  scheduled_at timestamptz,
  match_id uuid references public.matches(id) on delete set null,
  winner_team_id uuid references public.teams(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (tournament_id, code)
);
create index tournament_fixtures_tournament_idx on public.tournament_fixtures (tournament_id, round, match_number);
alter table public.matches add constraint matches_fixture_fk foreign key (fixture_id) references public.tournament_fixtures(id) on delete set null;

create table public.tournament_standings (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  group_key text,
  played integer not null default 0,
  won integer not null default 0,
  lost integer not null default 0,
  tied integer not null default 0,
  no_result integer not null default 0,
  points numeric(6,1) not null default 0,
  bonus_points numeric(6,1) not null default 0,
  runs_for integer not null default 0,
  balls_faced integer not null default 0,
  runs_against integer not null default 0,
  balls_bowled integer not null default 0,
  nrr numeric(7,3),
  fielding_points numeric(10,2) not null default 0,
  rank integer,
  form text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (tournament_id, team_id)
);

-- Participation helpers for RLS.
create or replace function public.is_match_participant(target_match uuid, target_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.matches m where m.id = target_match and m.created_by = target_user)
      or exists (select 1 from public.match_players mp where mp.match_id = target_match and mp.player_id = target_user)
      or exists (select 1 from public.match_officials mo where mo.match_id = target_match and mo.user_id = target_user)
      or exists (select 1 from public.matches m where m.id = target_match and (public.is_team_manager(m.team_a_id, target_user) or public.is_team_manager(m.team_b_id, target_user)))
$$;

create or replace function public.can_score_match(target_match uuid, target_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.matches m where m.id = target_match and m.created_by = target_user)
      or exists (select 1 from public.match_officials mo where mo.match_id = target_match and mo.user_id = target_user and mo.role = 'scorer')
      or exists (select 1 from public.matches m where m.id = target_match and (public.is_team_manager(m.team_a_id, target_user) or public.is_team_manager(m.team_b_id, target_user)))
      or exists (select 1 from public.matches m join public.tournaments t on t.id = m.tournament_id where m.id = target_match and public.is_tournament_organizer(t.id, target_user))
      or public.has_role(target_user, 'administrator')
$$;
