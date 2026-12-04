import { createFileRoute } from "@tanstack/react-router";
import { DeviceScreen } from "@/components/familia/screens";
import { pageHead } from "@/lib/page-head";
import { devices } from "@/lib/family-demo";
export const Route = createFileRoute("/dispositivos_/$id")({ head: ({ params }) => pageHead(devices.find(d => d.id === params.id)?.name ?? "Dispositivo não encontrado", "Detalhes demonstrativos do aparelho, permissões planejadas e estado de vínculo."), component: DevicePage });
function DevicePage() { const { id } = Route.useParams(); return <DeviceScreen id={id}/>; }