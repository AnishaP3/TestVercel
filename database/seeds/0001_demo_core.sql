-- DEMONSTRATION DATA — every row is flagged is_demo = true (or belongs to a demo user) and emails end in
-- @smartcricket.demo. The UI shows a "Demonstration data" badge for these records. Nothing here represents
-- real people, venues or results. Safe to re-run (idempotent upserts).

-- ---------------------------------------------------------------------------
-- Role-holder accounts
-- ---------------------------------------------------------------------------
insert into public.users (id, email, full_name, phone, country, country_code, state, state_code, city, language, date_of_birth, email_verified, onboarding_completed, is_demo)
values
  ('00000000-0000-4000-8000-000000000101', 'demo.admin@smartcricket.demo',     'Demo Administrator', '+1 780 555 0101', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1985-04-12', true, true, true),
  ('00000000-0000-4000-8000-000000000102', 'demo.arjun@smartcricket.demo',     'Arjun Mehta',        '+1 780 555 0102', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1992-08-03', true, true, true),
  ('00000000-0000-4000-8000-000000000103', 'demo.liam@smartcricket.demo',      'Liam O''Connor',     '+1 780 555 0103', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1990-01-22', true, true, true),
  ('00000000-0000-4000-8000-000000000104', 'demo.priya@smartcricket.demo',     'Priya Nair',         '+1 780 555 0104', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1988-11-15', true, true, true),
  ('00000000-0000-4000-8000-000000000105', 'demo.hassan@smartcricket.demo',    'Hassan Ali',         '+1 780 555 0105', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1979-06-30', true, true, true),
  ('00000000-0000-4000-8000-000000000106', 'demo.sarah@smartcricket.demo',     'Sarah Chen',         '+1 780 555 0106', 'Canada', 'CA', 'Alberta', 'AB', 'Calgary',  'en', '1986-02-09', true, true, true),
  ('00000000-0000-4000-8000-000000000107', 'demo.sponsor@smartcricket.demo',   'Maya Fernandes',     '+1 780 555 0107', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1983-09-18', true, true, true),
  ('00000000-0000-4000-8000-000000000108', 'demo.tom@smartcricket.demo',       'Tom Baker',          '+1 780 555 0108', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1975-12-01', true, true, true),
  ('00000000-0000-4000-8000-000000000109', 'demo.daniel@smartcricket.demo',    'Daniel Kim',         '+1 780 555 0109', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1994-05-27', true, true, true),
  ('00000000-0000-4000-8000-000000000110', 'demo.ravi@smartcricket.demo',      'Ravi Pillai',        '+1 780 555 0110', 'Canada', 'CA', 'Alberta', 'AB', 'St. Albert', 'en', '1991-03-14', true, true, true),
  ('00000000-0000-4000-8000-000000000111', 'demo.grace@smartcricket.demo',     'Grace Okafor',       '+1 780 555 0111', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1982-07-21', true, true, true),
  ('00000000-0000-4000-8000-000000000112', 'demo.ahmed@smartcricket.demo',     'Ahmed Khan',         '+1 780 555 0112', 'Canada', 'CA', 'Alberta', 'AB', 'Edmonton', 'en', '1970-10-05', true, true, true)
on conflict (id) do update set full_name = excluded.full_name, email = excluded.email;

insert into public.user_roles (user_id, role) values
  ('00000000-0000-4000-8000-000000000101', 'administrator'),
  ('00000000-0000-4000-8000-000000000102', 'player'), ('00000000-0000-4000-8000-000000000102', 'team_captain'),
  ('00000000-0000-4000-8000-000000000103', 'player'), ('00000000-0000-4000-8000-000000000103', 'team_captain'),
  ('00000000-0000-4000-8000-000000000104', 'tournament_organizer'),
  ('00000000-0000-4000-8000-000000000105', 'venue_provider'),
  ('00000000-0000-4000-8000-000000000106', 'analyst'),
  ('00000000-0000-4000-8000-000000000107', 'sponsor'),
  ('00000000-0000-4000-8000-000000000108', 'umpire_scorer'),
  ('00000000-0000-4000-8000-000000000109', 'player'), ('00000000-0000-4000-8000-000000000109', 'team_captain'),
  ('00000000-0000-4000-8000-000000000110', 'player'), ('00000000-0000-4000-8000-000000000110', 'team_captain'),
  ('00000000-0000-4000-8000-000000000111', 'coach_academy'),
  ('00000000-0000-4000-8000-000000000112', 'club_association')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 40 demo players (10 per team) — ids 0120..0159
-- ---------------------------------------------------------------------------
with names as (
  select ord, name from unnest(array[
    'Vikram Singh','Noah Williams','Kabir Shah','Ethan Brown','Rohan Desai','Jacob Taylor','Aarav Patel','Lucas Martin','Ishaan Rao','Mason Clarke',
    'Sami Rahman','Oliver Hughes','Zain Malik','Henry Walsh','Imran Qureshi','Jack Murphy','Farhan Sheikh','Leo Bennett','Bilal Hussain','Finn Gallagher',
    'Tae-yang Park','Marcus Reid','Jun Lee','Caleb Foster','Min-jun Choi','Samuel Wright','Devon Campbell','Isaac Grant','Hiro Tanaka','Elijah Ross',
    'Suresh Kumar','Dylan Cooper','Anil Nair','Ryan Mitchell','Karthik Iyer','Aiden Scott','Mohan Reddy','Connor Hayes','Ganesh Menon','Blake Turner'
  ]) with ordinality as t(name, ord)
)
insert into public.users (id, email, full_name, phone, country, country_code, state, state_code, city, language, date_of_birth, email_verified, onboarding_completed, is_demo)
select ('00000000-0000-4000-8000-0000000001' || lpad(to_hex(19 + ord), 2, '0'))::uuid,
       'demo.player' || ord || '@smartcricket.demo',
       name,
       '+1 780 555 ' || lpad((200 + ord)::text, 4, '0'),
       'Canada', 'CA', 'Alberta', 'AB',
       case when ord % 7 = 0 then 'Sherwood Park' when ord % 5 = 0 then 'St. Albert' else 'Edmonton' end,
       'en',
       (date '1985-01-01' + ((ord * 97) % 5000)::int)::date,
       true, true, true
from names
on conflict (id) do nothing;

insert into public.user_roles (user_id, role)
select id, 'player' from public.users where email like 'demo.player%@smartcricket.demo'
on conflict do nothing;

-- Player profiles for captains and players
insert into public.player_profiles (user_id, display_name, bio, age_category, preferred_formats, availability, skill_level, batting_style, bowling_style, primary_role, secondary_role, can_keep_wicket, club_affiliations, is_searchable, is_open_to_recruitment)
select u.id,
       u.full_name,
       'Demonstration player profile.',
       case when extract(year from age(u.date_of_birth)) >= 35 then 'over_35'::age_category else 'open'::age_category end,
       case when n % 3 = 0 then '{t20,t10}'::match_format[] when n % 3 = 1 then '{t20,odi}'::match_format[] else '{t20}'::match_format[] end,
       (array['weekends','evenings','flexible','weekdays']::availability[])[1 + n % 4],
       (array['club','competitive','social','club','elite']::skill_level[])[1 + n % 5],
       case when n % 4 = 0 then 'left_hand'::batting_style else 'right_hand'::batting_style end,
       (array['right_arm_medium','right_arm_off_spin','none','left_arm_orthodox','right_arm_fast_medium','right_arm_leg_spin','none','left_arm_fast_medium','none','right_arm_fast']::bowling_style[])[1 + n % 10],
       (array['batter','bowler','all_rounder','wicketkeeper_batter','batter','bowler','all_rounder','batter','bowler','batter']::playing_role[])[1 + n % 10],
       case when n % 10 = 2 then 'bowler'::playing_role else null end,
       n % 10 = 3,
       case when n % 2 = 0 then '{Edmonton & District Cricket League}'::text[] else '{}'::text[] end,
       true,
       n % 6 = 0
from (select id, full_name, date_of_birth, row_number() over (order by email) as n from public.users
       where is_demo and (email like 'demo.player%' or id in ('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000103','00000000-0000-4000-8000-000000000109','00000000-0000-4000-8000-000000000110'))) u
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------------------
-- Venue (demo) + availability
-- ---------------------------------------------------------------------------
insert into public.venues (id, provider_id, name, slug, description, country, country_code, state, city, address, latitude, longitude, ground_type, pitch_type, hourly_price_minor, currency, has_lighting, has_parking, has_changing_rooms, has_equipment, equipment_details, capacity, is_active, is_demo)
values
  ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000105', 'Riverbend Oval (Demo)', 'riverbend-oval-demo', 'Demonstration venue: full-size turf oval with practice nets.', 'Canada', 'CA', 'Alberta', 'Edmonton', '100 Demo Park Road NW', 53.5444, -113.4909, 'turf', 'natural_turf', 6000, 'CAD', true, true, true, true, 'Stumps, boundary markers, scoreboard', 300, true, true),
  ('00000000-0000-4000-8000-000000000302', '00000000-0000-4000-8000-000000000105', 'Northgate Indoor Arena (Demo)', 'northgate-indoor-arena-demo', 'Demonstration indoor facility with two artificial lanes.', 'Canada', 'CA', 'Alberta', 'Edmonton', '22 Demo Avenue', 53.6010, -113.4950, 'indoor', 'artificial', 4500, 'CAD', true, true, false, true, 'Bowling machine available on request', 60, true, true)
on conflict (id) do nothing;

insert into public.venue_availability (venue_id, day_of_week, start_time, end_time)
select v.id, d, time '08:00', time '21:00'
from public.venues v, generate_series(0, 6) d
where v.id in ('00000000-0000-4000-8000-000000000301', '00000000-0000-4000-8000-000000000302')
  and not exists (select 1 from public.venue_availability a where a.venue_id = v.id);

-- ---------------------------------------------------------------------------
-- Teams (demo) and membership
-- ---------------------------------------------------------------------------
insert into public.teams (id, name, slug, short_name, description, country, country_code, state, city, home_ground_name, home_venue_id, preferred_format, skill_level, owner_id, captain_user_id, is_recruiting, recruiting_roles, primary_color, is_demo)
values
  ('00000000-0000-4000-8000-000000000201', 'Edmonton Eagles CC (Demo)',   'edmonton-eagles-demo',   'EDM', 'Demonstration team.', 'Canada', 'CA', 'Alberta', 'Edmonton',   'Riverbend Oval', '00000000-0000-4000-8000-000000000301', 't20', 'competitive', '00000000-0000-4000-8000-000000000102', '00000000-0000-4000-8000-000000000102', true,  '{bowler,wicketkeeper}', '#1D4ED8', true),
  ('00000000-0000-4000-8000-000000000202', 'Riverside Rangers (Demo)',    'riverside-rangers-demo', 'RRC', 'Demonstration team.', 'Canada', 'CA', 'Alberta', 'Edmonton',   'Riverbend Oval', '00000000-0000-4000-8000-000000000301', 't20', 'club',        '00000000-0000-4000-8000-000000000103', '00000000-0000-4000-8000-000000000103', false, '{}',                    '#15803D', true),
  ('00000000-0000-4000-8000-000000000203', 'Northside Strikers (Demo)',   'northside-strikers-demo','NSS', 'Demonstration team.', 'Canada', 'CA', 'Alberta', 'Edmonton',   null,             null,                                   't20', 'club',        '00000000-0000-4000-8000-000000000109', '00000000-0000-4000-8000-000000000109', true,  '{batter}',              '#B91C1C', true),
  ('00000000-0000-4000-8000-000000000204', 'Capital Kings CC (Demo)',     'capital-kings-demo',     'CKC', 'Demonstration team.', 'Canada', 'CA', 'Alberta', 'St. Albert', null,             null,                                   't20', 'competitive', '00000000-0000-4000-8000-000000000110', '00000000-0000-4000-8000-000000000110', false, '{}',                    '#7C3AED', true)
on conflict (id) do nothing;

-- captains
insert into public.team_members (team_id, user_id, role, playing_role, jersey_number) values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000102', 'owner', 'batter', 1),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000103', 'owner', 'all_rounder', 1),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000109', 'owner', 'batter', 1),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000110', 'owner', 'wicketkeeper_batter', 1)
on conflict do nothing;

-- players 1-10 → Eagles, 11-20 → Rangers, 21-30 → Strikers, 31-40 → Kings
insert into public.team_members (team_id, user_id, role, playing_role, jersey_number)
select ('00000000-0000-4000-8000-0000000002' || lpad((1 + (n - 1) / 10)::text, 2, '0'))::uuid,
       u.id,
       case when (n - 1) % 10 = 0 then 'vice_captain'::team_member_role else 'player'::team_member_role end,
       p.primary_role,
       1 + (n - 1) % 10 + 1
from (select id, substring(email from 'demo.player([0-9]+)@')::int as n from public.users where email like 'demo.player%@smartcricket.demo') u
join public.users uu on uu.id = u.id
join public.player_profiles p on p.user_id = u.id
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Tournament (demo) with four approved teams — fixtures/standings are generated by the TypeScript seed
-- ---------------------------------------------------------------------------
insert into public.tournaments (id, organizer_id, name, slug, description, country, country_code, state, city, format, overs_per_innings, type, status, start_date, end_date, max_teams, registration_fee_minor, currency, rules, prize_info, competition_level, standings_rules, is_public, registration_open, is_demo)
values ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000104', 'Edmonton Summer T20 Cup (Demo)', 'edmonton-summer-t20-cup-demo',
        'Demonstration tournament used to showcase fixtures, standings, NRR and awards.', 'Canada', 'CA', 'Alberta', 'Edmonton', 't20', 20, 'round_robin', 'in_progress',
        current_date - 7, current_date + 21, 8, 0, 'CAD', 'Standard T20 playing conditions. 2 points per win, 1 per tie/no-result.', 'Trophy and medals.', 'club',
        '{"pointsForWin":2,"pointsForTie":1,"pointsForNoResult":1,"pointsForLoss":0,"bonusPointEnabled":false,"bonusPointRunRateRatio":1.25,"tieBreakers":["points","nrr","head_to_head","wins"],"fieldingPointsAffectAwards":false}',
        true, false, true)
on conflict (id) do nothing;

insert into public.tournament_venues (tournament_id, venue_id) values ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000301') on conflict do nothing;

insert into public.tournament_teams (tournament_id, team_id, status, seed, registered_by, decided_at)
select '00000000-0000-4000-8000-000000000401', t.id, 'approved', row_number() over (order by t.id), t.owner_id, now()
from public.teams t where t.is_demo
on conflict do nothing;

insert into public.tournament_officials (tournament_id, user_id, role) values
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000108', 'scorer'),
  ('00000000-0000-4000-8000-000000000401', '00000000-0000-4000-8000-000000000108', 'umpire')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Marketplace role profiles (demo)
-- ---------------------------------------------------------------------------
insert into public.analyst_profiles (user_id, headline, bio, specializations, experience_years, qualifications, languages, base_price_minor, currency, turnaround_hours, accepting_requests)
values ('00000000-0000-4000-8000-000000000106', 'Batting technique & match-performance analysis (Demo)', 'Demonstration analyst profile. Reports are written by a human analyst; any AI-assisted drafting is disclosed.', '{batting,match_performance,opposition_analysis}', 9, '{Level 2 Coaching Certificate}', '{en,zh}', 7500, 'CAD', 72, true)
on conflict (user_id) do nothing;

insert into public.sponsor_profiles (user_id, business_name, industry, website, country, city, description, annual_budget_minor, currency, preferred_categories, preferred_formats, contact_email)
values ('00000000-0000-4000-8000-000000000107', 'Northgate Sports Co (Demo)', 'Sporting goods', 'https://example.com/northgate-demo', 'Canada', 'Edmonton', 'Demonstration sponsor looking for community tournaments and emerging players.', 2500000, 'CAD', '{tournament,team,athlete}', '{t20}', 'sponsor@smartcricket.demo')
on conflict (user_id) do nothing;

insert into public.official_profiles (user_id, roles, certification_level, certification_body, experience_years, rate_per_match_minor, currency, travel_radius_km, availability)
values ('00000000-0000-4000-8000-000000000108', '{umpire,scorer}', 'Level 1', 'Cricket Alberta (demo)', 6, 8000, 'CAD', 60, 'weekends')
on conflict (user_id) do nothing;

insert into public.sponsorship_opportunities (id, owner_id, category, entity_id, title, description, country, city, format, competition_level, expected_audience, duration_months, min_budget_minor, max_budget_minor, currency, packages, is_open)
values ('00000000-0000-4000-8000-000000000801', '00000000-0000-4000-8000-000000000104', 'tournament', '00000000-0000-4000-8000-000000000401', 'Title sponsor — Edmonton Summer T20 Cup (Demo)',
        'Demonstration opportunity: naming rights, boundary boards and social media mentions for a 4-team community T20 cup.', 'Canada', 'Edmonton', 't20', 'club', 1200, 2, 150000, 400000, 'CAD',
        '[{"tier":"gold","name":"Title sponsor","price":400000,"benefits":["Naming rights","Logo on all fixtures","4 boundary boards"],"slots":1},{"tier":"silver","name":"Match-day partner","price":150000,"benefits":["Logo on scorecards","2 boundary boards"],"slots":3}]', true)
on conflict (id) do nothing;

insert into public.discovery_posts (id, author_id, type, title, description, country, state, city, latitude, longitude, date, start_time, format, skill_level, team_id, positions_needed, players_needed, expires_at)
values ('00000000-0000-4000-8000-000000000802', '00000000-0000-4000-8000-000000000102', 'find_substitute', 'Need a bowler for Saturday T20 (Demo)',
        'Demonstration post: looking for one medium-pace bowler for a friendly at Riverbend Oval.', 'Canada', 'Alberta', 'Edmonton', 53.5444, -113.4909, current_date + 5, time '10:00', 't20', 'club',
        '00000000-0000-4000-8000-000000000201', '{bowler}', 1, now() + interval '5 days')
on conflict (id) do nothing;

insert into public.marketplace_listings (id, owner_id, category, title, description, price_minor, currency, price_unit, country, city, condition, is_active)
values ('00000000-0000-4000-8000-000000000803', '00000000-0000-4000-8000-000000000105', 'bowling_machines', 'Bowling machine session (Demo)', 'Demonstration listing: 1-hour bowling machine lane at Northgate Indoor Arena.', 4000, 'CAD', 'per_hour', 'Canada', 'Edmonton', null, true)
on conflict (id) do nothing;

insert into public.clubs (id, owner_id, name, slug, description, country, state, city, founded_year, membership_fee_minor, currency)
values ('00000000-0000-4000-8000-000000000804', '00000000-0000-4000-8000-000000000112', 'Edmonton & District Cricket League (Demo)', 'edmonton-district-cricket-league-demo', 'Demonstration club/association record.', 'Canada', 'Alberta', 'Edmonton', 1972, 5000, 'CAD')
on conflict (id) do nothing;

insert into public.academies (id, owner_id, name, slug, description, country, state, city, disciplines, age_categories, monthly_fee_minor, currency)
values ('00000000-0000-4000-8000-000000000805', '00000000-0000-4000-8000-000000000111', 'Okafor Cricket Academy (Demo)', 'okafor-cricket-academy-demo', 'Demonstration academy with junior programmes.', 'Canada', 'Alberta', 'Edmonton', '{batting,bowling,fielding}', '{under_13,under_15,under_17}', 12000, 'CAD')
on conflict (id) do nothing;
