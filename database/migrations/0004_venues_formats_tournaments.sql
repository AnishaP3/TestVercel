-- 0004 — venues & bookings, custom formats, tournaments (matches follow in 0005)

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.users(id) on delete restrict,
  name text not null,
  slug text not null unique,
  description text,
  country text not null,
  country_code char(2),
  state text,
  city text not null,
  address text,
  postal_code text,
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  ground_type ground_type not null default 'turf',
  pitch_type pitch_type not null default 'natural_turf',
  photo_urls text[] not null default '{}',
  hourly_price_minor integer not null default 0 check (hourly_price_minor >= 0),
  currency char(3) not null default 'USD',
  has_lighting boolean not null default false,
  has_parking boolean not null default false,
  has_changing_rooms boolean not null default false,
  has_equipment boolean not null default false,
  equipment_details text,
  capacity integer check (capacity >= 0),
  rating_avg numeric(3,2),
  rating_count integer not null default 0,
  is_verified boolean not null default false,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index venues_location_idx on public.venues (country_code, city) where is_active;
create index venues_geo_idx on public.venues (latitude, longitude) where is_active;
create trigger venues_set_updated_at before update on public.venues for each row execute function public.set_updated_at();

alter table public.teams add constraint teams_home_venue_fk foreign key (home_venue_id) references public.venues(id) on delete set null;

create table public.venue_availability (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),   -- 0 = Sunday
  start_time time not null,
  end_time time not null,
  price_override_minor integer check (price_override_minor >= 0),
  check (end_time > start_time)
);
create index venue_availability_venue_idx on public.venue_availability (venue_id, day_of_week);

create table public.venue_blackouts (
  venue_id uuid not null references public.venues(id) on delete cascade,
  blackout_date date not null,
  reason text,
  primary key (venue_id, blackout_date)
);

