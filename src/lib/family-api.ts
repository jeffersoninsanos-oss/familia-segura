export type FamilySpace = {
  id: string;
  display_name: string;
  created_at: string;
};

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

function apiHeaders(accessToken: string, prefer?: string) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("A conexão com o Supabase não está configurada na hospedagem.");
  }
  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

async function readOwnedFamily(accessToken: string, userId: string): Promise<FamilySpace | null> {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/family_spaces?select=id,display_name,created_at&owner_user_id=eq.${encodeURIComponent(userId)}&limit=1`,
    { headers: apiHeaders(accessToken) },
  );
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Não foi possível consultar o espaço familiar (${response.status}): ${body.slice(0, 240)}`);
  }
  const rows = (await response.json()) as FamilySpace[];
  return rows[0] ?? null;
}

/** Obtém o espaço do usuário ou cria um, protegido pelas políticas RLS do Supabase. */
export async function ensureFamilySpace(
  accessToken: string,
  userId: string,
  displayName?: string,
): Promise<FamilySpace> {
  if (!accessToken || !userId) throw new Error("Sessão de usuário inválida.");
  const existing = await readOwnedFamily(accessToken, userId);
  if (existing) return existing;

  const safeName = displayName?.trim()
    ? `Família de ${displayName.trim().slice(0, 70)}`
    : "Minha família";
  const response = await fetch(`${SUPABASE_URL}/rest/v1/family_spaces`, {
    method: "POST",
    headers: apiHeaders(accessToken, "return=representation"),
    body: JSON.stringify({ display_name: safeName, owner_user_id: userId }),
  });

  if (response.ok) {
    const rows = (await response.json()) as FamilySpace[];
    if (rows[0]) return rows[0];
  } else {
    // Another login tab/device may have created the unique owner row at the same time.
    const createdByConcurrentSession = await readOwnedFamily(accessToken, userId);
    if (createdByConcurrentSession) return createdByConcurrentSession;
    const body = await response.text();
    throw new Error(`Não foi possível criar o espaço familiar (${response.status}): ${body.slice(0, 240)}`);
  }
  throw new Error("O Supabase não retornou o espaço familiar criado.");
}
