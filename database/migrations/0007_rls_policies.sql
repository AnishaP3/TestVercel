-- 0007 — Row Level Security
--
-- Model: every write goes through the API (service role, bypasses RLS, enforces permissions in code and
-- writes audit logs). Browser clients only ever hold the anon/authenticated key and may READ:
--   • public data (public matches, teams, tournaments, venues, formats, open discovery posts, ...)
--   • their own private rows (notifications, invitations, bookings, requests, payments, ...)
-- No INSERT/UPDATE/DELETE policies are defined for anon/authenticated on purpose.

do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
    execute format('revoke all on public.%I from anon, authenticated', t.tablename);
    execute format('grant select on public.%I to anon, authenticated', t.tablename);
    execute format('grant all on public.%I to service_role', t.tablename);
  end loop;
end $$;

grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to anon, authenticated, service_role;

-- Users: public summary rows visible to everyone (name/avatar/city only via views in the API);
-- the table itself is readable by the owner and administrators. Public profile fields are exposed via player_profiles.
create policy users_self_read on public.users for select to authenticated using (id = public.current_user_id() or public.is_admin());
create policy user_roles_self_read on public.user_roles for select to authenticated using (user_id = public.current_user_id() or public.is_admin());
create policy notification_preferences_self on public.notification_preferences for select to authenticated using (user_id = public.current_user_id());
create policy notifications_self on public.notifications for select to authenticated using (user_id = public.current_user_id());
create policy verification_requests_self on public.verification_requests for select to authenticated using (requester_id = public.current_user_id() or public.is_admin());
create policy reports_self on public.reports for select to authenticated using (reporter_id = public.current_user_id() or public.is_admin());
create policy user_blocks_self on public.user_blocks for select to authenticated using (blocker_id = public.current_user_id());
create policy media_assets_self on public.media_assets for select to authenticated using (owner_id = public.current_user_id());
create policy audit_logs_admin on public.audit_logs for select to authenticated using (public.is_admin());
create policy saved_searches_self on public.saved_searches for select to authenticated using (user_id = public.current_user_id());
create policy platform_settings_public on public.platform_settings for select to anon, authenticated using (true);

-- Players
create policy player_profiles_public on public.player_profiles for select to anon, authenticated
  using (is_searchable or user_id = public.current_user_id() or public.is_admin());
create policy player_career_stats_public on public.player_career_stats for select to anon, authenticated using (true);
create policy player_achievements_public on public.player_achievements for select to anon, authenticated using (true);

-- Teams
create policy teams_public on public.teams for select to anon, authenticated using (is_active or owner_id = public.current_user_id() or public.is_admin());
create policy team_members_public on public.team_members for select to anon, authenticated using (true);
create policy team_invitations_parties on public.team_invitations for select to authenticated
  using (invited_user_id = public.current_user_id() or invited_by = public.current_user_id() or public.is_team_manager(team_id, public.current_user_id()));
create policy team_join_requests_parties on public.team_join_requests for select to authenticated
  using (user_id = public.current_user_id() or public.is_team_manager(team_id, public.current_user_id()));
create policy team_announcements_members on public.team_announcements for select to authenticated
  using (public.is_team_member(team_id, public.current_user_id()) or public.is_team_manager(team_id, public.current_user_id()));

-- Venues
create policy venues_public on public.venues for select to anon, authenticated using (is_active or provider_id = public.current_user_id() or public.is_admin());
create policy venue_availability_public on public.venue_availability for select to anon, authenticated using (true);
create policy venue_blackouts_public on public.venue_blackouts for select to anon, authenticated using (true);
create policy venue_bookings_parties on public.venue_bookings for select to authenticated
  using (requester_id = public.current_user_id() or exists (select 1 from public.venues v where v.id = venue_id and v.provider_id = public.current_user_id()) or public.is_admin());
create policy venue_reviews_public on public.venue_reviews for select to anon, authenticated using (true);

-- Formats & rule sets
create policy custom_formats_public on public.custom_formats for select to anon, authenticated using (is_public or creator_id = public.current_user_id());
create policy format_ratings_public on public.format_ratings for select to anon, authenticated using (true);
create policy performance_rule_sets_public on public.performance_rule_sets for select to anon, authenticated using (true);

