-- Família Segura: base multi-família e pareamento explícito.
-- Esta migration é aditiva: não apaga nem altera tabelas legadas.
-- Todas as operações passam por endpoints server-side; clientes anon/authenticated
-- não recebem privilégios diretos sobre estas tabelas.

create extension if not exists pgcrypto;

create table if not exists public.family_spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Minha família' check (char_length(name) between 1 and 80),
  owner_subject text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.family_devices (
  id uuid primary key default gen_random_uuid(),
  family_space_id uuid not null references public.family_spaces(id) on delete cascade,
  slot smallint not null check (slot in (1, 2)),
  label text not null check (char_length(label) between 1 and 80),
  model text,
  android_version text,
  app_version text,
  status text not null default 'pending' check (status in ('pending','paired','revoked')),
  paired_at timestamptz,
  revoked_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (family_space_id, slot)
);

create table if not exists public.pairing_invites (
  id uuid primary key default gen_random_uuid(),
  family_space_id uuid not null references public.family_spaces(id) on delete cascade,
  device_id uuid not null references public.family_devices(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.device_sessions (
  id uuid primary key default gen_random_uuid(),
  family_space_id uuid not null references public.family_spaces(id) on delete cascade,
  device_id uuid not null references public.family_devices(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz,
  expires_at timestamptz not null,
  revoked_at timestamptz
);

create table if not exists public.device_consents (
  id uuid primary key default gen_random_uuid(),
  family_space_id uuid not null references public.family_spaces(id) on delete cascade,
  device_id uuid not null references public.family_devices(id) on delete cascade,
  permission text not null check (permission in ('location','camera','microphone','usage_stats','notifications')),
  decision text not null check (decision in ('granted','denied','revoked')),
  source text not null check (source in ('android','owner_panel')),
  recorded_at timestamptz not null default now(),
  metadata jsonb not null default '{}'::jsonb
);

create table if not exists public.device_locations (
  id uuid primary key default gen_random_uuid(),
  family_space_id uuid not null references public.family_spaces(id) on delete cascade,
  device_id uuid not null references public.family_devices(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_meters real check (accuracy_meters is null or accuracy_meters >= 0),
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists family_devices_family_idx on public.family_devices(family_space_id);
create index if not exists pairing_invites_active_idx on public.pairing_invites(family_space_id, expires_at) where used_at is null and revoked_at is null;
create index if not exists device_sessions_active_idx on public.device_sessions(device_id, expires_at) where revoked_at is null;
create index if not exists device_consents_latest_idx on public.device_consents(device_id, permission, recorded_at desc);
create index if not exists device_locations_retention_idx on public.device_locations(expires_at);
create index if not exists device_locations_device_time_idx on public.device_locations(device_id, recorded_at desc);

alter table public.family_spaces enable row level security;
alter table public.family_devices enable row level security;
alter table public.pairing_invites enable row level security;
alter table public.device_sessions enable row level security;
alter table public.device_consents enable row level security;
alter table public.device_locations enable row level security;

revoke all on public.family_spaces, public.family_devices, public.pairing_invites,
  public.device_sessions, public.device_consents, public.device_locations
  from anon, authenticated;

comment on table public.family_spaces is 'Espaços familiares isolados; acesso somente por servidor autenticado.';
comment on table public.device_sessions is 'Armazena somente hash de credencial do aparelho, nunca o token em texto puro.';
comment on table public.device_locations is 'Localização somente após consentimento explícito; expiração padrão em 30 dias.';
