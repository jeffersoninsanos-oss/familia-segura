-- Permite que cada usuário autenticado leia e gerencie somente seu próprio espaço familiar.
-- A API usa o JWT do usuário; nenhuma chave service_role é exposta ao navegador.
alter table public.family_spaces enable row level security;
grant select, insert, update on public.family_spaces to authenticated;

drop policy if exists "family_spaces_select_own" on public.family_spaces;
create policy "family_spaces_select_own"
  on public.family_spaces for select to authenticated
  using (owner_user_id = auth.uid());

drop policy if exists "family_spaces_insert_own" on public.family_spaces;
create policy "family_spaces_insert_own"
  on public.family_spaces for insert to authenticated
  with check (owner_user_id = auth.uid());

drop policy if exists "family_spaces_update_own" on public.family_spaces;
create policy "family_spaces_update_own"
  on public.family_spaces for update to authenticated
  using (owner_user_id = auth.uid())
  with check (owner_user_id = auth.uid());
