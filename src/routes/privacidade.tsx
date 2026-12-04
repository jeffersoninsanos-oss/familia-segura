import { createFileRoute } from "@tanstack/react-router";
import { PrivacyScreen } from "@/components/familia/screens";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/privacidade")({ head: () => pageHead("Permissões e privacidade", "Permissões planejadas no Android, consentimento explícito e compromissos de privacidade."), component: PrivacyScreen });