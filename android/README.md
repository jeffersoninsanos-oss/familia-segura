# Aplicativo Android — Família Segura

Este módulo é o primeiro scaffold nativo do Família Segura, compatível com Android 10 (API 29) ou superior.

## Gerar APK sem cabo USB

Cada push que alterar `android/**` inicia o workflow **Build Android APK** em GitHub Actions. Também é possível iniciar manualmente em Actions → Build Android APK → Run workflow.

Quando a execução terminar:
1. Abra a execução concluída em GitHub → Actions.
2. Na seção Artifacts, baixe `familia-segura-debug-apk`.
3. Extraia o ZIP e transfira/abra `app-debug.apk` no próprio Android.
4. Confirme a instalação. O Android poderá pedir autorização para instalar apps desta fonte.

## Estado e limites deste protótipo

- Inclui tela nativa e solicita permissões de câmera, microfone e localização somente após toque explícito.
- Ainda não implementa transmissão, gravação, localização contínua, login, associação de conta ou backend.
- Não captura áudio/vídeo ocultamente e não contorna indicadores ou restrições do Android.
- Câmera e microfone são recursos sensíveis: qualquer função futura deverá ser iniciada pelo usuário do aparelho, com indicação visível e controles para encerrar.
- O APK de CI é de depuração, não é uma versão assinada para distribuição pública. Para distribuição estável será necessária chave de assinatura protegida fora do repositório.

O primeiro alvo de teste é o Samsung Galaxy J6+ (SM-J610G), Android 10.
