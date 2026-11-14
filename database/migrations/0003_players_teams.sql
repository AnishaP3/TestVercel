-- 0003 — player profiles, career aggregates, achievements, teams and membership

create table public.player_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  display_name text not null,
  bio text,
  photo_url text,
  age_category age_category not null default 'open',
  preferred_formats match_format[] not null default '{t20}',
  availability availability not null default 'flexible',
  skill_level skill_level not null default 'club',
  batting_style batting_style not null default 'right_hand',
  bowling_style bowling_style not null default 'none',
  primary_role playing_role not null default 'batter',
  secondary_role playing_role,
  can_keep_wicket boolean not null default false,
  club_affiliations text[] not null default '{}',
  previous_teams text[] not null default '{}',
  is_searchable boolean not null default true,
  is_open_to_recruitment boolean not null default false,
  sponsorship_interests text,
  highlight_video_urls text[] not null default '{}',
  is_verified boolean not null default false,          -- identity verified by an administrator (never auto-set)
  career_rating numeric(8,2) not null default 0,
  career_rating_breakdown jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index player_profiles_search_idx on public.player_profiles (skill_level, primary_role, availability) where is_searchable;
create index player_profiles_display_name_trgm_idx on public.player_profiles using gin (display_name gin_trgm_ops);
create trigger player_profiles_set_updated_at before update on public.player_profiles for each row execute function public.set_updated_at();

-- Aggregated career statistics, one row per (player, format, verification level).
-- Recomputed by the API from player_match_performances whenever a match completes or is corrected.
create table public.player_career_stats (
  player_id uuid not null references public.users(id) on delete cascade,
  format match_format not null,
  verification verification_level not null,
  matches integer not null default 0,
  batting_innings integer not null default 0,
  not_outs integer not null default 0,
  runs integer not null default 0,
  balls_faced integer not null default 0,
  highest_score integer not null default 0,
  highest_score_not_out boolean not null default false,
  fours integer not null default 0,
  sixes integer not null default 0,
  fifties integer not null default 0,
  hundreds integer not null default 0,
  ducks integer not null default 0,
  bowling_innings integer not null default 0,
  balls_bowled integer not null default 0,
  runs_conceded integer not null default 0,
  wickets integer not null default 0,
  maidens integer not null default 0,
  best_figures_wickets integer not null default 0,
  best_figures_runs integer,
  five_wicket_hauls integer not null default 0,
  hat_tricks integer not null default 0,
  wides integer not null default 0,
  no_balls integer not null default 0,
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
  performance_points numeric(10,2) not null default 0,
  player_of_the_match_awards integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (player_id, format, verification)
);

create table public.player_achievements (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.users(id) on delete cascade,
  code text not null,                       -- century, five_wicket_haul, hat_trick, player_of_the_match, ...
  match_id uuid,                            -- FK added after matches exist (0005)
  verification verification_level not null default 'self_reported',
  achieved_at timestamptz not null default now(),
  details jsonb not null default '{}'::jsonb
);
create index player_achievements_player_idx on public.player_achievements (player_id, achieved_at desc);

-- ---------------------------------------------------------------------------
-- Teams
-- ---------------------------------------------------------------------------
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  short_name text,
  logo_url text,
  description text,
  country text not null,
  country_code char(2),
  state text,
  city text,
  home_ground_name text,
  home_venue_id uuid,                       -- FK added in 0004 once venues exist
  preferred_format match_format not null default 't20',
  skill_level skill_level not null default 'club',
  owner_id uuid not null references public.users(id) on delete restrict,
  captain_user_id uuid references public.users(id) on delete set null,
  vice_captain_user_id uuid references public.users(id) on delete set null,
  is_recruiting boolean not null default false,
  recruiting_roles playing_role[] not null default '{}',
  primary_color text check (primary_color ~ '^#[0-9a-fA-F]{6}$'),
  is_verified boolean not null default false,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index teams_location_idx on public.teams (country_code, city);
create index teams_name_trgm_idx on public.teams using gin (name gin_trgm_ops);
create trigger teams_set_updated_at before update on public.teams for each row execute function public.set_updated_at();

create table public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role team_member_role not null default 'player',
  playing_role playing_role,
  jersey_number smallint check (jersey_number between 0 and 999),
  availability availability not null default 'flexible',
  is_available_next_match boolean,
  status membership_status not null default 'active',
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (team_id, user_id)
);
create index team_members_user_idx on public.team_members (user_id) where status = 'active';

create table public.team_invitations (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  invited_user_id uuid references public.users(id) on delete cascade,
  invited_email citext,
  invited_by uuid not null references public.users(id) on delete cascade,
  role team_member_role not null default 'player',
  playing_role playing_role,
  message text,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  status invitation_status not null default 'pending',
  expires_at timestamptz not null default now() + interval '14 days',
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  check (invited_user_id is not null or invited_email is not null)
);
create index team_invitations_user_idx on public.team_invitations (invited_user_id) where status = 'pending';
create index team_invitations_email_idx on public.team_invitations (invited_email) where status = 'pending';

create table public.team_join_requests (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  playing_role playing_role,
  message text,
  status invitation_status not null default 'pending',
  decided_by uuid references public.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (team_id, user_id, status) deferrable initially deferred
);

create table public.team_announcements (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  author_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  body text not null,
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index team_announcements_team_idx on public.team_announcements (team_id, pinned desc, created_at desc);
create trigger team_announcements_set_updated_at before update on public.team_announcements for each row execute function public.set_updated_at();

-- Membership helper for RLS.
create or replace function public.is_team_member(target_team uuid, target_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_members where team_id = target_team and user_id = target_user and status = 'active'
  )
$$;

create or replace function public.is_team_manager(target_team uuid, target_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.team_members
     where team_id = target_team and user_id = target_user and status = 'active'
       and role in ('owner','captain','vice_captain','manager')
  ) or exists (select 1 from public.teams where id = target_team and owner_id = target_user)
$$;
