-- Idempotent location delivery: retries use the same client_point_id.
alter table public.family_device_locations_v2
  add column if not exists client_point_id uuid;

create unique index if not exists family_device_locations_v2_client_point_uidx
  on public.family_device_locations_v2 (device_link_id, client_point_id)
  where client_point_id is not null;

drop function if exists public.record_device_location_v2(
  uuid, text, double precision, double precision, double precision, timestamptz, text
);

create or replace function public.record_device_location_v2(
  p_client_point_id uuid,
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
  if p_client_point_id is null or p_device_uuid is null
     or p_device_secret is null or length(p_device_secret) < 20
     or p_latitude is null or p_longitude is null
     or p_latitude < -90 or p_latitude > 90
     or p_longitude < -180 or p_longitude > 180
     or p_recorded_at is null
     or p_recorded_at > now() + interval '5 minutes' then
    return false;
  end if;

  select id into v_link_id
  from public.family_device_links_v2
  where device_uuid = p_device_uuid
    and device_secret_hash = encode(extensions.digest(p_device_secret, 'sha256'), 'hex')
    and revoked_at is null
  limit 1;

  if v_link_id is null then return false; end if;

  insert into public.family_device_locations_v2
    (device_link_id, latitude, longitude, accuracy_m, provider, recorded_at, client_point_id)
  values
    (v_link_id, p_latitude, p_longitude, p_accuracy_m,
     coalesce(nullif(p_provider, ''), 'unknown'), p_recorded_at, p_client_point_id)
  on conflict (device_link_id, client_point_id)
    where client_point_id is not null
    do nothing;

  update public.family_device_links_v2
  set last_seen_at = now()
  where id = v_link_id;

  return true;
end;
$$;

revoke all on function public.record_device_location_v2(
  uuid, uuid, text, double precision, double precision, double precision, timestamptz, text
) from public, anon, authenticated;
grant execute on function public.record_device_location_v2(
  uuid, uuid, text, double precision, double precision, double precision, timestamptz, text
) to anon, authenticated, service_role;
