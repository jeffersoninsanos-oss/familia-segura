-- Familia Segura: base segura para pareamento consentido.
-- A migration cria apenas a estrutura. Não concede acesso ao papel anon/authenticated.
-- Convites devem ser emitidos/consumidos por backend confiável (Edge Function)
-- usando SUPABASE_SERVICE_ROLE_KEY exclusivamente no servidor.

create extension if not exists pgcrypto;

create table if not exists public.family_spaces (
  id uuid primary key default gen_random_uuid(),
  display_name text not null default 'Minha família' check (char_length(display_name) between 1 and 80),
  created_at timestamptz not null default now()
);

create table if not exists public.family_devices (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.family_spaces(id) on delete cascade,
  device_label text not null check (char_length(device_label) between 1 and 80),
  platform text not null default 'android' check (platform in ('android')),
  model text,
  app_version text,
  device_token_hash text unique,
  status text not null default 'pending' check (status in ('pending','online','offline','revoked')),
  battery_percent smallint check (battery_percent between 0 and 100),
  last_seen_at timestamptz,
  approved_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists family_devices_family_idx on public.family_devices(family_id);
create index if not exists family_devices_status_idx on public.family_devices(status);

create table if not exists public.pairing_invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.family_spaces(id) on delete cascade,
  created_by_device_id uuid references public.family_devices(id) on delete set null,
  invite_token_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at)
);

create index if not exists pairing_invites_expiry_idx on public.pairing_invites(expires_at);

create table if not exists public.device_consents (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.family_devices(id) on delete cascade,
  purpose text not null check (purpose in ('location','camera','microphone','battery_status')),
  granted boolean not null,
  policy_version text not null,
  recorded_at timestamptz not null default now(),
  revoked_at timestamptz
);

create index if not exists device_consents_device_idx on public.device_consents(device_id, recorded_at desc);

create table if not exists public.device_locations (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.family_devices(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision check (accuracy_m >= 0),
  recorded_at timestamptz not null default now()
);

create index if not exists device_locations_device_time_idx on public.device_locations(device_id, recorded_at desc);

create table if not exists public.device_sessions (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references public.family_devices(id) on delete cascade,
  session_type text not null check (session_type in ('camera','microphone')),
  status text not null default 'requested' check (status in ('requested','approved','active','ended','rejected')),
  requested_at timestamptz not null default now(),
  approved_at timestamptz,
  ended_at timestamptz
);

create index if not exists device_sessions_device_idx on public.device_sessions(device_id, requested_at desc);

-- Bloqueio padrão: nenhuma tabela pode ser lida/escrita diretamente por anon/authenticated.
-- Acesso será liberado futuramente por políticas estreitas ou Edge Functions verificadas.
alter table public.family_spaces enable row level security;
alter table public.family_devices enable row level security;
alter table public.pairing_invites enable row level security;
alter table public.device_consents enable row level security;
alter table public.device_locations enable row level security;
alter table public.device_sessions enable row level security;

revoke all on public.family_spaces, public.family_devices, public.pairing_invites,
  public.device_consents, public.device_locations, public.device_sessions from anon, authenticated;

comment on table public.pairing_invites is 'Convites de uso único; guardar somente hash do token, nunca o token em texto puro.';
comment on table public.device_consents is 'Registro auditável de permissões autorizadas ou revogadas no próprio Android.';
comment on table public.device_sessions is 'Solicitações explícitas de sessão; câmera/microfone exigem confirmação visível no Android.';
