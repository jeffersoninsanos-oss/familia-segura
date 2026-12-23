# Acesso remoto — estado e requisitos

## Decisões aprovadas
- A entrada do painel será feita com **uma senha exclusiva do Família Segura**, sem campo de e-mail.
- Essa senha não será o PIN, padrão ou senha de desbloqueio do Android.
- A senha em texto puro nunca será gravada no banco, no GitHub ou no frontend.
- O acesso deve usar HTTPS, sessão curta em cookie HttpOnly, Secure e SameSite, verificação no servidor e encerramento de sessão.
- O Android precisa mostrar o pedido e exigir aprovação explícita para câmera e microfone. Os indicadores do sistema e uma notificação visível durante o uso devem ser preservados.

## Identificador do responsável
- Nome de usuário escolhido para o painel: `adm_jeh`.
- A senha será definida posteriormente como segredo no ambiente seguro de hospedagem; não registrar senha ou hash neste repositório.
- A senha informada no chat não será utilizada. Definir uma nova senha diretamente no gerenciador seguro de segredos antes de habilitar o login.

## Infraestrutura
- O banco Supabase do projeto Lovable **Família Segura** foi habilitado.
- O segredo de sessão SESSION_SECRET foi gerado no ambiente do projeto Lovable.
- A senha do responsável ainda não foi definida. O hash correspondente deve ser salvo somente como segredo do ambiente, nunca neste repositório.
- A configuração feita no ambiente Lovable ainda não foi sincronizada nem validada nesta branch do GitHub. Não considerar autenticação ou painel remoto em produção até concluir essa sincronização e os testes.

## Etapas técnicas restantes
1. Concluir e testar autenticação de responsável com hash PBKDF2, sessão curta e proteção CSRF.
2. Adicionar limitação de tentativas de senha e bloqueio temporário. A estratégia de bloqueio entre instâncias precisa ser confirmada.
3. Concluir pareamento criptográfico do Galaxy J6+ e aprovação no próprio Android.
4. Implementar sinalização WebRTC com mensagens temporárias, ICE e infraestrutura STUN/TURN.
5. Implementar o cliente WebRTC nativo Android, com permissões e serviço em primeiro plano com notificação visível.
6. Testar conexão entre redes diferentes, revogação, encerramento e reconexão.

## Estado funcional atual
- O APK atual mostra a prévia local da câmera e mede o nível do microfone quando a pessoa inicia esses recursos no aplicativo.
- Não existe transmissão de câmera ou áudio pela internet.
- Uma solicitação salva no painel, por si só, não chega ao Android enquanto o pareamento e o canal de comunicação não estiverem prontos.
- Não afirmar que um aparelho está online, que a câmera está ativa ou que existe uma sessão real sem confirmação do próprio dispositivo.

## Segurança
- Não implementar captura oculta, ativação encoberta, ocultação de indicadores, bypass de permissões ou uso da senha de desbloqueio do celular para autenticar no painel.
- Não armazenar gravações ou mídia no Supabase. O banco deve guardar apenas estado, consentimentos e mensagens efêmeras de sinalização.
- Não publicar SESSION_SECRET, OWNER_PASSWORD_HASH, service-role key, tokens ou credenciais em arquivos versionados.

## Primeiro acesso e troca obrigatória de senha
- Usuário fixo do responsável: `adm_jeh`.
- O primeiro acesso deve aceitar uma senha provisória configurada fora do repositório e exigir troca imediata antes de liberar o painel.
- A troca deve exigir confirmação da nova senha, validar comprimento e força mínimos, armazenar somente hash forte com salt e invalidar a senha provisória imediatamente.
- A senha provisória compartilhada em conversa não deve ser reutilizada; configurar uma nova senha provisória em segredo seguro do ambiente.
- Após a troca, autenticações futuras devem aceitar somente a senha nova. Nunca registrar senha, hash, cookie ou token no GitHub/logs.
