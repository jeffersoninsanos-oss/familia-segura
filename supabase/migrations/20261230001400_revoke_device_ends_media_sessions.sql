-- Revogar um vínculo também encerra qualquer sessão de mídia ainda aberta.
-- O histórico de vínculo e de localização permanece preservado; o segredo do aparelho é invalidado.
create or replace function public.revoke_family_device_v2(p_device_link_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_revoked_id uuid;
begin
  update public.family_device_links_v2 d
  set revoked_at = coalesce(d.revoked_at, now()),
      device_secret_hash = ''
  where d.id = p_device_link_id
    and d.revoked_at is null
    and exists (
      select 1 from public.family_spaces fs
      where fs.id = d.family_space_id and fs.owner_user_id = auth.uid()
    )
  returning d.id into v_revoked_id;

  if v_revoked_id is null then
    return false;
  end if;

  update public.device_media_sessions_v2 s
  set status = 'ended',
      ended_at = coalesce(s.ended_at, now()),
      ended_by = 'system'
  where s.device_link_id = v_revoked_id
    and s.status in ('pending', 'approved', 'active');

  return true;
end;
$$;

revoke all on function public.revoke_family_device_v2(uuid) from public, anon;
grant execute on function public.revoke_family_device_v2(uuid) to authenticated;
