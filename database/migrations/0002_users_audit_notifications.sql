-- 0002 — users, roles, audit log, notifications, verification requests, reports

create table public.users (
  id uuid primary key default gen_random_uuid(),           -- equals auth.users.id on Supabase
  email citext not null unique,
  full_name text not null,
  phone text,
  avatar_url text,
  country text,
  country_code char(2),
  state text,
  state_code text,
  city text,
  language text not null default 'en',
  date_of_birth date,
  is_minor boolean not null default false,
  status user_status not null default 'active',
  email_verified boolean not null default false,
  onboarding_completed boolean not null default false,
  last_seen_at timestamptz,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index users_country_city_idx on public.users (country_code, state_code, city);
create index users_full_name_trgm_idx on public.users using gin (full_name gin_trgm_ops);
create trigger users_set_updated_at before update on public.users for each row execute function public.set_updated_at();

create table public.user_roles (
  user_id uuid not null references public.users(id) on delete cascade,
  role user_role not null,
  granted_by uuid references public.users(id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);

-- Keep a user's is_minor flag in sync with date_of_birth (minor = under 18 at the time of writing).
create or replace function public.users_sync_is_minor() returns trigger language plpgsql as $$
begin
  if new.date_of_birth is not null then
    new.is_minor := new.date_of_birth > (current_date - interval '18 years');
  end if;
  return new;
end $$;
create trigger users_sync_is_minor before insert or update of date_of_birth on public.users
  for each row execute function public.users_sync_is_minor();

-- ---------------------------------------------------------------------------
-- Supabase Auth integration: mirror auth.users into public.users on sign-up using the
-- registration metadata sent by the web app. Guarded so the migration also runs on plain PostgreSQL.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_auth_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  r text;
begin
  insert into public.users (id, email, full_name, phone, country, country_code, state, state_code, city, language, date_of_birth, email_verified)
  values (
    new.id,
    new.email,
    coalesce(meta ->> 'fullName', meta ->> 'full_name', split_part(new.email, '@', 1)),
    meta ->> 'phone',
    meta ->> 'country',
    nullif(meta ->> 'countryCode', ''),
    meta ->> 'state',
    nullif(meta ->> 'stateCode', ''),
    meta ->> 'city',
    coalesce(meta ->> 'language', 'en'),
    nullif(meta ->> 'dateOfBirth', '')::date,
    new.email_confirmed_at is not null
  )
  on conflict (id) do update set
    email = excluded.email,
    email_verified = excluded.email_verified;

  if jsonb_typeof(meta -> 'roles') = 'array' then
    for r in select jsonb_array_elements_text(meta -> 'roles') loop
      if r <> 'administrator' then
        insert into public.user_roles (user_id, role) values (new.id, r::user_role) on conflict do nothing;
      end if;
    end loop;
  end if;
  return new;
end $$;

create or replace function public.handle_auth_user_updated() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.users
     set email = new.email,
         email_verified = new.email_confirmed_at is not null
   where id = new.id;
  return new;
end $$;

do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
    execute 'drop trigger if exists on_auth_user_created on auth.users';
    execute 'create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_auth_user()';
    execute 'drop trigger if exists on_auth_user_updated on auth.users';
    execute 'create trigger on_auth_user_updated after update of email, email_confirmed_at on auth.users for each row execute function public.handle_auth_user_updated()';
  end if;
end $$;

-- Role helper for RLS policies.
create or replace function public.has_role(target uuid, wanted user_role) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = target and role = wanted)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_role(public.current_user_id(), 'administrator')
$$;

-- ---------------------------------------------------------------------------
-- Audit log — append-only
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  before_data jsonb,
  after_data jsonb,
  ip_address inet,
  user_agent text,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

create or replace function public.reject_mutation() returns trigger language plpgsql as $$
begin
  raise exception '% is append-only (% not permitted)', tg_table_name, tg_op using errcode = '42501';
end $$;
create trigger audit_logs_append_only before update or delete on public.audit_logs
  for each row execute function public.reject_mutation();

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  type notification_type not null,
  title text not null,
  body text not null default '',
  data jsonb not null default '{}'::jsonb,
  link text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.notification_preferences (
  user_id uuid primary key references public.users(id) on delete cascade,
  email_enabled boolean not null default true,
  in_app_enabled boolean not null default true,
  muted_types notification_type[] not null default '{}',
  updated_at timestamptz not null default now()
);
create trigger notification_preferences_set_updated_at before update on public.notification_preferences for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Verification requests, reports, disputes
-- ---------------------------------------------------------------------------
create table public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.users(id) on delete cascade,
  type text not null check (type in ('player_identity','team','tournament','venue','analyst','sponsor','club','academy','official')),
  entity_id uuid,
  note text,
  document_paths text[] not null default '{}',
  status verification_request_status not null default 'pending',
  decided_by uuid references public.users(id) on delete set null,
  decision_note text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index verification_requests_status_idx on public.verification_requests (status, created_at);
create trigger verification_requests_set_updated_at before update on public.verification_requests for each row execute function public.set_updated_at();

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.users(id) on delete cascade,
  target_type text not null check (target_type in ('user','team','match','post','listing','venue','tournament','discovery_post','opportunity','group')),
  target_id uuid not null,
  reason text not null check (reason in ('spam','abuse','harassment','fake_data','inappropriate_content','other')),
  details text,
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  resolution text,
  resolved_by uuid references public.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create index reports_status_idx on public.reports (status, created_at);

create table public.user_blocks (
  blocker_id uuid not null references public.users(id) on delete cascade,
  blocked_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  bucket text not null,
  path text not null,
  content_type text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  purpose text not null default 'general',
  created_at timestamptz not null default now(),
  unique (bucket, path)
);
create index media_assets_owner_idx on public.media_assets (owner_id, created_at desc);
