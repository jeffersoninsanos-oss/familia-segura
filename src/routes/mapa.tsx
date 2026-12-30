import { createFileRoute } from "@tanstack/react-router";
import { LocationMapScreen } from "@/components/familia/location-map-screen";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/mapa")({ head: () => pageHead("Mapa da família", "Histórico de localização GPS com filtros, mapa de ruas e reprodução do trajeto."), component: LocationMapScreen });
