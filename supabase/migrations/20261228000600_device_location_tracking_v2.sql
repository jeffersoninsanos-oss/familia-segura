create table if not exists public.family_device_locations_v2 (
  id bigint generated always as identity primary key,
  device_link_id uuid not null references public.family_device_links_v2(id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m double precision,
  provider text not null default 'unknown',
  recorded_at timestamptz not null,
  received_at timestamptz not null default now()
);

create index if not exists family_device_locations_v2_device_time_idx
on public.family_device_locations_v2(device_link_id, recorded_at desc);

alter table public.family_device_locations_v2 enable row level security;
drop policy if exists "Owners read linked device locations" on public.family_device_locations_v2;
create policy "Owners read linked device locations"
on public.family_device_locations_v2 for select to authenticated
using (
  exists (
    select 1 from public.family_device_links_v2 d
    join public.family_spaces s on s.id = d.family_space_id
    where d.id = family_device_locations_v2.device_link_id
      and s.owner_user_id = auth.uid()
      and d.revoked_at is null
  )
);
revoke all on public.family_device_locations_v2 from anon, authenticated;
grant select on public.family_device_locations_v2 to authenticated;

create or replace function public.record_device_location_v2(
  p_device_uuid uuid,
  p_device_secret text,
  p_latitude double precision,
  p_longitude double precision,
  p_accuracy_m double precision,
  p_recorded_at timestamptz,
  p_provider text
) returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_link_id uuid;
begin
  if p_latitude is null or p_latitude < -90 or p_latitude > 90
     or p_longitude is null or p_longitude < -180 or p_longitude > 180 then
    raise exception 'invalid coordinates';
  end if;
  if p_recorded_at is null or p_recorded_at > now() + interval '5 minutes' then
    raise exception 'invalid recorded_at';
  end if;

  select id into v_link_id
  from public.family_device_links_v2
  where device_uuid = p_device_uuid
    and device_secret_hash = encode(extensions.digest(coalesce(p_device_secret, ''), 'sha256'), 'hex')
    and revoked_at is null
  limit 1;

  if v_link_id is null then return false; end if;

  insert into public.family_device_locations_v2
    (device_link_id, latitude, longitude, accuracy_m, provider, recorded_at)
  values
    (v_link_id, p_latitude, p_longitude, p_accuracy_m, coalesce(nullif(p_provider,''),'unknown'), p_recorded_at);

  update public.family_device_links_v2 set last_seen_at = now() where id = v_link_id;
  return true;
end;
$$;

revoke all on function public.record_device_location_v2(uuid,text,double precision,double precision,double precision,timestamptz,text) from public, anon, authenticated;
grant execute on function public.record_device_location_v2(uuid,text,double precision,double precision,double precision,timestamptz,text) to anon, authenticated;
