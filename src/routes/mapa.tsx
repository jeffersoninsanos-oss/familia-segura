import { createFileRoute } from "@tanstack/react-router";
import { MapScreen } from "@/components/familia/screens";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/mapa")({ head: () => pageHead("Mapa da família", "Mapa demonstrativo fictício, sem localização real de pessoas ou aparelhos."), component: MapScreen });