create table public.venue_bookings (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  requester_id uuid not null references public.users(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  match_id uuid,                                  -- FK added in 0005
  tournament_id uuid,                             -- FK added below
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  purpose text,
  participants integer check (participants >= 0),
  status booking_status not null default 'requested',
  quoted_price_minor integer check (quoted_price_minor >= 0),
  currency char(3) not null default 'USD',
  provider_note text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index venue_bookings_venue_time_idx on public.venue_bookings (venue_id, starts_at, ends_at);
create index venue_bookings_requester_idx on public.venue_bookings (requester_id, created_at desc);
create trigger venue_bookings_set_updated_at before update on public.venue_bookings for each row execute function public.set_updated_at();

-- Prevent two APPROVED bookings from overlapping on the same venue.
create extension if not exists btree_gist;
alter table public.venue_bookings add constraint venue_bookings_no_overlap
  exclude using gist (venue_id with =, tstzrange(starts_at, ends_at, '[)') with &&)
  where (status = 'approved');

create table public.venue_reviews (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete cascade,
  booking_id uuid references public.venue_bookings(id) on delete set null,
  reviewer_id uuid not null references public.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  unique (venue_id, reviewer_id, booking_id)
);

create or replace function public.refresh_venue_rating() returns trigger language plpgsql as $$
declare vid uuid := coalesce(new.venue_id, old.venue_id);
begin
  update public.venues v
     set rating_avg = sub.avg_rating, rating_count = sub.cnt
    from (select avg(rating)::numeric(3,2) as avg_rating, count(*) as cnt from public.venue_reviews where venue_id = vid) sub
   where v.id = vid;
  return null;
end $$;
create trigger venue_reviews_refresh_rating after insert or update or delete on public.venue_reviews
  for each row execute function public.refresh_venue_rating();

-- ---------------------------------------------------------------------------
-- SMART FORMATS — saved custom formats (generated or hand-built from the approved rule library)
-- ---------------------------------------------------------------------------
create table public.custom_formats (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  tagline text,
  description text,
  players_per_side smallint not null check (players_per_side between 2 and 15),
  overs_per_innings smallint not null check (overs_per_innings between 1 and 200),
  balls_per_over smallint not null default 6 check (balls_per_over between 4 and 10),
  max_overs_per_bowler smallint,
  rule_ids text[] not null default '{}',
  modifiers jsonb not null default '{}'::jsonb,
  generator_input jsonb,
  generator_seed integer,
  ai_generated_copy boolean not null default false,
  is_public boolean not null default true,
  times_played integer not null default 0,
  rating_avg numeric(3,2),
  rating_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index custom_formats_public_idx on public.custom_formats (is_public, created_at desc);
create trigger custom_formats_set_updated_at before update on public.custom_formats for each row execute function public.set_updated_at();

create table public.format_ratings (
  format_id uuid not null references public.custom_formats(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  primary key (format_id, user_id)
);
create or replace function public.refresh_format_rating() returns trigger language plpgsql as $$
declare fid uuid := coalesce(new.format_id, old.format_id);
begin
  update public.custom_formats f
     set rating_avg = sub.avg_rating, rating_count = sub.cnt
    from (select avg(rating)::numeric(3,2) as avg_rating, count(*) as cnt from public.format_ratings where format_id = fid) sub
   where f.id = fid;
  return null;
end $$;
create trigger format_ratings_refresh after insert or update or delete on public.format_ratings
  for each row execute function public.refresh_format_rating();

-- ---------------------------------------------------------------------------
-- Configurable performance / fielding rule sets (PDF: "points assigned by the system or match organizers")
-- ---------------------------------------------------------------------------
create table public.performance_rule_sets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid references public.users(id) on delete set null,   -- null = platform default
  name text not null,
  description text,
  fielding_rules jsonb not null,            -- FieldingPointsRules
  performance_rules jsonb not null,         -- PerformanceRules
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index performance_rule_sets_one_default on public.performance_rule_sets (is_default) where is_default;

-- ---------------------------------------------------------------------------
-- Tournaments
-- ---------------------------------------------------------------------------
create table public.tournaments (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.users(id) on delete restrict,
  name text not null,
  slug text not null unique,
  description text,
  logo_url text,
  banner_url text,
  country text not null,
  country_code char(2),
  state text,
  city text,
  format match_format not null default 't20',
  overs_per_innings smallint,
  custom_format_id uuid references public.custom_formats(id) on delete set null,
  type tournament_type not null default 'round_robin',
  status tournament_status not null default 'draft',
  start_date date not null,
  end_date date not null,
  max_teams smallint not null default 8 check (max_teams between 2 and 128),
  group_count smallint check (group_count between 1 and 32),
  advancing_per_group smallint check (advancing_per_group between 1 and 16),
  registration_fee_minor integer not null default 0 check (registration_fee_minor >= 0),
  currency char(3) not null default 'USD',
  rules text,
  prize_info text,
  competition_level competition_level not null default 'club',
  standings_rules jsonb not null default '{}'::jsonb,
  performance_rule_set_id uuid references public.performance_rule_sets(id) on delete set null,
  is_public boolean not null default true,
  registration_open boolean not null default false,
  is_verified boolean not null default false,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);
create index tournaments_status_idx on public.tournaments (status, start_date);
create index tournaments_location_idx on public.tournaments (country_code, city);
create trigger tournaments_set_updated_at before update on public.tournaments for each row execute function public.set_updated_at();

alter table public.venue_bookings add constraint venue_bookings_tournament_fk foreign key (tournament_id) references public.tournaments(id) on delete set null;

create table public.tournament_venues (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  venue_id uuid not null references public.venues(id) on delete cascade,
  primary key (tournament_id, venue_id)
);

create table public.tournament_teams (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  status tournament_team_status not null default 'pending',
  seed smallint,
  group_key text,
  squad_player_ids uuid[] not null default '{}',
  note text,
  registered_by uuid references public.users(id) on delete set null,
  payment_id uuid,                              -- FK added in 0006
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (tournament_id, team_id)
);

create table public.tournament_officials (
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role match_participant_role not null check (role in ('scorer','umpire','referee','volunteer')),
  primary key (tournament_id, user_id, role)
);

create table public.tournament_awards (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  award_type text not null,                 -- best_batter, best_bowler, best_fielder, best_all_rounder, smart_impact_player, custom
  title text not null,
  player_id uuid references public.users(id) on delete set null,
  team_id uuid references public.teams(id) on delete set null,
  note text,
  computed boolean not null default false,  -- true when derived from verified statistics
  created_at timestamptz not null default now()
);
create index tournament_awards_tournament_idx on public.tournament_awards (tournament_id);

create or replace function public.is_tournament_organizer(target_tournament uuid, target_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.tournaments where id = target_tournament and organizer_id = target_user)
      or exists (select 1 from public.tournament_officials where tournament_id = target_tournament and user_id = target_user)
$$;