-- Tournaments
create policy tournaments_public on public.tournaments for select to anon, authenticated
  using ((is_public and status <> 'draft') or organizer_id = public.current_user_id() or public.is_tournament_organizer(id, public.current_user_id()) or public.is_admin());
create policy tournament_venues_public on public.tournament_venues for select to anon, authenticated using (true);
create policy tournament_teams_public on public.tournament_teams for select to anon, authenticated using (true);
create policy tournament_officials_public on public.tournament_officials for select to anon, authenticated using (true);
create policy tournament_awards_public on public.tournament_awards for select to anon, authenticated using (true);
create policy tournament_fixtures_public on public.tournament_fixtures for select to anon, authenticated using (true);
create policy tournament_standings_public on public.tournament_standings for select to anon, authenticated using (true);

-- Matches & scoring (public matches are world-readable; private matches readable by participants)
create policy matches_public on public.matches for select to anon, authenticated
  using (is_public or public.is_match_participant(id, public.current_user_id()) or public.is_admin());
create policy match_players_public on public.match_players for select to anon, authenticated
  using (exists (select 1 from public.matches m where m.id = match_id and (m.is_public or public.is_match_participant(m.id, public.current_user_id()))));
create policy match_officials_public on public.match_officials for select to anon, authenticated using (true);
create policy match_invitations_parties on public.match_invitations for select to authenticated
  using (invited_user_id = public.current_user_id() or invited_by = public.current_user_id() or public.is_match_participant(match_id, public.current_user_id()));
create policy match_events_public on public.match_events for select to anon, authenticated
  using (exists (select 1 from public.matches m where m.id = match_id and (m.is_public or public.is_match_participant(m.id, public.current_user_id()))));
create policy match_scoring_sessions_participants on public.match_scoring_sessions for select to authenticated
  using (public.is_match_participant(match_id, public.current_user_id()));
create policy player_match_performances_public on public.player_match_performances for select to anon, authenticated using (true);
create policy match_summaries_public on public.match_summaries for select to anon, authenticated using (true);
create policy match_disputes_parties on public.match_disputes for select to authenticated
  using (raised_by = public.current_user_id() or public.is_match_participant(match_id, public.current_user_id()) or public.is_admin());
create policy sportsmanship_ratings_public on public.sportsmanship_ratings for select to anon, authenticated using (true);

-- Discovery & challenges
create policy discovery_posts_public on public.discovery_posts for select to anon, authenticated using (status = 'open' or author_id = public.current_user_id());
create policy discovery_responses_parties on public.discovery_responses for select to authenticated
  using (responder_id = public.current_user_id() or exists (select 1 from public.discovery_posts p where p.id = post_id and p.author_id = public.current_user_id()));
create policy challenges_parties on public.challenges for select to authenticated
  using (public.is_team_member(challenger_team_id, public.current_user_id()) or public.is_team_member(challenged_team_id, public.current_user_id()) or created_by = public.current_user_id());
create policy team_rivalries_public on public.team_rivalries for select to anon, authenticated using (true);

-- Analysis (private between requester and analyst)
create policy analyst_profiles_public on public.analyst_profiles for select to anon, authenticated using (true);
create policy analysis_requests_parties on public.analysis_requests for select to authenticated
  using (requester_id = public.current_user_id() or analyst_user_id = public.current_user_id() or public.is_admin());
create policy analysis_status_history_parties on public.analysis_status_history for select to authenticated
  using (exists (select 1 from public.analysis_requests r where r.id = request_id and (r.requester_id = public.current_user_id() or r.analyst_user_id = public.current_user_id())));
create policy analysis_comments_parties on public.analysis_comments for select to authenticated
  using (exists (select 1 from public.analysis_requests r where r.id = request_id and (r.requester_id = public.current_user_id() or r.analyst_user_id = public.current_user_id())));
create policy analysis_reports_parties on public.analysis_reports for select to authenticated
  using (exists (select 1 from public.analysis_requests r where r.id = request_id and (r.requester_id = public.current_user_id() or r.analyst_user_id = public.current_user_id()))
         or (share_with_sponsors and public.has_role(public.current_user_id(), 'sponsor')));
