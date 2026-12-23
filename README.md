# Família Segura

Painel PWA demonstrativo para segurança familiar, com consentimento explícito.

## Acesso
- Produção: https://familia-segura-jeffersoninsanos-4487.vercel.app
- Repositório: https://github.com/jeffersoninsanos-oss/familia-segura

## Estado atual
A interface web permanece demonstrativa: ainda não existe autenticação de produção, banco conectado ou vínculo real entre aparelhos. O aplicativo Android inclui pré-visualização local da câmera e medidor de nível do microfone, ambos iniciados manualmente e encerrados quando o app sai de primeiro plano.

**Esta versão não transmite áudio/vídeo ao painel web, não grava e não coleta dados remotamente.** A transmissão remota exigirá backend autenticado, pareamento entre dispositivos, sinalização WebRTC e infraestrutura de mídia (STUN/TURN), além de testes reais.

## Aplicativo Android
O módulo nativo está em `android/`. Cada alteração nesse diretório dispara o workflow **Build Android APK**. Após a conclusão, baixe o artefato `familia-segura-debug-apk` na execução em GitHub → Actions. Consulte [android/README.md](android/README.md) para instalar sem cabo USB.

## Desenvolvimento
- `bun install`
- `bun run dev`
- `bun run build`
- `bun run test`

## Princípios de segurança
- Compartilhamento de localização somente com consentimento explícito e indicador visível.
- Sem captura oculta de câmera ou microfone, leitura secreta de mensagens ou gravação escondida.
- Permissões solicitadas no próprio Android e revogáveis pela pessoa usuária.
- Não desativar o Google Play Protect; distribuir app nativo assinado e por canal confiável.
- Nunca colocar chaves privadas ou segredos no frontend ou no repositório.
