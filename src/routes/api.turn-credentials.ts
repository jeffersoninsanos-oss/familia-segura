import { createFileRoute } from "@tanstack/react-router";

type RuntimeEnv = {
  process?: { env?: Record<string, string | undefined> };
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      "Pragma": "no-cache",
    },
  });
}

export const Route = createFileRoute("/api/turn-credentials")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authorization = request.headers.get("authorization");
        if (!authorization?.startsWith("Bearer ")) {
          return json({ error: "Autenticação necessária." }, 401);
        }

        const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
        const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
        const meteredApiKey = (globalThis as typeof globalThis & RuntimeEnv)
          .process?.env?.METERED_TURN_API_KEY;

        if (!supabaseUrl || !supabaseKey || !meteredApiKey) {
          console.error("Configuração TURN/Supabase ausente no servidor.");
          return json({ error: "Serviço de conexão temporariamente indisponível." }, 503);
        }

        try {
          const authResponse = await fetch(
            `${supabaseUrl.replace(/\/$/, "")}/auth/v1/user`,
            {
              headers: {
                apikey: supabaseKey,
                Authorization: authorization,
              },
              cache: "no-store",
            },
          );

          if (!authResponse.ok) {
            return json({ error: "Sessão inválida ou expirada." }, 401);
          }

          const meteredResponse = await fetch(
            `https://familia-segura.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredApiKey)}&region=global`,
            { cache: "no-store" },
          );

          if (!meteredResponse.ok) {
            console.error("Metered recusou a solicitação de ICE servers:", meteredResponse.status);
            return json({ error: "Não foi possível obter os servidores de conexão." }, 502);
          }

          const payload = await meteredResponse.json();
          // Metered's Get TURN Credential endpoint returns the ICE server
          // array directly (not an object containing an iceServers property).
          // Accept both formats to remain compatible with either response.
          const iceServers = Array.isArray(payload)
            ? payload
            : (payload as { iceServers?: unknown } | null)?.iceServers;

          if (
            !Array.isArray(iceServers) ||
            iceServers.length === 0 ||
            !iceServers.every(
              (server) =>
                server &&
                typeof server === "object" &&
                ("urls" in server) &&
                (typeof server.urls === "string" ||
                  (Array.isArray(server.urls) && server.urls.length > 0)),
            )
          ) {
            console.error("Metered retornou uma lista ICE vazia ou inválida.");
            return json({ error: "A configuração de conexão retornada é inválida." }, 502);
          }

          return json({ iceServers });
        } catch (error) {
          console.error("Falha ao buscar ICE servers do Metered:", error);
          return json({ error: "Falha ao preparar a conexão segura." }, 502);
        }
      },
    },
  },
});
