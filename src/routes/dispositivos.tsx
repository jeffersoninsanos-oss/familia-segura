import { createFileRoute } from "@tanstack/react-router";
import { DevicesScreen } from "@/components/familia/screens";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/dispositivos")({ head: () => pageHead("Dispositivos", "Dois espaços para aparelhos Android, aguardando vínculo por consentimento."), component: DevicesScreen });