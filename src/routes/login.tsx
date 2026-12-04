import { createFileRoute } from "@tanstack/react-router";
import { LoginScreen } from "@/components/familia/screens";
import { pageHead } from "@/lib/page-head";
export const Route = createFileRoute("/login")({ head: () => pageHead("Entrar ou criar conta", "Formulário demonstrativo do responsável. Autenticação real ainda não configurada."), component: LoginScreen });