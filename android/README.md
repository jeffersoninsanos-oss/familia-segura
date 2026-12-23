# Aplicativo Android — Família Segura

Módulo nativo para Android 10 (API 29) ou superior. Alvo inicial: Samsung Galaxy J6+ (SM-J610G).

## Recursos nesta versão
- Pré-visualização da câmera traseira ao vivo, exibida somente na tela do próprio aparelho.
- Medidor do nível do microfone em tempo real (dBFS); não reproduz, grava ou envia áudio.
- Permissões de câmera e microfone solicitadas no momento de iniciar cada recurso.
- Recursos encerrados automaticamente quando o app sai de primeiro plano.

## Limite importante
Esta versão **não transmite** vídeo ou áudio ao painel web. O painel ainda não possui autenticação de produção, vínculo seguro entre dispositivos, serviço de sinalização WebRTC nem infraestrutura de mídia (STUN/TURN). Não há como produzir uma transmissão remota funcional apenas alterando o APK. Essa etapa exige backend, autenticação, pareamento explícito e testes de conectividade. Não há captura oculta nem contorno de indicadores ou permissões do Android.

## Gerar APK sem cabo USB
Cada push que alterar `android/**` inicia o workflow **Build Android APK** em GitHub Actions. Também é possível iniciar manualmente em Actions → Build Android APK → Run workflow.

Quando a execução terminar:
1. Abra a execução concluída em GitHub → Actions.
2. Na seção Artifacts, baixe `familia-segura-debug-apk`.
3. Extraia o ZIP e transfira/abra `app-debug.apk` no Android.
4. Confirme a instalação. O Android poderá pedir autorização para instalar apps desta fonte.

O artefato de CI é um APK debug, não assinado para distribuição pública estável.
