-- Status periódico do dispositivo vinculado.
create table if not exists public.family_device_status_v2 (
  device_link_id uuid primary key references public.family_device_links_v2(id) on delete cascade,
  battery_percent integer check (battery_percent between 0 and 100),
  is_charging boolean not null default false,
  connection_type text not null default 'unknown' check (connection_type in ('wifi','mobile','ethernet','none','unknown')),
  updated_at timestamptz not null default now()
);

alter table public.family_device_status_v2 enable row level security;

drop policy if exists "Owners can read linked device status" on public.family_device_status_v2;
create policy "Owners can read linked device status"
on public.family_device_status_v2 for select
to authenticated
using (
  exists (
    select 1
    from public.family_device_links_v2 d
    join public.family_spaces s on s.id = d.family_space_id
    where d.id = family_device_status_v2.device_link_id
      and s.owner_user_id = auth.uid()
      and d.revoked_at is null
  )
);

revoke all on public.family_device_status_v2 from anon, authenticated;
grant select on public.family_device_status_v2 to authenticated;

create or replace function public.device_status_heartbeat_v2(
  p_device_uuid uuid,
  p_device_secret text,
  p_battery_percent integer,
  p_is_charging boolean,
  p_connection_type text
) returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_link_id uuid;
begin
  if p_battery_percent is not null and (p_battery_percent < 0 or p_battery_percent > 100) then
    raise exception 'battery_percent must be between 0 and 100';
  end if;
  if p_connection_type not in ('wifi','mobile','ethernet','none','unknown') then
    raise exception 'invalid connection_type';
  end if;

  select id into v_link_id
  from public.family_device_links_v2
  where device_uuid = p_device_uuid
    and device_secret_hash = encode(extensions.digest(coalesce(p_device_secret, ''), 'sha256'), 'hex')
    and revoked_at is null
  limit 1;

  if v_link_id is null then
    return false;
  end if;

  update public.family_device_links_v2
  set last_seen_at = now()
  where id = v_link_id;

  insert into public.family_device_status_v2
    (device_link_id, battery_percent, is_charging, connection_type, updated_at)
  values
    (v_link_id, p_battery_percent, coalesce(p_is_charging, false), p_connection_type, now())
  on conflict (device_link_id) do update set
    battery_percent = excluded.battery_percent,
    is_charging = excluded.is_charging,
    connection_type = excluded.connection_type,
    updated_at = now();

  return true;
end;
$$;

revoke all on function public.device_status_heartbeat_v2(uuid,text,integer,boolean,text) from public, anon, authenticated;
grant execute on function public.device_status_heartbeat_v2(uuid,text,integer,boolean,text) to anon, authenticated;
