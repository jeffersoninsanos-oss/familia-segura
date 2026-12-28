-- Secure, consent-based device pairing foundation.
-- This migration is additive and does not enable camera/microphone streaming.
create table if not exists public.family_device_links_v2 (
  id uuid primary key default gen_random_uuid(),
  family_space_id uuid not null references public.family_spaces(id) on delete cascade,
  device_uuid uuid not null unique,
  device_label text not null check (char_length(device_label) between 1 and 80),
  platform text not null default 'android',
  linked_at timestamptz not null default now(),
  last_seen_at timestamptz,
  revoked_at timestamptz,
  device_secret_hash text not null
);

create table if not exists public.device_pairing_invites_v2 (
  id uuid primary key default gen_random_uuid(),
  family_space_id uuid not null references public.family_spaces(id) on delete cascade,
  code_hash text not null unique,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists family_device_links_v2_space_idx
  on public.family_device_links_v2(family_space_id) where revoked_at is null;
create index if not exists device_pairing_invites_v2_expiry_idx
  on public.device_pairing_invites_v2(expires_at);

alter table public.family_device_links_v2 enable row level security;
alter table public.device_pairing_invites_v2 enable row level security;
revoke all on public.family_device_links_v2 from anon, authenticated;
revoke all on public.device_pairing_invites_v2 from anon, authenticated;
grant select on public.family_device_links_v2 to authenticated;

drop policy if exists family_device_links_v2_owner_read on public.family_device_links_v2;
create policy family_device_links_v2_owner_read
on public.family_device_links_v2 for select to authenticated
using (exists (
  select 1 from public.family_spaces fs
  where fs.id = family_space_id and fs.owner_user_id = auth.uid()
));

create or replace function public.create_device_pairing_invite_v2(p_family_space_id uuid)
returns table(pairing_code text, expires_at timestamptz)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_code text;
  v_expires timestamptz := now() + interval '10 minutes';
  v_count integer;
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  if not exists (
    select 1 from public.family_spaces fs
    where fs.id = p_family_space_id and fs.owner_user_id = auth.uid()
  ) then raise exception 'family_space_not_found'; end if;

  select count(*) into v_count
  from public.family_device_links_v2 d
  where d.family_space_id = p_family_space_id and d.revoked_at is null;
  if v_count >= 2 then raise exception 'device_limit_reached'; end if;

  update public.device_pairing_invites_v2 i
  set consumed_at = now()
  where i.family_space_id = p_family_space_id and i.consumed_at is null;

  v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12));
  insert into public.device_pairing_invites_v2(family_space_id, code_hash, expires_at)
  values (p_family_space_id, encode(extensions.digest(v_code, 'sha256'), 'hex'), v_expires);
  return query select v_code, v_expires;
end;
$$;

create or replace function public.redeem_device_pairing_invite_v2(
  p_pairing_code text,
  p_device_uuid uuid,
  p_device_label text,
  p_platform text default 'android'
)
returns table(device_link_id uuid, device_secret text, linked_at timestamptz)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_invite public.device_pairing_invites_v2%rowtype;
  v_secret text;
  v_link_id uuid;
  v_count integer;
begin
  if p_pairing_code is null or p_device_uuid is null then raise exception 'invalid_pairing_request'; end if;
  if char_length(trim(p_device_label)) not between 1 and 80 then raise exception 'invalid_device_label'; end if;

  select * into v_invite
  from public.device_pairing_invites_v2 i
  where i.code_hash = encode(extensions.digest(upper(trim(p_pairing_code)), 'sha256'), 'hex')
    and i.consumed_at is null and i.expires_at > now()
  for update;
  if not found then raise exception 'invalid_or_expired_code'; end if;

  select count(*) into v_count
  from public.family_device_links_v2 d
  where d.family_space_id = v_invite.family_space_id and d.revoked_at is null;
  if v_count >= 2 then raise exception 'device_limit_reached'; end if;

  if exists (select 1 from public.family_device_links_v2 d where d.device_uuid = p_device_uuid and d.revoked_at is null) then
    raise exception 'device_already_linked';
  end if;

  v_secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.family_device_links_v2(
    family_space_id, device_uuid, device_label, platform, device_secret_hash
  ) values (
    v_invite.family_space_id, p_device_uuid, trim(p_device_label),
    coalesce(nullif(trim(p_platform), ''), 'android'),
    encode(extensions.digest(v_secret, 'sha256'), 'hex')
  ) returning id into v_link_id;

  update public.device_pairing_invites_v2
  set consumed_at = now()
  where id = v_invite.id;

  return query select v_link_id, v_secret, now();
end;
$$;

create or replace function public.device_pairing_heartbeat_v2(
  p_device_uuid uuid,
  p_device_secret text
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  update public.family_device_links_v2
  set last_seen_at = now()
  where device_uuid = p_device_uuid
    and revoked_at is null
    and device_secret_hash = encode(extensions.digest(coalesce(p_device_secret, ''), 'sha256'), 'hex');
  return found;
end;
$$;

create or replace function public.revoke_family_device_v2(p_device_link_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.family_device_links_v2 d
  set revoked_at = now(), device_secret_hash = ''
  where d.id = p_device_link_id
    and d.revoked_at is null
    and exists (
      select 1 from public.family_spaces fs
      where fs.id = d.family_space_id and fs.owner_user_id = auth.uid()
    );
  return found;
end;
$$;

revoke all on function public.create_device_pairing_invite_v2(uuid) from public, anon;
revoke all on function public.redeem_device_pairing_invite_v2(text, uuid, text, text) from public;
revoke all on function public.device_pairing_heartbeat_v2(uuid, text) from public;
revoke all on function public.revoke_family_device_v2(uuid) from public, anon;
grant execute on function public.create_device_pairing_invite_v2(uuid) to authenticated;
grant execute on function public.redeem_device_pairing_invite_v2(text, uuid, text, text) to anon, authenticated;
grant execute on function public.device_pairing_heartbeat_v2(uuid, text) to anon, authenticated;
grant execute on function public.revoke_family_device_v2(uuid) to authenticated;
