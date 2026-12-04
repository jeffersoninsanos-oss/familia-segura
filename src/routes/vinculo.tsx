import { createFileRoute } from "@tanstack/react-router";
import { PairingScreen } from "@/components/familia/screens";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/vinculo")({ validateSearch: (search: Record<string, unknown>): { device?: string } => typeof search["device"] === "string" ? { device: search["device"] } : {}, head: () => pageHead("Vínculo por consentimento", "Demonstração de convite com QR ilustrativo e código fictício, sem credenciais ou vínculo real."), component: PairingPage });
function PairingPage() { const { device } = Route.useSearch(); return <PairingScreen deviceId={device ?? "galaxy-j6"}/>; }