-- Sessões de câmera + microfone com aceite explícito no Android.
-- Esta migration cria somente o backend de autorização/sinalização.
-- Não inicia captura nem transmite mídia; WebRTC será integrado em etapa separada.

create table if not exists public.device_media_sessions_v2 (
  id uuid primary key default gen_random_uuid(),
  device_link_id uuid not null references public.family_device_links_v2(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','active','ended','expired')),
  requested_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '2 minutes'),
  approved_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  ended_by text check (ended_by in ('owner','device','system')),
  constraint media_session_expiry_check check (expires_at > requested_at)
);

create index if not exists device_media_sessions_v2_device_idx
  on public.device_media_sessions_v2(device_link_id, requested_at desc);
create index if not exists device_media_sessions_v2_pending_idx
  on public.device_media_sessions_v2(expires_at) where status = 'pending';

create table if not exists public.device_media_signals_v2 (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.device_media_sessions_v2(id) on delete cascade,
  sender text not null check (sender in ('owner','device')),
  signal_type text not null check (signal_type in ('offer','answer','ice','hangup')),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  constraint media_signal_payload_size check (octet_length(payload::text) <= 16000)
);
create index if not exists device_media_signals_v2_session_idx
  on public.device_media_signals_v2(session_id, id);

alter table public.device_media_sessions_v2 enable row level security;
alter table public.device_media_signals_v2 enable row level security;
revoke all on public.device_media_sessions_v2, public.device_media_signals_v2 from anon, authenticated;

-- O responsável autenticado solicita a sessão. O aparelho deve aceitar no próprio Android.
create or replace function public.request_device_media_session_v2(p_device_link_id uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare v_session uuid;
begin
  if auth.uid() is null then raise exception 'authentication_required'; end if;
  if not exists (
    select 1 from public.family_device_links_v2 d
    join public.family_spaces fs on fs.id = d.family_space_id
    where d.id = p_device_link_id and d.revoked_at is null and fs.owner_user_id = auth.uid()
  ) then raise exception 'device_not_available'; end if;

  update public.device_media_sessions_v2
  set status = 'expired', ended_at = now(), ended_by = 'system'
  where device_link_id = p_device_link_id and status = 'pending' and expires_at <= now();

  if exists (
    select 1 from public.device_media_sessions_v2
    where device_link_id = p_device_link_id and status in ('pending','approved','active')
      and expires_at > now()
  ) then raise exception 'media_session_already_open'; end if;

  insert into public.device_media_sessions_v2(device_link_id, requested_by)
  values (p_device_link_id, auth.uid()) returning id into v_session;
  return v_session;
end;
$$;

-- O Android consulta solicitações usando o segredo do vínculo; retorna somente pendentes.
create or replace function public.poll_device_media_requests_v2(p_device_uuid uuid, p_device_secret text)
returns table(session_id uuid, requested_at timestamptz, expires_at timestamptz)
language plpgsql security definer set search_path = public, extensions
as $$
begin
  if not exists (
    select 1 from public.family_device_links_v2 d
    where d.device_uuid = p_device_uuid and d.revoked_at is null
      and d.device_secret_hash = encode(extensions.digest(coalesce(p_device_secret,''), 'sha256'),'hex')
  ) then raise exception 'device_authentication_failed'; end if;

  update public.device_media_sessions_v2 s
  set status = 'expired', ended_at = now(), ended_by = 'system'
  where s.status = 'pending' and s.expires_at <= now()
    and s.device_link_id in (select d.id from public.family_device_links_v2 d where d.device_uuid = p_device_uuid);

  return query
  select s.id, s.requested_at, s.expires_at
  from public.device_media_sessions_v2 s
  join public.family_device_links_v2 d on d.id = s.device_link_id
  where d.device_uuid = p_device_uuid and d.revoked_at is null
    and s.status = 'pending' and s.expires_at > now()
  order by s.requested_at desc limit 1;
end;
$$;

-- A resposta só pode ser enviada pelo próprio aparelho pareado.
create or replace function public.respond_device_media_session_v2(
  p_session_id uuid, p_device_uuid uuid, p_device_secret text, p_approved boolean
)
returns text
language plpgsql security definer set search_path = public, extensions
as $$
declare v_status text;
begin
  if not exists (
    select 1 from public.device_media_sessions_v2 s
    join public.family_device_links_v2 d on d.id = s.device_link_id
    where s.id = p_session_id and d.device_uuid = p_device_uuid and d.revoked_at is null
      and d.device_secret_hash = encode(extensions.digest(coalesce(p_device_secret,''), 'sha256'),'hex')
  ) then raise exception 'device_authentication_failed'; end if;

  update public.device_media_sessions_v2
  set status = case when p_approved then 'approved' else 'rejected' end,
      approved_at = case when p_approved then now() else null end,
      ended_at = case when p_approved then null else now() end,
      ended_by = case when p_approved then null else 'device' end
  where id = p_session_id and status = 'pending' and expires_at > now()
  returning status into v_status;
  if v_status is null then raise exception 'session_not_pending_or_expired'; end if;
  return v_status;
end;
$$;

-- Encerramento pelo responsável autenticado.
create or replace function public.end_device_media_session_v2(p_session_id uuid)
returns boolean
language plpgsql security definer set search_path = public
as $$
begin
  update public.device_media_sessions_v2 s
  set status = 'ended', ended_at = now(), ended_by = 'owner'
  where s.id = p_session_id and s.status in ('pending','approved','active')
    and exists (
      select 1 from public.family_device_links_v2 d
      join public.family_spaces fs on fs.id = d.family_space_id
      where d.id = s.device_link_id and fs.owner_user_id = auth.uid()
    );
  return found;
end;
$$;

revoke all on function public.request_device_media_session_v2(uuid) from public, anon;
revoke all on function public.poll_device_media_requests_v2(uuid,text) from public;
revoke all on function public.respond_device_media_session_v2(uuid,uuid,text,boolean) from public;
revoke all on function public.end_device_media_session_v2(uuid) from public, anon;
grant execute on function public.request_device_media_session_v2(uuid) to authenticated;
grant execute on function public.poll_device_media_requests_v2(uuid,text) to anon, authenticated;
grant execute on function public.respond_device_media_session_v2(uuid,uuid,text,boolean) to anon, authenticated;
grant execute on function public.end_device_media_session_v2(uuid) to authenticated;
