import { createFileRoute } from "@tanstack/react-router";
import { LoginRealScreen } from "@/components/familia/login-real";
import { pageHead } from "@/lib/page-head";

export const Route = createFileRoute("/login")({
  head: () => pageHead("Entrar ou criar conta", "Autenticação do responsável por meio do Supabase Auth."),
  component: LoginRealScreen,
});
