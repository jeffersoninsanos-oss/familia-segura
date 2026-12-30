# Aplicativo Android — Família Segura

Módulo nativo para Android 10 (API 29) ou superior. Aparelho de teste inicial: Samsung Galaxy J6+ (SM-J610G).

## Recursos implementados nesta branch

- Login do responsável no Supabase e pareamento do aparelho por convite de uso único.
- Heartbeat e envio de estado básico do aparelho.
- Compartilhamento de localização com permissão explícita, serviço em primeiro plano e fila local para sincronizar pontos quando a internet voltar.
- Solicitação de câmera e microfone iniciada pelo painel e apresentada no Android enquanto o app está aberto.
- O aparelho pode aceitar ou recusar a solicitação.
- Controles locais para ativar/desativar câmera e microfone, além de notificação persistente com ação para parar tudo.
- Infraestrutura de backend para armazenar sinais de negociação WebRTC (SDP/ICE) e endpoint de credenciais ICE no servidor.
- Implementação inicial de publicação WebRTC nativa no Android após aceite e permissões, com câmera/microfone e sinalização autenticada via Supabase.
- Painel web com receptor WebRTC e gravação local opcional no computador, iniciada e encerrada manualmente.

## Limite atual — transmissão remota

**A transmissão WebRTC foi implementada no código, mas ainda não está validada em aparelho físico.** A negociação usa as funções de sinalização do Supabase e as credenciais ICE são entregues ao Android pela oferta, sem embutir a chave Metered no APK. A conexão pode falhar por incompatibilidade do aparelho, rede, permissões, configuração de servidor ou detalhes de integração. Não declare o recurso operacional até testar Samsung ↔ navegador em Wi-Fi e dados móveis.

A câmera e o microfone locais não devem ser tratados como transmissão remota. A gravação é opcional no painel web: só começa quando o responsável clica no botão, exibe indicador de gravação e gera um arquivo WebM no computador ao parar. Não há gravação automática nem gravação no Android. Não existe captura oculta nem contorno das permissões ou indicadores do Android.

## Segurança e consentimento

- O painel apenas solicita a sessão; o Samsung precisa aceitar no próprio aparelho.
- Permissões Android de câmera e microfone continuam obrigatórias.
- O uso de sensores deve permanecer indicado por notificação visível e pode ser encerrado no próprio aparelho.
- Não compartilhar credenciais privadas do Metered no APK ou no navegador. A chave de API deve permanecer como variável de ambiente de servidor.
- Testar sempre em Preview e em aparelho físico antes de qualquer publicação de produção.

## Gerar APK sem cabo USB

Cada push que alterar `android/**` inicia o workflow **Build Android APK** em GitHub Actions.

1. Abra GitHub → Actions → Build Android APK.
2. Aguarde a execução terminar com sucesso.
3. Na seção Artifacts, baixe `familia-segura-debug-apk`.
4. Extraia o ZIP e transfira/abra `app-debug.apk` no Android.
5. Confirme a instalação. O Android poderá pedir autorização para instalar apps desta fonte.

O artefato de CI é um APK debug, não assinado para distribuição pública estável.
