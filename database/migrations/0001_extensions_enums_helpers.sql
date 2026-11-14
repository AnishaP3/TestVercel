-- 0001 — extensions, roles, enums and helper functions
-- Works on Supabase (auth schema present) and on plain PostgreSQL 14+ (used by the embedded test database).

create extension if not exists pgcrypto;
create extension if not exists citext;
create extension if not exists pg_trgm;

-- Supabase roles. Created only when missing so the same migrations run on plain PostgreSQL.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

grant usage on schema public to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Enums (values mirror packages/types/src/enums.ts exactly)
-- ---------------------------------------------------------------------------
create type user_role as enum (
  'player','team_captain','tournament_organizer','venue_provider','analyst','sponsor',
  'coach_academy','umpire_scorer','club_association','administrator'
);
create type user_status as enum ('active','deactivated','suspended','deleted');
create type match_format as enum ('t10','t20','odi','test','the_hundred','custom');
create type batting_style as enum ('right_hand','left_hand');
create type bowling_style as enum (
  'right_arm_fast','right_arm_fast_medium','right_arm_medium','right_arm_off_spin','right_arm_leg_spin',
  'left_arm_fast','left_arm_fast_medium','left_arm_medium','left_arm_orthodox','left_arm_wrist_spin','none'
);
create type playing_role as enum ('batter','bowler','all_rounder','wicketkeeper','wicketkeeper_batter');
create type age_category as enum ('under_13','under_15','under_17','under_19','open','over_35','over_45','over_55');
create type skill_level as enum ('beginner','social','club','competitive','elite');
create type availability as enum ('weekdays','weekends','evenings','flexible','unavailable');
create type verification_level as enum ('self_reported','scorer_verified','organizer_verified','officially_certified');
create type team_member_role as enum ('owner','captain','vice_captain','player','manager');
create type membership_status as enum ('active','inactive','left','removed');
create type invitation_status as enum ('pending','accepted','declined','expired','revoked');
create type match_status as enum (
  'draft','scheduled','toss','live','innings_break','interrupted','completed','abandoned','no_result','cancelled'
);
create type match_result_type as enum ('win','tie','draw','no_result','abandoned','super_over');
create type match_participant_role as enum ('player','scorer','umpire','referee','volunteer');
create type toss_decision as enum ('bat','bowl');
create type dismissal_type as enum (
  'bowled','caught','lbw','run_out','stumped','hit_wicket','caught_and_bowled',
  'obstructing_the_field','hit_the_ball_twice','timed_out','retired_out'
);
create type tournament_type as enum ('round_robin','knockout','group_stage','league_playoffs','double_elimination','custom');
create type tournament_status as enum ('draft','registration_open','registration_closed','in_progress','completed','cancelled');
create type tournament_team_status as enum ('pending','approved','rejected','withdrawn');
create type fixture_stage as enum (
  'league','group','round_of_32','round_of_16','quarter_final','semi_final','qualifier_1','eliminator',
  'qualifier_2','third_place','final','winners_bracket','losers_bracket','grand_final'
);
create type ground_type as enum ('turf','artificial','matting','concrete','indoor','hard_tennis_ball','other');
create type pitch_type as enum ('natural_turf','artificial','matting','concrete','indoor','other');
create type booking_status as enum ('requested','approved','rejected','cancelled','completed');
create type analysis_category as enum (
  'batting','bowling','fielding','wicketkeeping','match_performance','team_strategy','opposition_analysis'
);
create type analysis_request_status as enum (
  'submitted','accepted','in_review','report_delivered','completed','declined','cancelled'
);
create type sponsorship_category as enum ('athlete','team','tournament','academy','club','event');
create type proposal_status as enum ('submitted','under_review','negotiating','accepted','declined','withdrawn');
create type discovery_post_type as enum ('find_game','find_opponent','find_substitute','find_practice_partner');
create type practice_discipline as enum ('batting','bowling','wicketkeeping','fielding');
create type challenge_status as enum ('proposed','accepted','declined','scheduled','completed','cancelled');
create type follow_target_type as enum ('player','team','tournament');
create type notification_type as enum (
  'team_invitation','team_join_request','match_invitation','match_scheduled','match_started','match_result',
  'tournament_update','booking_update','analysis_update','sponsorship_update','challenge','achievement','system'
);
create type payment_category as enum (
  'tournament_registration','venue_booking','analyst_service','academy_fee','club_membership',
  'equipment_rental','sponsorship','premium_subscription'
);
create type payment_status as enum ('requested','pending','succeeded','failed','refund_requested','refunded','cancelled');
create type marketplace_category as enum (
  'equipment_rental','equipment_lending','used_equipment','training_equipment','cricket_nets','bowling_machines',
  'coaching_services','scoring_services','umpiring_services','photography','videography'
);
create type competition_level as enum ('social','club','district','regional','national','international');
create type verification_request_status as enum ('pending','approved','rejected');
create type ball_type as enum ('leather_red','leather_white','leather_pink','tennis','tape','other');

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------

-- Current authenticated user id. Mirrors Supabase's auth.uid() but also works on plain PostgreSQL
-- (the API sets request.jwt.claims when it runs queries with RLS enabled for testing).
create or replace function public.current_user_id() returns uuid
language plpgsql stable as $$
declare v text;
begin
  v := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub',
    nullif(current_setting('request.jwt.claim.sub', true), '')
  );
  return nullif(v, '')::uuid;
exception when others then
  return null;
end $$;

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Haversine distance in kilometres (used by discovery / venue / matchmaking radius search).
create or replace function public.distance_km(lat1 double precision, lon1 double precision, lat2 double precision, lon2 double precision)
returns double precision language sql immutable as $$
  select case
    when lat1 is null or lon1 is null or lat2 is null or lon2 is null then null
    else 2 * 6371 * asin(sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2) +
      cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lon2 - lon1) / 2), 2)
    ))
  end
$$;

-- Slug helper for teams / tournaments / venues.
create or replace function public.slugify(input text) returns text
language sql immutable as $$
  select trim(both '-' from regexp_replace(lower(coalesce(input, '')), '[^a-z0-9]+', '-', 'g'))
$$;
