type AuthSession = {
  access_token?: string;
  refresh_token?: string;
  expires_at?: number;
  expires_in?: number;
  user?: { id?: string };
};
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

function config() {
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error("Supabase não configurado no ambiente deste site.");
  return { base: SUPABASE_URL.replace(/\/$/, ""), key: SUPABASE_KEY };
}
function readSession(): AuthSession {
  const raw = sessionStorage.getItem("familia-segura-auth-session");
  if (!raw) throw new Error("Sua sessão expirou. Entre novamente.");
  const session = JSON.parse(raw) as AuthSession;
  if (!session.access_token) throw new Error("Sessão inválida. Entre novamente.");
  return session;
}
async function refreshSession(): Promise<AuthSession> {
  const { base, key } = config();
  const current = readSession();
  if (!current.refresh_token) throw new Error("Sua sessão expirou. Entre novamente.");
  const response = await fetch(`${base}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ refresh_token: current.refresh_token }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.access_token) {
    sessionStorage.removeItem("familia-segura-auth-session");
    throw new Error("Sua sessão expirou. Entre novamente.");
  }
  const merged = { ...current, ...data, expires_at: Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600) };
  sessionStorage.setItem("familia-segura-auth-session", JSON.stringify(merged));
  return merged;
}
async function request(path: string, init: RequestInit = {}, retry = true) {
  const { base, key } = config();
  let session = readSession();
  if (session.expires_at && session.expires_at <= Math.floor(Date.now() / 1000) + 30) {
    session = await refreshSession();
  }
  const response = await fetch(`${base}${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 && retry && session.refresh_token) {
    await refreshSession();
    return request(path, init, false);
  }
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
  const session = readSession();
  if (!session.user?.id) throw new Error("A sessão não contém o identificador do responsável. Saia e entre novamente.");
  const created = await request("/rest/v1/family_spaces", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ display_name: "Minha família", owner_user_id: session.user.id }),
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
export type DeviceStatus = {
  device_link_id: string;
  battery_percent: number | null;
  is_charging: boolean;
  connection_type: "wifi" | "mobile" | "ethernet" | "none" | "unknown";
  updated_at: string;
};
export type FamilyDevice = {
  id: string; device_label: string; platform: string;
  linked_at: string; last_seen_at: string | null; revoked_at: string | null;
  status?: DeviceStatus | null;
};
export async function listFamilyDevices(): Promise<FamilyDevice[]> {
  const family = await ensureFamilySpace();
  const rows = await request(`/rest/v1/family_device_links_v2?select=id,device_label,platform,linked_at,last_seen_at,revoked_at&family_space_id=eq.${family.id}&order=linked_at.asc`);
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const ids = rows.map((d: FamilyDevice) => d.id);
  let statusRows: DeviceStatus[] = [];
  try {
    const result = await request(`/rest/v1/family_device_status_v2?select=device_link_id,battery_percent,is_charging,connection_type,updated_at&device_link_id=in.(${ids.join(",")})`);
    statusRows = Array.isArray(result) ? result as DeviceStatus[] : [];
  } catch {
    // The device list remains usable before the status migration is applied.
  }
  const statusById = new Map<string, DeviceStatus>(statusRows.map(s => [s.device_link_id, s]));
  return (rows as FamilyDevice[]).map(d => ({ ...d, status: statusById.get(d.id) ?? null }));
}
export async function revokeFamilyDevice(deviceLinkId: string): Promise<void> {
  await request("/rest/v1/rpc/revoke_family_device_v2", {
    method: "POST",
    body: JSON.stringify({ p_device_link_id: deviceLinkId }),
  });
}

export type DeviceLocation = {
  id: number;
  device_link_id: string;
  latitude: number;
  longitude: number;
  accuracy_m: number | null;
  provider: string;
  recorded_at: string;
  received_at: string;
};
export async function listFamilyLocationsSince(since: string): Promise<DeviceLocation[]> {
  const devices = await listFamilyDevices();
  const activeIds = devices.filter(d => !d.revoked_at).map(d => d.id);
  if (activeIds.length === 0) return [];
  const encodedSince = encodeURIComponent(since);
  const rows = await request(`/rest/v1/family_device_locations_v2?select=id,device_link_id,latitude,longitude,accuracy_m,provider,recorded_at,received_at&device_link_id=in.(${activeIds.join(",")})&recorded_at=gt.${encodedSince}&order=recorded_at.asc&limit=1000`);
  return Array.isArray(rows) ? rows as DeviceLocation[] : [];
}

export async function listFamilyLocations(): Promise<DeviceLocation[]> {
  const devices = await listFamilyDevices();
  const activeIds = devices.filter(d => !d.revoked_at).map(d => d.id);
  if (activeIds.length === 0) return [];
  const all: DeviceLocation[] = [];
  const filter = `device_link_id=in.(${activeIds.join(",")})&order=recorded_at.desc`;
  for (let offset = 0; offset < 20000; offset += 1000) {
    const rows = await request(`/rest/v1/family_device_locations_v2?select=id,device_link_id,latitude,longitude,accuracy_m,provider,recorded_at,received_at&${filter}&limit=1000&offset=${offset}`);
    if (!Array.isArray(rows) || rows.length === 0) break;
    all.push(...rows as DeviceLocation[]);
    if (rows.length < 1000) break;
  }
  return all;
}


export type DeviceMediaSession = {
  session_id: string;
  status: "pending" | "approved" | "rejected" | "active" | "ended" | "expired";
  requested_at: string;
  expires_at: string;
  approved_at: string | null;
  started_at: string | null;
  ended_at: string | null;
};
export async function requestDeviceMediaSession(deviceLinkId: string): Promise<string> {
  const result = await request("/rest/v1/rpc/request_device_media_session_v2", {
    method: "POST", body: JSON.stringify({ p_device_link_id: deviceLinkId }),
  });
  if (typeof result !== "string") throw new Error("O Supabase não retornou o identificador da solicitação.");
  return result;
}
export async function listDeviceMediaSessions(deviceLinkId: string): Promise<DeviceMediaSession[]> {
  const rows = await request("/rest/v1/rpc/list_device_media_sessions_v2", {
    method: "POST", body: JSON.stringify({ p_device_link_id: deviceLinkId }),
  });
  return Array.isArray(rows) ? rows as DeviceMediaSession[] : [];
}
export async function endDeviceMediaSession(sessionId: string): Promise<void> {
  await request("/rest/v1/rpc/end_device_media_session_v2", {
    method: "POST", body: JSON.stringify({ p_session_id: sessionId }),
  });
}

export type TurnIceServer = {
  urls: string | string[];
  username?: string;
  credential?: string;
};

export async function getTurnIceServers(): Promise<TurnIceServer[]> {
  let session = readSession();
  if (session.expires_at && session.expires_at <= Math.floor(Date.now() / 1000) + 30) {
    session = await refreshSession();
  }

  const response = await fetch("/api/turn-credentials", {
    method: "GET",
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || "Não foi possível preparar os servidores de conexão.");
  }
  if (!Array.isArray(data.iceServers) || data.iceServers.length === 0) {
    throw new Error("O serviço de conexão não retornou servidores ICE.");
  }
  const servers = data.iceServers as TurnIceServer[];
  const hasTurn = servers.some((server) =>
    (Array.isArray(server.urls) ? server.urls : [server.urls])
      .some((url) => typeof url === "string" && url.startsWith("turn")),
  );
  if (!hasTurn) throw new Error("O Metered não retornou um servidor TURN disponível.");
  return servers;
}

export type DeviceMediaSignal = {
  signal_id: number;
  sender: "owner" | "device";
  signal_type: "offer" | "answer" | "ice" | "hangup";
  payload: Record<string, unknown>;
  created_at: string;
};

export async function writeDeviceMediaSignal(
  sessionId: string,
  signalType: DeviceMediaSignal["signal_type"],
  payload: Record<string, unknown>,
): Promise<void> {
  await request("/rest/v1/rpc/write_device_media_signal_v2", {
    method: "POST",
    body: JSON.stringify({ p_session_id: sessionId, p_sender: "owner", p_signal_type: signalType, p_payload: payload }),
  });
}

export async function readDeviceMediaSignals(sessionId: string, afterId: number): Promise<DeviceMediaSignal[]> {
  const rows = await request("/rest/v1/rpc/read_device_media_signals_v2", {
    method: "POST",
    body: JSON.stringify({ p_session_id: sessionId, p_after_id: afterId }),
  });
  return Array.isArray(rows) ? rows as DeviceMediaSignal[] : [];
}
