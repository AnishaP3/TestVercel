-- 0006 — SMART PLAY discovery, challenges, analyst marketplace, sponsorship marketplace,
--        community, marketplace listings, clubs/academies/officials, payments (test mode)

-- ---------------------------------------------------------------------------
-- Discovery posts (find a game / opponent / substitute / practice partner)
-- ---------------------------------------------------------------------------
create table public.discovery_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.users(id) on delete cascade,
  type discovery_post_type not null,
  title text not null,
  description text,
  country text not null,
  state text,
  city text not null,
  latitude double precision,
  longitude double precision,
  date date not null,
  start_time time,
  format match_format,
  skill_level skill_level,
  team_id uuid references public.teams(id) on delete set null,
  match_id uuid references public.matches(id) on delete set null,
  venue_id uuid references public.venues(id) on delete set null,
  positions_needed playing_role[] not null default '{}',
  players_needed smallint check (players_needed between 0 and 30),
  discipline practice_discipline,
  status text not null default 'open' check (status in ('open','filled','closed','expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index discovery_posts_open_idx on public.discovery_posts (type, country, city, date) where status = 'open';
create index discovery_posts_geo_idx on public.discovery_posts (latitude, longitude) where status = 'open';
create trigger discovery_posts_set_updated_at before update on public.discovery_posts for each row execute function public.set_updated_at();

create table public.discovery_responses (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.discovery_posts(id) on delete cascade,
  responder_id uuid not null references public.users(id) on delete cascade,
  team_id uuid references public.teams(id) on delete set null,
  message text,
  status invitation_status not null default 'pending',
  created_at timestamptz not null default now(),
  unique (post_id, responder_id)
);

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  challenger_team_id uuid not null references public.teams(id) on delete cascade,
  challenged_team_id uuid not null references public.teams(id) on delete cascade,
  created_by uuid not null references public.users(id) on delete cascade,
  format match_format not null default 't20',
  proposed_at timestamptz not null,
  counter_proposed_at timestamptz,
  venue_id uuid references public.venues(id) on delete set null,
  message text,
  rematch_of_match_id uuid references public.matches(id) on delete set null,
  status challenge_status not null default 'proposed',
  match_id uuid references public.matches(id) on delete set null,
  decided_by uuid references public.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (challenger_team_id <> challenged_team_id)
);
create index challenges_team_idx on public.challenges (challenged_team_id, status);
create trigger challenges_set_updated_at before update on public.challenges for each row execute function public.set_updated_at();

create table public.team_rivalries (
  team_a_id uuid not null references public.teams(id) on delete cascade,
  team_b_id uuid not null references public.teams(id) on delete cascade,
  matches integer not null default 0,
  team_a_wins integer not null default 0,
  team_b_wins integer not null default 0,
  ties integer not null default 0,
  no_results integer not null default 0,
  last_match_id uuid references public.matches(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (team_a_id, team_b_id),
  check (team_a_id < team_b_id)
);

-- ---------------------------------------------------------------------------
-- Analyst marketplace (human analysts; AI drafts are labelled and never presented as coaching)
-- ---------------------------------------------------------------------------
create table public.analyst_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  headline text not null,
  bio text,
  specializations analysis_category[] not null default '{}',
  experience_years smallint not null default 0 check (experience_years between 0 and 80),
  qualifications text[] not null default '{}',
  languages text[] not null default '{en}',
  base_price_minor integer not null default 0 check (base_price_minor >= 0),
  currency char(3) not null default 'USD',
  turnaround_hours smallint not null default 72,
  accepting_requests boolean not null default true,
  sample_report_url text,
  rating_avg numeric(3,2),
  rating_count integer not null default 0,
  completed_requests integer not null default 0,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger analyst_profiles_set_updated_at before update on public.analyst_profiles for each row execute function public.set_updated_at();

create table public.analysis_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.users(id) on delete cascade,
  analyst_user_id uuid not null references public.users(id) on delete cascade,
  category analysis_category not null,
  title text not null,
  description text not null,
  match_id uuid references public.matches(id) on delete set null,
  focus_areas text[] not null default '{}',
  video_paths text[] not null default '{}',
  status analysis_request_status not null default 'submitted',
  price_minor integer check (price_minor >= 0),
  currency char(3) not null default 'USD',
  payment_id uuid,                                  -- FK added below
  requester_rating smallint check (requester_rating between 1 and 5),
  requester_feedback text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index analysis_requests_requester_idx on public.analysis_requests (requester_id, created_at desc);
create index analysis_requests_analyst_idx on public.analysis_requests (analyst_user_id, status, created_at desc);
create trigger analysis_requests_set_updated_at before update on public.analysis_requests for each row execute function public.set_updated_at();

create table public.analysis_status_history (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.analysis_requests(id) on delete cascade,
  status analysis_request_status not null,
  changed_by uuid references public.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);

create table public.analysis_comments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.analysis_requests(id) on delete cascade,
  author_id uuid not null references public.users(id) on delete cascade,
  video_index smallint not null default 0,
  timestamp_seconds numeric(10,2) not null check (timestamp_seconds >= 0),
  comment text not null,
  category text not null default 'observation' check (category in ('technique','tactics','strength','improvement','observation')),
  created_at timestamptz not null default now()
);
create index analysis_comments_request_idx on public.analysis_comments (request_id, video_index, timestamp_seconds);

create table public.analysis_reports (
  request_id uuid primary key references public.analysis_requests(id) on delete cascade,
  author_id uuid not null references public.users(id) on delete cascade,
  summary text not null,
  strengths text[] not null default '{}',
  improvements text[] not null default '{}',
  drills text[] not null default '{}',
  report_file_path text,
  share_with_sponsors boolean not null default false,
  ai_assisted_draft boolean not null default false,   -- disclosed when an AI draft was used by the analyst
  delivered_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger analysis_reports_set_updated_at before update on public.analysis_reports for each row execute function public.set_updated_at();

create table public.analysis_messages (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.analysis_requests(id) on delete cascade,
  sender_id uuid not null references public.users(id) on delete cascade,
  body text not null,
  attachment_paths text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index analysis_messages_request_idx on public.analysis_messages (request_id, created_at);

-- ---------------------------------------------------------------------------
-- Sponsorship marketplace
-- ---------------------------------------------------------------------------
create table public.sponsor_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  business_name text not null,
  logo_url text,
  industry text,
  website text,
  country text,
  city text,
  description text,
  annual_budget_minor bigint check (annual_budget_minor >= 0),
  currency char(3) not null default 'USD',
  preferred_categories sponsorship_category[] not null default '{}',
  preferred_formats match_format[] not null default '{}',
  contact_email citext,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger sponsor_profiles_set_updated_at before update on public.sponsor_profiles for each row execute function public.set_updated_at();

create table public.sponsorship_opportunities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  category sponsorship_category not null,
  entity_id uuid,                                   -- player user id, team id, tournament id, ...
  title text not null,
  description text not null,
  country text not null,
  city text,
  format match_format,
  competition_level competition_level,
  expected_audience integer check (expected_audience >= 0),
  duration_months smallint check (duration_months between 1 and 60),
  min_budget_minor integer check (min_budget_minor >= 0),
  max_budget_minor integer check (max_budget_minor >= 0),
  currency char(3) not null default 'USD',
  packages jsonb not null default '[]'::jsonb,
  media_urls text[] not null default '{}',
  is_open boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sponsorship_opportunities_open_idx on public.sponsorship_opportunities (category, country, is_open);
create trigger sponsorship_opportunities_set_updated_at before update on public.sponsorship_opportunities for each row execute function public.set_updated_at();

create table public.sponsorship_saved (
  sponsor_user_id uuid not null references public.users(id) on delete cascade,
  opportunity_id uuid not null references public.sponsorship_opportunities(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (sponsor_user_id, opportunity_id)
);

create table public.sponsorship_proposals (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.sponsorship_opportunities(id) on delete cascade,
  sponsor_user_id uuid not null references public.users(id) on delete cascade,
  package_index smallint,
  amount_minor integer not null check (amount_minor >= 0),
  currency char(3) not null default 'USD',
  duration_months smallint,
  message text,
  status proposal_status not null default 'submitted',
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sponsorship_proposals_opp_idx on public.sponsorship_proposals (opportunity_id, status);
create trigger sponsorship_proposals_set_updated_at before update on public.sponsorship_proposals for each row execute function public.set_updated_at();

create table public.sponsorship_messages (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.sponsorship_proposals(id) on delete cascade,
  sender_id uuid not null references public.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);

create table public.sponsorship_agreements (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null unique references public.sponsorship_proposals(id) on delete cascade,
  starts_on date not null,
  ends_on date not null,
  amount_minor integer not null,
  currency char(3) not null default 'USD',
  deliverables text[] not null default '{}',
  impressions integer not null default 0,
  status text not null default 'active' check (status in ('active','completed','terminated')),
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Community
-- ---------------------------------------------------------------------------
create table public.follows (
  follower_id uuid not null references public.users(id) on delete cascade,
  target_type follow_target_type not null,
  target_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (follower_id, target_type, target_id)
);
create index follows_target_idx on public.follows (target_type, target_id);

create table public.community_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  slug text not null unique,
  description text,
  city text,
  country text,
  is_private boolean not null default false,
  member_count integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.community_group_members (
  group_id uuid not null references public.community_groups(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','moderator','member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.users(id) on delete cascade,
  group_id uuid references public.community_groups(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  match_id uuid references public.matches(id) on delete set null,
  body text not null,
  media_urls text[] not null default '{}',
  like_count integer not null default 0,
  comment_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index posts_feed_idx on public.posts (created_at desc);
create index posts_author_idx on public.posts (author_id, created_at desc);
create trigger posts_set_updated_at before update on public.posts for each row execute function public.set_updated_at();

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_id uuid not null references public.users(id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now()
);
create index post_comments_post_idx on public.post_comments (post_id, created_at);

create table public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create or replace function public.refresh_post_counts() returns trigger language plpgsql as $$
declare pid uuid := coalesce(new.post_id, old.post_id);
begin
  update public.posts p set
    like_count = (select count(*) from public.post_likes where post_id = pid),
    comment_count = (select count(*) from public.post_comments where post_id = pid)
  where p.id = pid;
  return null;
end $$;
create trigger post_likes_counts after insert or delete on public.post_likes for each row execute function public.refresh_post_counts();
create trigger post_comments_counts after insert or delete on public.post_comments for each row execute function public.refresh_post_counts();

-- ---------------------------------------------------------------------------
-- Marketplace listings (equipment, nets, machines, services)
-- ---------------------------------------------------------------------------
create table public.marketplace_listings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  category marketplace_category not null,
  title text not null,
  description text,
  price_minor integer not null default 0 check (price_minor >= 0),
  currency char(3) not null default 'USD',
  price_unit text not null default 'flat' check (price_unit in ('flat','per_hour','per_day','per_session','per_match')),
  country text not null,
  city text not null,
  photo_urls text[] not null default '{}',
  condition text check (condition in ('new','like_new','good','fair')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index marketplace_listings_idx on public.marketplace_listings (category, country, city) where is_active;
create trigger marketplace_listings_set_updated_at before update on public.marketplace_listings for each row execute function public.set_updated_at();

create table public.marketplace_requests (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.marketplace_listings(id) on delete cascade,
  requester_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('rent','borrow','buy','book','enquire')),
  message text,
  starts_at timestamptz,
  ends_at timestamptz,
  quantity smallint not null default 1,
  status booking_status not null default 'requested',
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Clubs, academies, officials (umpires / scorers)
-- ---------------------------------------------------------------------------
create table public.clubs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete restrict,
  name text not null,
  slug text not null unique,
  description text,
  logo_url text,
  country text not null,
  state text,
  city text,
  website text,
  founded_year smallint,
  membership_fee_minor integer check (membership_fee_minor >= 0),
  currency char(3) not null default 'USD',
  is_verified boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.club_teams (
  club_id uuid not null references public.clubs(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  primary key (club_id, team_id)
);
create table public.club_members (
  club_id uuid not null references public.clubs(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner','committee','coach','member')),
  membership_valid_until date,
  joined_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

create table public.academies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete restrict,
  name text not null,
  slug text not null unique,
  description text,
  logo_url text,
  country text not null,
  state text,
  city text,
  disciplines practice_discipline[] not null default '{}',
  age_categories age_category[] not null default '{}',
  monthly_fee_minor integer check (monthly_fee_minor >= 0),
  currency char(3) not null default 'USD',
  is_verified boolean not null default false,
  created_at timestamptz not null default now()
);
create table public.academy_programs (
  id uuid primary key default gen_random_uuid(),
  academy_id uuid not null references public.academies(id) on delete cascade,
  name text not null,
  description text,
  discipline practice_discipline,
  schedule text,
  capacity smallint,
  fee_minor integer check (fee_minor >= 0),
  starts_on date,
  ends_on date,
  is_active boolean not null default true
);
create table public.academy_enrolments (
  program_id uuid not null references public.academy_programs(id) on delete cascade,
  student_id uuid not null references public.users(id) on delete cascade,
  status text not null default 'requested' check (status in ('requested','enrolled','completed','withdrawn','rejected')),
  progress_notes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  primary key (program_id, student_id)
);

create table public.official_profiles (
  user_id uuid primary key references public.users(id) on delete cascade,
  roles match_participant_role[] not null default '{umpire}',
  certification_level text,
  certification_body text,
  experience_years smallint not null default 0,
  rate_per_match_minor integer check (rate_per_match_minor >= 0),
  currency char(3) not null default 'USD',
  travel_radius_km smallint,
  availability availability not null default 'weekends',
  matches_officiated integer not null default 0,
  rating_avg numeric(3,2),
  rating_count integer not null default 0,
  is_verified boolean not null default false,
  accepting_assignments boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger official_profiles_set_updated_at before update on public.official_profiles for each row execute function public.set_updated_at();

create table public.official_ratings (
  match_id uuid not null references public.matches(id) on delete cascade,
  official_id uuid not null references public.users(id) on delete cascade,
  rater_id uuid not null references public.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  comment text,
  created_at timestamptz not null default now(),
  primary key (match_id, official_id, rater_id)
);

-- ---------------------------------------------------------------------------
-- Recruitment
-- ---------------------------------------------------------------------------
create table public.recruitment_posts (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  author_id uuid not null references public.users(id) on delete cascade,
  title text not null,
  description text,
  roles_needed playing_role[] not null default '{}',
  skill_level skill_level,
  age_category age_category,
  country text,
  city text,
  trial_date date,
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);
create index recruitment_posts_open_idx on public.recruitment_posts (country, city) where status = 'open';

create table public.recruitment_applications (
  post_id uuid not null references public.recruitment_posts(id) on delete cascade,
  applicant_id uuid not null references public.users(id) on delete cascade,
  message text,
  status invitation_status not null default 'pending',
  created_at timestamptz not null default now(),
  primary key (post_id, applicant_id)
);

-- ---------------------------------------------------------------------------
-- Payments — TEST MODE. No cash wagering. Records are created in 'requested' state and only
-- move forward when a configured provider (PAYMENTS_PROVIDER) confirms them.
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  payer_id uuid not null references public.users(id) on delete restrict,
  payee_id uuid references public.users(id) on delete set null,
  category payment_category not null,
  reference_type text,
  reference_id uuid,
  amount_minor integer not null check (amount_minor > 0),
  currency char(3) not null default 'USD',
  description text,
  provider text not null default 'test',
  provider_reference text,
  mode text not null default 'test' check (mode in ('test','live')),
  status payment_status not null default 'requested',
  failure_reason text,
  refund_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_payer_idx on public.payments (payer_id, created_at desc);
create index payments_reference_idx on public.payments (reference_type, reference_id);
create trigger payments_set_updated_at before update on public.payments for each row execute function public.set_updated_at();

alter table public.tournament_teams add constraint tournament_teams_payment_fk foreign key (payment_id) references public.payments(id) on delete set null;
alter table public.analysis_requests add constraint analysis_requests_payment_fk foreign key (payment_id) references public.payments(id) on delete set null;

create table public.payment_events (
  id bigint generated always as identity primary key,
  payment_id uuid not null references public.payments(id) on delete cascade,
  from_status payment_status,
  to_status payment_status not null,
  actor_id uuid references public.users(id) on delete set null,
  provider_payload jsonb,
  created_at timestamptz not null default now()
);
create trigger payment_events_append_only before update or delete on public.payment_events
  for each row execute function public.reject_mutation();

-- ---------------------------------------------------------------------------
-- Saved searches, feature flags, platform settings
-- ---------------------------------------------------------------------------
create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  scope text not null check (scope in ('players','teams','matches','tournaments','venues','discovery','opportunities','listings')),
  name text not null,
  query jsonb not null,
  notify boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.platform_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_by uuid references public.users(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.platform_settings (key, value, description) values
  ('payments.mode', '"test"', 'Payments stay in test mode until a provider is configured and verified.'),
  ('dls.provider', '"none"', 'No DLS resource table configured; the interruption workflow and manual official target entry are active.'),
  ('ai.generative_enabled', 'false', 'Generative AI copy (format names, match summaries) is disabled until OPENAI_API_KEY is configured.')
on conflict (key) do nothing;
