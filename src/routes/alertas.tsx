import { createFileRoute } from "@tanstack/react-router";
import { AlertsScreen } from "@/components/familia/screens";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/alertas")({ head: () => pageHead("Alertas da família", "Exemplos fictícios de avisos familiares. Nenhum evento ou notificação real."), component: AlertsScreen });