type AuthSession = { access_token?: string; user?: { id?: string } };
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
function credentials() {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("Supabase não configurado no ambiente deste site.");
  const raw = sessionStorage.getItem("familia-segura-auth-session");
  if (!raw) throw new Error("Sua sessão expirou. Entre novamente.");
  const session = JSON.parse(raw) as AuthSession;
  if (!session.access_token) throw new Error("Sessão inválida. Entre novamente.");
  if (!session.user?.id) throw new Error("A sessão não contém o identificador do responsável. Saia e entre novamente.");
  return { userId: session.user.id, base: SUPABASE_URL.replace(/\/$/, ""), key: SUPABASE_KEY, token: session.access_token };
}
async function request(path: string, init: RequestInit = {}) {
  const { base, key, token } = credentials();
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.message || data.msg || data.details || data.hint || "Falha ao comunicar com o Supabase.";
    throw new Error(message);
  }
  return data;
}
export type FamilySpace = { id: string; display_name: string };
export async function ensureFamilySpace(): Promise<FamilySpace> {
  const rows = await request("/rest/v1/family_spaces?select=id,display_name&limit=1");
  if (Array.isArray(rows) && rows[0]) return rows[0] as FamilySpace;
  const { userId } = credentials();
  const created = await request("/rest/v1/family_spaces", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ display_name: "Minha família", owner_user_id: userId }),
  });
  if (!Array.isArray(created) || !created[0]?.id) throw new Error("Não foi possível criar o espaço da família.");
  return created[0] as FamilySpace;
}
export type PairingInvite = { pairing_code: string; expires_at: string };
export async function createPairingInvite(): Promise<PairingInvite> {
  const family = await ensureFamilySpace();
  const rows = await request("/rest/v1/rpc/create_device_pairing_invite_v2", {
    method: "POST",
    body: JSON.stringify({ p_family_space_id: family.id }),
  });
  const invite = Array.isArray(rows) ? rows[0] : rows;
  if (!invite?.pairing_code) throw new Error("O Supabase não retornou um código de pareamento.");
  return invite as PairingInvite;
}
export async function listFamilyDevices() {
  const family = await ensureFamilySpace();
  const rows = await request(`/rest/v1/family_device_links_v2?select=id,device_label,platform,linked_at,last_seen_at,revoked_at&family_space_id=eq.${family.id}&order=linked_at.asc`);
  return Array.isArray(rows) ? rows : [];
}

export type FamilyDevice = {
  id: string; device_label: string; platform: string;
  linked_at: string; last_seen_at: string | null; revoked_at: string | null;
};
export async function revokeFamilyDevice(deviceLinkId: string): Promise<void> {
  await request("/rest/v1/rpc/revoke_family_device_v2", {
    method: "POST",
    body: JSON.stringify({ p_device_link_id: deviceLinkId }),
  });
}
