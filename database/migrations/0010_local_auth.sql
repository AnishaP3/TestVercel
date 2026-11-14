-- 0010 — LOCAL DEVELOPMENT AUTH PROVIDER
--
-- Production uses Supabase Auth (email verification, password reset, sessions). When the API runs with
-- AUTH_PROVIDER=local (development / offline demos only — refused in production), credentials live here and
-- the API mints HS256 tokens that are verified exactly like Supabase tokens. Passwords are hashed with
-- pgcrypto bcrypt inside the database; plaintext never persists.

create table public.local_auth_credentials (
  user_id uuid primary key references public.users(id) on delete cascade,
  email citext not null unique,
  password_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger local_auth_credentials_set_updated_at before update on public.local_auth_credentials
  for each row execute function public.set_updated_at();

-- Single-use tokens for e-mail verification and password reset (local provider only).
create table public.local_auth_tokens (
  token text primary key default encode(gen_random_bytes(24), 'hex'),
  user_id uuid not null references public.users(id) on delete cascade,
  purpose text not null check (purpose in ('verify_email','reset_password')),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index local_auth_tokens_user_idx on public.local_auth_tokens (user_id, purpose);

alter table public.local_auth_credentials enable row level security;
alter table public.local_auth_tokens enable row level security;
-- No policies: only the service role (API) may touch these tables.

create or replace function public.local_auth_hash_password(plain text) returns text
language sql volatile security definer set search_path = public, extensions as $$
  select crypt(plain, gen_salt('bf', 10))
$$;

create or replace function public.local_auth_verify_password(target_email citext, plain text) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select user_id from public.local_auth_credentials
   where email = target_email and password_hash = crypt(plain, password_hash)
$$;

revoke all on function public.local_auth_hash_password(text) from public, anon, authenticated;
revoke all on function public.local_auth_verify_password(citext, text) from public, anon, authenticated;
