-- A janela de dois minutos vale apenas para o aceite inicial.
-- Depois que o aparelho aprova localmente, a sessão não expira pelo relógio:
-- ela termina por ação explícita, perda de conexão tratada pelo WebRTC ou revogação.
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
      expires_at = case when p_approved then 'infinity'::timestamptz else expires_at end,
      ended_at = case when p_approved then null else now() end,
      ended_by = case when p_approved then null else 'device' end
  where id = p_session_id and status = 'pending' and expires_at > now()
  returning status into v_status;
  if v_status is null then raise exception 'session_not_pending_or_expired'; end if;
  return v_status;
end;
$$;

revoke all on function public.respond_device_media_session_v2(uuid,uuid,text,boolean) from public;
grant execute on function public.respond_device_media_session_v2(uuid,uuid,text,boolean) to anon, authenticated;
