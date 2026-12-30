-- Disambiguate the OUT parameter linked_at from the table column in RETURNING clauses.
-- Keeps the revoked-device reactivation behavior and rotates the device secret.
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
  v_existing public.family_device_links_v2%rowtype;
  v_secret text;
  v_link_id uuid;
  v_linked_at timestamptz;
  v_count integer;
begin
  if p_pairing_code is null or p_device_uuid is null then
    raise exception 'invalid_pairing_request';
  end if;
  if char_length(trim(p_device_label)) not between 1 and 80 then
    raise exception 'invalid_device_label';
  end if;

  select * into v_invite
  from public.device_pairing_invites_v2 i
  where i.code_hash = encode(extensions.digest(upper(trim(p_pairing_code)), 'sha256'), 'hex')
    and i.consumed_at is null and i.expires_at > now()
  for update;
  if not found then raise exception 'invalid_or_expired_code'; end if;

  select d.* into v_existing
  from public.family_device_links_v2 d
  where d.device_uuid = p_device_uuid
  for update;

  if found and v_existing.revoked_at is null then
    raise exception 'device_already_linked';
  end if;

  select count(*) into v_count
  from public.family_device_links_v2 d
  where d.family_space_id = v_invite.family_space_id and d.revoked_at is null
    and (v_existing.id is null or d.id <> v_existing.id);
  if v_count >= 2 then raise exception 'device_limit_reached'; end if;

  v_secret := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  if v_existing.id is not null then
    update public.family_device_links_v2 as d
    set family_space_id = v_invite.family_space_id,
        device_label = trim(p_device_label),
        platform = coalesce(nullif(trim(p_platform), ''), 'android'),
        linked_at = now(),
        last_seen_at = null,
        revoked_at = null,
        device_secret_hash = encode(extensions.digest(v_secret, 'sha256'), 'hex')
    where d.id = v_existing.id
    returning d.id, d.linked_at into v_link_id, v_linked_at;
  else
    insert into public.family_device_links_v2(
      family_space_id, device_uuid, device_label, platform, device_secret_hash
    ) values (
      v_invite.family_space_id, p_device_uuid, trim(p_device_label),
      coalesce(nullif(trim(p_platform), ''), 'android'),
      encode(extensions.digest(v_secret, 'sha256'), 'hex')
    ) returning family_device_links_v2.id, family_device_links_v2.linked_at
      into v_link_id, v_linked_at;
  end if;

  update public.device_pairing_invites_v2 as i
  set consumed_at = now()
  where i.id = v_invite.id;

  return query select v_link_id, v_secret, v_linked_at;
end;
$$;