create policy analysis_messages_parties on public.analysis_messages for select to authenticated
  using (exists (select 1 from public.analysis_requests r where r.id = request_id and (r.requester_id = public.current_user_id() or r.analyst_user_id = public.current_user_id())));

-- Sponsorship
create policy sponsor_profiles_public on public.sponsor_profiles for select to anon, authenticated using (true);
create policy sponsorship_opportunities_public on public.sponsorship_opportunities for select to anon, authenticated using (is_open or owner_id = public.current_user_id());
create policy sponsorship_saved_self on public.sponsorship_saved for select to authenticated using (sponsor_user_id = public.current_user_id());
create policy sponsorship_proposals_parties on public.sponsorship_proposals for select to authenticated
  using (sponsor_user_id = public.current_user_id() or exists (select 1 from public.sponsorship_opportunities o where o.id = opportunity_id and o.owner_id = public.current_user_id()));
create policy sponsorship_messages_parties on public.sponsorship_messages for select to authenticated
  using (exists (select 1 from public.sponsorship_proposals p join public.sponsorship_opportunities o on o.id = p.opportunity_id
                  where p.id = proposal_id and (p.sponsor_user_id = public.current_user_id() or o.owner_id = public.current_user_id())));
create policy sponsorship_agreements_parties on public.sponsorship_agreements for select to authenticated
  using (exists (select 1 from public.sponsorship_proposals p join public.sponsorship_opportunities o on o.id = p.opportunity_id
                  where p.id = proposal_id and (p.sponsor_user_id = public.current_user_id() or o.owner_id = public.current_user_id())));

-- Community
create policy follows_public on public.follows for select to anon, authenticated using (true);
create policy community_groups_public on public.community_groups for select to anon, authenticated
  using (not is_private or exists (select 1 from public.community_group_members gm where gm.group_id = id and gm.user_id = public.current_user_id()));
create policy community_group_members_public on public.community_group_members for select to anon, authenticated using (true);
create policy posts_public on public.posts for select to anon, authenticated
  using (group_id is null or exists (select 1 from public.community_groups g where g.id = group_id and (not g.is_private or exists (select 1 from public.community_group_members gm where gm.group_id = g.id and gm.user_id = public.current_user_id()))));
create policy post_comments_public on public.post_comments for select to anon, authenticated using (true);
create policy post_likes_public on public.post_likes for select to anon, authenticated using (true);

-- Marketplace, clubs, academies, officials, recruitment
create policy marketplace_listings_public on public.marketplace_listings for select to anon, authenticated using (is_active or owner_id = public.current_user_id());
create policy marketplace_requests_parties on public.marketplace_requests for select to authenticated
  using (requester_id = public.current_user_id() or exists (select 1 from public.marketplace_listings l where l.id = listing_id and l.owner_id = public.current_user_id()));
create policy clubs_public on public.clubs for select to anon, authenticated using (true);
create policy club_teams_public on public.club_teams for select to anon, authenticated using (true);
create policy club_members_public on public.club_members for select to anon, authenticated using (true);
create policy academies_public on public.academies for select to anon, authenticated using (true);
create policy academy_programs_public on public.academy_programs for select to anon, authenticated using (true);
create policy academy_enrolments_parties on public.academy_enrolments for select to authenticated
  using (student_id = public.current_user_id() or exists (select 1 from public.academy_programs p join public.academies a on a.id = p.academy_id where p.id = program_id and a.owner_id = public.current_user_id()));
create policy official_profiles_public on public.official_profiles for select to anon, authenticated using (true);
create policy official_ratings_public on public.official_ratings for select to anon, authenticated using (true);
create policy recruitment_posts_public on public.recruitment_posts for select to anon, authenticated using (true);
create policy recruitment_applications_parties on public.recruitment_applications for select to authenticated
  using (applicant_id = public.current_user_id() or exists (select 1 from public.recruitment_posts p where p.id = post_id and public.is_team_manager(p.team_id, public.current_user_id())));

-- Payments (private)
create policy payments_parties on public.payments for select to authenticated using (payer_id = public.current_user_id() or payee_id = public.current_user_id() or public.is_admin());
create policy payment_events_parties on public.payment_events for select to authenticated
  using (exists (select 1 from public.payments p where p.id = payment_id and (p.payer_id = public.current_user_id() or p.payee_id = public.current_user_id())) or public.is_admin());
