# Supabase — Família Segura

## Migração inicial de pareamento

Arquivo: `supabase/migrations/20261228000100_family_pairing_base.sql`

A migration cria as tabelas de famílias, aparelhos, convites de uso único, consentimentos, localização e sessões de câmera/microfone. RLS fica ativado e o acesso direto dos papéis `anon` e `authenticated` é revogado.

### Aplicação

1. Abra o projeto correto no Supabase: `cjgtrofbkgkzowjwvjix`.
2. Entre em **SQL Editor** e crie uma nova consulta.
3. Copie e execute o conteúdo integral do arquivo da migration.
4. Confira em **Table Editor** se as seis tabelas foram criadas.

### Importante

- Esta etapa prepara somente o esquema; não cria ainda vínculo funcional nem transmite localização, áudio ou vídeo.
- Não adicione políticas públicas permissivas para “fazer funcionar”.
- O fluxo de convite precisa ser implementado em Edge Functions ou backend confiável, com token aleatório de uso único, validade curta, hash armazenado e confirmação explícita no Galaxy.
- A chave `service_role`/secret deve ficar somente em secrets do backend. Nunca no APK, frontend ou GitHub.
- Câmera e microfone devem exigir aprovação visível no Android e notificação persistente quando aplicável.
