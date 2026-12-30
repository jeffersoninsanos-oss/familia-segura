# Pareamento seguro — base técnica v2

## O que esta etapa prepara
- Convites aleatórios de uso único, com validade de 10 minutos.
- Código armazenado somente como hash SHA-256 no banco.
- Limite de dois aparelhos ativos por espaço familiar.
- Identificador persistente do aparelho e segredo próprio emitido uma única vez no pareamento.
- Heartbeat autenticado por segredo para registrar última comunicação.
- Revogação pelo responsável; revogar invalida o segredo do aparelho.
- RLS e funções RPC com permissões mínimas.

## RPCs adicionadas
- `create_device_pairing_invite_v2(p_family_space_id)`: somente responsável autenticado que seja dono do espaço familiar.
- `redeem_device_pairing_invite_v2(p_pairing_code, p_device_uuid, p_device_label, p_platform)`: resgata um convite válido e retorna o segredo do dispositivo uma única vez.
- `device_pairing_heartbeat_v2(p_device_uuid, p_device_secret)`: atualiza `last_seen_at` somente com segredo válido.
- `revoke_family_device_v2(p_device_link_id)`: revogação pelo responsável.

## Ordem prevista do fluxo
1. O painel autenticado solicita um convite ao RPC de criação.
2. O responsável abre o app no Android, confere o nome do aparelho e digita/escaneia o código.
3. O Android apresenta uma tela de confirmação explícita antes de enviar o resgate.
4. O Android guarda o segredo em armazenamento privado do app e envia heartbeat periódico enquanto houver conectividade.
5. O painel lista o aparelho e a última comunicação; o responsável pode revogar o vínculo.

## Limites desta etapa
Esta migração cria a base de dados e as funções de pareamento, mas não liga câmera, microfone, GPS ou outros sensores. Não implementa transmissão de mídia, WebRTC, STUN/TURN nem comandos remotos. O Android ainda precisa receber a tela de pareamento, chamada HTTPS, armazenamento seguro do segredo e tratamento de revogação. O painel ainda precisa chamar os RPCs e exibir os dispositivos reais.

## Aplicação
Revisar e aplicar o arquivo SQL no projeto Supabase antes de ativar chamadas no app. Não colocar `service_role` em aplicativo Android ou frontend. Usar somente a chave publishable/anon no cliente; segredo de dispositivo deve permanecer privado no armazenamento do app.
