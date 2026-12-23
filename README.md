# Família Segura

Painel PWA para segurança familiar, com consentimento explícito.

## Acesso
- Painel: https://familia-segura-jeffersoninsanos-4487.vercel.app
- Repositório: https://github.com/jeffersoninsanos-oss/familia-segura

## Estado atual
O módulo Android inclui pré-visualização local da câmera e medidor de nível do microfone. Ambos são iniciados manualmente e encerrados quando o app sai de primeiro plano.

**Esta versão ainda não transmite áudio/vídeo pela internet, não grava e não coleta dados remotamente.** O banco Supabase do projeto Lovable foi habilitado e a arquitetura de acesso remoto está em preparação, mas a autenticação, o pareamento real e a conexão WebRTC ainda não estão validados nesta branch do GitHub nem em produção.

O acesso futuro ao painel usará uma senha exclusiva do Família Segura (sem e-mail), diferente da senha/PIN de desbloqueio do Android. Segredos não devem ser adicionados ao repositório. Consulte [docs/ACESSO-REMOTO.md](docs/ACESSO-REMOTO.md) para o estado e as etapas restantes.

## Aplicativo Android
O módulo nativo está em `android/`. Alterações nesse diretório disparam o workflow **Build Android APK**. Após a conclusão, baixe o artefato `familia-segura-debug-apk` em GitHub → Actions. Consulte [android/README.md](android/README.md) para instalar sem cabo USB.

## Desenvolvimento
- `bun install`
- `bun run dev`
- `bun run build`
- `bun run test`

## Princípios de segurança
- Câmera e microfone somente com autorização explícita e indicadores visíveis.
- Sem captura oculta, ativação encoberta ou gravação escondida.
- Permissões solicitadas no Android e revogáveis pela pessoa usuária.
- Não desativar o Google Play Protect.
- Nunca colocar chaves privadas ou segredos no frontend ou no repositório.
