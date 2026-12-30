-- Controles e sinalização WebRTC autenticados para sessões aprovadas.
-- Payloads são SDP/ICE, nunca mídia. A mídia trafega por WebRTC.

create or replace function public.list_device_media_sessions_v2(p_device_link_id uuid)
returns table(session_id uuid, status text, requested_at timestamptz, expires_at timestamptz, approved_at timestamptz, started_at timestamptz, ended_at timestamptz)
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.family_device_links_v2 d
    join public.family_spaces fs on fs.id=d.family_space_id
    where d.id=p_device_link_id and fs.owner_user_id=auth.uid()
  ) then raise exception 'device_not_available'; end if;

  update public.device_media_sessions_v2 s
  set status='expired', ended_at=now(), ended_by='system'
  where s.device_link_id=p_device_link_id and s.status in ('pending','approved')
    and s.expires_at<=now();

  return query select s.id,s.status,s.requested_at,s.expires_at,s.approved_at,s.started_at,s.ended_at
  from public.device_media_sessions_v2 s where s.device_link_id=p_device_link_id
  order by s.requested_at desc limit 20;
end;
$$;

create or replace function public.set_device_media_session_state_v2(
  p_session_id uuid, p_device_uuid uuid, p_device_secret text, p_state text
)
returns text
language plpgsql security definer set search_path = public, extensions
as $$
declare v_status text;
begin
  if p_state not in ('active','ended') then raise exception 'invalid_session_state'; end if;
  if not exists (
    select 1 from public.device_media_sessions_v2 s
    join public.family_device_links_v2 d on d.id=s.device_link_id
    where s.id=p_session_id and d.device_uuid=p_device_uuid and d.revoked_at is null
      and d.device_secret_hash=encode(extensions.digest(coalesce(p_device_secret,''),'sha256'),'hex')
  ) then raise exception 'device_authentication_failed'; end if;

  update public.device_media_sessions_v2
  set status=p_state,
      started_at=case when p_state='active' then coalesce(started_at,now()) else started_at end,
      ended_at=case when p_state='ended' then now() else ended_at end,
      ended_by=case when p_state='ended' then 'device' else ended_by end
  where id=p_session_id
    and ((p_state='active' and status='approved' and expires_at>now())
      or (p_state='ended' and status in ('approved','active')))
  returning status into v_status;
  if v_status is null then raise exception 'invalid_session_transition'; end if;
  return v_status;
end;
$$;

create or replace function public.write_device_media_signal_v2(
  p_session_id uuid, p_sender text, p_signal_type text, p_payload jsonb,
  p_device_uuid uuid default null, p_device_secret text default null
)
returns bigint
language plpgsql security definer set search_path = public, extensions
as $$
declare v_signal_id bigint; v_session public.device_media_sessions_v2%rowtype;
begin
  select * into v_session from public.device_media_sessions_v2 where id=p_session_id;
  if not found or v_session.status not in ('approved','active') or v_session.expires_at<=now()
    then raise exception 'session_not_active'; end if;
  if p_signal_type not in ('offer','answer','ice','hangup') then raise exception 'invalid_signal_type'; end if;
  if p_payload is null or octet_length(p_payload::text)>16000 then raise exception 'invalid_signal_payload'; end if;

  if p_sender='owner' then
    if auth.uid() is null or not exists (
      select 1 from public.family_device_links_v2 d
      join public.family_spaces fs on fs.id=d.family_space_id
      where d.id=v_session.device_link_id and fs.owner_user_id=auth.uid()
    ) then raise exception 'owner_authentication_failed'; end if;
  elsif p_sender='device' then
    if p_device_uuid is null or not exists (
      select 1 from public.family_device_links_v2 d
      where d.id=v_session.device_link_id and d.device_uuid=p_device_uuid and d.revoked_at is null
        and d.device_secret_hash=encode(extensions.digest(coalesce(p_device_secret,''),'sha256'),'hex')
    ) then raise exception 'device_authentication_failed'; end if;
  else raise exception 'invalid_signal_sender'; end if;

  insert into public.device_media_signals_v2(session_id,sender,signal_type,payload)
  values(p_session_id,p_sender,p_signal_type,p_payload) returning id into v_signal_id;
  return v_signal_id;
end;
$$;

create or replace function public.read_device_media_signals_v2(
  p_session_id uuid, p_after_id bigint default 0,
  p_device_uuid uuid default null, p_device_secret text default null
)
returns table(signal_id bigint,sender text,signal_type text,payload jsonb,created_at timestamptz)
language plpgsql security definer set search_path = public, extensions
as $$
declare v_session public.device_media_sessions_v2%rowtype; v_owner boolean := false; v_device boolean := false;
begin
  select * into v_session from public.device_media_sessions_v2 where id=p_session_id;
  if not found then raise exception 'session_not_found'; end if;

  if auth.uid() is not null then
    select exists(select 1 from public.family_device_links_v2 d
      join public.family_spaces fs on fs.id=d.family_space_id
      where d.id=v_session.device_link_id and fs.owner_user_id=auth.uid()) into v_owner;
  end if;
  if p_device_uuid is not null then
    select exists(select 1 from public.family_device_links_v2 d
      where d.id=v_session.device_link_id and d.device_uuid=p_device_uuid and d.revoked_at is null
        and d.device_secret_hash=encode(extensions.digest(coalesce(p_device_secret,''),'sha256'),'hex')) into v_device;
  end if;
  if not v_owner and not v_device then raise exception 'signal_read_forbidden'; end if;

  return query select g.id,g.sender,g.signal_type,g.payload,g.created_at
  from public.device_media_signals_v2 g
  where g.session_id=p_session_id and g.id>coalesce(p_after_id,0)
  order by g.id asc limit 100;
end;
$$;

revoke all on function public.list_device_media_sessions_v2(uuid) from public,anon;
revoke all on function public.set_device_media_session_state_v2(uuid,uuid,text,text) from public;
revoke all on function public.write_device_media_signal_v2(uuid,text,text,jsonb,uuid,text) from public;
revoke all on function public.read_device_media_signals_v2(uuid,bigint,uuid,text) from public;
grant execute on function public.list_device_media_sessions_v2(uuid) to authenticated;
grant execute on function public.set_device_media_session_state_v2(uuid,uuid,text,text) to anon,authenticated;
grant execute on function public.write_device_media_signal_v2(uuid,text,text,jsonb,uuid,text) to anon,authenticated;
grant execute on function public.read_device_media_signals_v2(uuid,bigint,uuid,text) to anon,authenticated;
