# Família Segura

Painel PWA demonstrativo para segurança familiar, com consentimento explícito.

## Acesso

- Produção: https://familia-segura-jeffersoninsanos-4487.vercel.app
- Repositório: https://github.com/jeffersoninsanos-oss/familia-segura

## Estado atual

A interface está publicada na Vercel e foi verificada em uma sessão de navegador móvel. O painel web continua sendo um protótipo demonstrativo: ainda não existe autenticação de produção, banco conectado ou vínculo real entre aparelhos. Foi adicionada a estrutura inicial do aplicativo Android nativo e uma automação para compilar um APK de teste pelo GitHub Actions. Isso ainda não equivale a um sistema de monitoramento completo.

Os dados exibidos são demonstrativos e estão identificados como fictícios. O código de vínculo mostrado na interface é ilustrativo e não deve ser usado como credencial.

## Aplicativo Android e instalador\n\nO módulo nativo está em `android/`. Cada alteração nesse diretório dispara o workflow **Build Android APK**. Após a conclusão, baixe o artefato `familia-segura-debug-apk` na execução em GitHub → Actions. Consulte [android/README.md](android/README.md) para instalar sem cabo USB. O APK atual é apenas um protótipo de permissões explícitas; não transmite câmera/microfone nem coleta dados remotamente.\n\n## Desenvolvimento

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
