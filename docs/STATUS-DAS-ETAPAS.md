# Família Segura — status das cinco etapas

Atualizado em 04/12/2026.

## Resumo executivo

O painel web está publicado e abre sem login da Vercel em produção. A compilação Vercel terminou com estado `READY`, e uma verificação móvel confirmou a renderização do painel. Isso valida a publicação da interface, não as integrações reais com aparelhos.

## Etapa 1 — Fundação

**Estado: interface inicial publicada; fundação de produção pendente.**

Já existe:
- Identidade visual e painel responsivo PWA.
- Rotas de visão geral, login, dispositivos, vínculo, mapa, alertas e privacidade.
- Dois espaços de aparelho, com Galaxy J6+ (Android 10) como primeiro dispositivo de teste.
- Manifesto PWA e ícone SVG.

Pendente:
- Autenticação real do responsável.
- Banco de dados e políticas de acesso.
- Pareamento seguro com códigos de uso único, expiração e confirmação nos dois aparelhos.
- Definir o segundo modelo Android.

## Etapa 2 — Localização

**Estado: planejada; não coleta dados.**

Pendente:
- Aplicativo Android nativo com permissão de localização concedida pela pessoa usuária.
- Serviço de localização em primeiro plano quando apropriado, indicação persistente e controles para pausar/revogar.
- Envio autenticado ao backend, mapa com coordenadas reais, histórico com retenção mínima e exclusão.
- Geocercas e alertas após vínculo e autorização.

O mapa atual é ilustrativo e não representa coordenadas reais.

## Etapa 3 — Controle parental

**Estado: planejada; sem controle real dos aparelhos.**

Pendente:
- Relatórios de tempo de tela via APIs e permissões Android aplicáveis.
- Regras familiares transparentes e configuráveis.
- Avaliar limitações por versão do Android e fabricante antes de prometer bloqueio de apps.
- Não coletar mensagens, senhas ou conteúdo privado.

## Etapa 4 — Segurança

**Estado: princípios de privacidade apresentados; integrações pendentes.**

Pendente:
- Notificações reais e preferências de alerta.
- Estado de bateria/conectividade reportado pelo app nativo após consentimento.
- Gestão de sessões, revogação de dispositivos, logs de auditoria e proteção contra acesso indevido.
- Política de privacidade e prazos de retenção alinhados ao funcionamento real.

Não serão implementados câmera/microfone ocultos, gravação secreta ou instalação furtiva.

## Etapa 5 — Testes e publicação

**Estado: painel web publicado; testes em aparelhos e app nativo pendentes.**

Concluído:
- Build de produção na Vercel: `READY`.
- Verificação do painel em viewport móvel.
- Proteção SSO da Vercel ajustada para manter previews protegidos e permitir acesso público à produção.

Pendente:
- Testes automatizados e de navegação em todos os fluxos.
- Teste real no Galaxy J6+ Android 10.
- Identificar e testar o segundo Android.
- Implementar, assinar e distribuir o aplicativo nativo.
- Testar pareamento, permissões, pausa, revogação, sincronização e notificações.
- Configurar monitoramento e backups do backend.

## Dependências para avançar com integrações reais

1. Projeto Supabase (ou backend equivalente) criado e URL/chave pública configuradas como variáveis de ambiente; chave service-role somente no servidor.
2. Modelo e versão Android do segundo celular.
3. Definição de quem usa cada aparelho e confirmação de consentimento nos dois.
4. Aplicativo Android nativo Kotlin, separado do painel PWA.

## Critério de conclusão

Nenhuma função será marcada como ativa até que tenha sido implementada, testada em aparelho real e validada com permissões concedidas. Dados demonstrativos permanecerão claramente identificados até essa validação.
