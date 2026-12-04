import { createFileRoute } from "@tanstack/react-router";
import { FamilyScreen } from "@/components/familia/screens";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/familia")({ head: () => pageHead("Minha família", "Preferências do painel e controles demonstrativos de exportação e exclusão."), component: FamilyScreen });