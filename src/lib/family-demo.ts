export const DEVICE_LIMIT = 2;
export const DEMO_PAIRING_CODE = "DEMO-0000";
export const devices = [
  { id: "galaxy-j6", name: "Galaxy J6+", subtitle: "Dispositivo de teste", system: "Android 10", status: "Aguardando vínculo", location: null, battery: null, connected: false },
  { id: "segundo-aparelho", name: "Segundo aparelho", subtitle: "Ainda não identificado", system: "Android · versão não informada", status: "Aguardando vínculo", location: null, battery: null, connected: false },
] as const;
export const plannedFeatures = [
  { id: "gps", title: "Localização GPS", description: "Com consentimento e indicador visível no aparelho.", icon: "location", permission: "Localização precisa; acesso em segundo plano apenas se necessário e autorizado.", status: "Implementado" },
  { id: "history", title: "Histórico de localização", description: "Consulta dos pontos enviados pelo aparelho, organizados por dia.", icon: "history", permission: "Usa os pontos de localização que o responsável autorizou compartilhar.", status: "Implementado" },
  { id: "fences", title: "Áreas de segurança", description: "Geocercas para lugares combinados pela família.", icon: "fence", permission: "Localização em segundo plano, quando permitido pelo Android.", status: "Planejado" },
  { id: "battery", title: "Bateria e conexão", description: "Status compartilhado somente após o vínculo.", icon: "battery", permission: "Leitura do nível de bateria, estado de carga e tipo de conexão do Android vinculado.", status: "Implementado" },
  { id: "screen", title: "Tempo de tela", description: "Relatórios para uma rotina digital equilibrada.", icon: "screen", permission: "Acesso ao uso, autorizado manualmente nas configurações do Android.", status: "Planejado" },
  { id: "apps", title: "Aplicativos e limites", description: "Lista e limites quando permitidos pelo Android.", icon: "apps", permission: "Sujeito às APIs, à versão e às políticas do Android. Não usa acesso a mensagens.", status: "Planejado" },
  { id: "notifications", title: "Notificações", description: "Avisos transparentes sobre eventos autorizados.", icon: "bell", permission: "Permissão de notificações quando exigida pela versão do Android.", status: "Parcial" },
  { id: "offline-map", title: "Mapa offline de Cotia", description: "Mapa e vias incluídos no APK para consulta sem internet.", icon: "map", permission: "Usa o pacote de mapa instalado no aplicativo; GPS requer localização habilitada.", status: "Implementado" },
  { id: "media", title: "Câmera e microfone", description: "Solicitação remota com aceite explícito e controles de sessão.", icon: "camera", permission: "O usuário precisa aceitar no próprio Samsung; indicadores visíveis e encerramento disponível.", status: "Em validação física" },
] as const;
export const demoAlerts = [
  { id: "area", title: "Entrada em uma área de segurança", description: "Exemplo de aviso ao chegar em um local combinado.", icon: "location" },
  { id: "battery", title: "Bateria baixa", description: "Exemplo de aviso quando a bateria precisar de atenção.", icon: "battery" },
  { id: "consent", title: "Permissão de localização pausada", description: "Exemplo de aviso quando uma pessoa interromper o compartilhamento.", icon: "shield" },
] as const;
export function canAddDevice(currentCount: number) { return currentCount < DEVICE_LIMIT; }
export function canActivateTracking(consented: boolean, linked: boolean) { return consented && linked; }