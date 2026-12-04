import { createFileRoute } from "@tanstack/react-router";
import { Overview } from "@/components/familia/overview";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/")({ head: () => pageHead("Visão geral", "Um espaço privado de cuidado familiar com dois aparelhos e consentimento explícito. Protótipo sem rastreamento real."), component: Overview });