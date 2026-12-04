# Família Segura

Painel PWA demonstrativo para segurança familiar, com consentimento explícito.

## Acesso

- Produção: https://familia-segura-jeffersoninsanos-4487.vercel.app
- Repositório: https://github.com/jeffersoninsanos-oss/familia-segura

## Estado atual

A interface está publicada na Vercel e foi verificada em uma sessão de navegador móvel. O projeto ainda é um protótipo: não existe autenticação de produção, banco de dados conectado, vínculo real entre aparelhos, coleta de GPS, notificações reais ou aplicativo Android nativo.

Os dados exibidos são demonstrativos e estão identificados como fictícios. O código de vínculo mostrado na interface é ilustrativo e não deve ser usado como credencial.

## Desenvolvimento

Consulte `package.json` para os comandos disponíveis:

- `bun install`
- `bun run dev`
- `bun run build`
- `bun run test`

## Próximas entregas

Consulte [docs/STATUS-DAS-ETAPAS.md](docs/STATUS-DAS-ETAPAS.md) para o plano das cinco etapas, dependências e critérios de conclusão.

## Princípios de segurança

- Compartilhamento de localização somente com consentimento explícito e indicador visível.
- Sem captura oculta de câmera ou microfone, leitura secreta de mensagens ou gravação escondida.
- Permissões solicitadas no próprio Android e revogáveis pela pessoa usuária.
- Não desativar o Google Play Protect; distribuir app nativo assinado e por canal confiável.
- Nunca colocar chaves privadas ou segredos no frontend ou no repositório.
