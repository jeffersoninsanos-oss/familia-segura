-- Família Segura: vínculo entre conta autenticada e espaço familiar.
-- Compatível com o esquema legado já confirmado no projeto Supabase.
-- Não remove nem recria tabelas e preserva famílias existentes (owner_user_id fica NULL
-- até que sejam vinculadas por fluxo administrativo/seguro).

alter table public.family_spaces
  add column if not exists owner_user_id uuid
  references auth.users(id) on delete cascade;

create unique index if not exists family_spaces_owner_user_id_uidx
  on public.family_spaces(owner_user_id)
  where owner_user_id is not null;

comment on column public.family_spaces.owner_user_id is
  'Conta Supabase Auth responsável pelo espaço familiar. NULL indica registro legado ainda não vinculado.';

-- Mantém acesso exclusivamente pelo backend confiável até existirem políticas
-- RLS específicas e testes de isolamento entre famílias.
alter table public.family_spaces enable row level security;
revoke all on public.family_spaces from anon, authenticated;
