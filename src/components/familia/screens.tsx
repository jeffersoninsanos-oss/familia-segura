import { useEffect, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, ChevronRight, Download, Eye, FileCheck2, Fingerprint, Info, KeyRound, LockKeyhole, Mail, MapPin, Moon, QrCode, ShieldCheck, Smartphone, Sun, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogHeader } from "@/components/ui/dialog";
import { DEMO_PAIRING_CODE, devices, demoAlerts, plannedFeatures } from "@/lib/family-demo";
import { createPairingInvite, listFamilyDevices, listFamilyLocations, revokeFamilyDevice, requestDeviceMediaSession, listDeviceMediaSessions, endDeviceMediaSession, writeDeviceMediaSignal, type DeviceMediaSession, type FamilyDevice, type PairingInvite } from "@/lib/family-link-api";
import { useFamilyDemo } from "./app-shell";
import { DemoMap } from "./demo-map";
import { DeviceCard } from "./device-card";
import { RemoteMediaViewer } from "./remote-media-viewer";
import { EmptyState, PageHeading, SectionHeading, Status, featureIcons } from "./primitives";

export function DevicesScreen() {
  const [items, setItems] = useState<FamilyDevice[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [revoking, setRevoking] = useState("");
  const [mediaSessions, setMediaSessions] = useState<Record<string, DeviceMediaSession[]>>({});
  const [mediaBusy, setMediaBusy] = useState("");
  async function load(showLoading = true) {
    if (showLoading) setBusy(true);
    setError("");
    try {
      const linked = await listFamilyDevices();
      setItems(linked);
      const results = await Promise.all(linked.filter(d => !d.revoked_at).map(async d => ({ id: d.id, sessions: await listDeviceMediaSessions(d.id).catch(() => []) })));
      setMediaSessions(Object.fromEntries(results.map(x => [x.id, x.sessions])));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os aparelhos.");
    } finally {
      if (showLoading) setBusy(false);
    }
  }
  useEffect(() => { void load(); const timer = window.setInterval(() => void load(false), 15000); return () => window.clearInterval(timer); }, []);
  async function requestMedia(id: string) {
    setMediaBusy(id);
    try { await requestDeviceMediaSession(id); toast.success("Solicitação enviada. Confirme no Samsung para autorizar ou recusar o uso da câmera e do microfone."); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível enviar a solicitação."); }
    finally { setMediaBusy(""); }
  }
  async function stopMedia(sessionId: string, deviceId: string, status: DeviceMediaSession["status"]) {
    setMediaBusy(deviceId);
    try {
      if (status === "approved" || status === "active") await writeDeviceMediaSignal(sessionId, "hangup", { reason: "owner-ended" });
      await endDeviceMediaSession(sessionId);
      toast.success(status === "pending" ? "Solicitação cancelada." : "Solicitação de encerramento enviada ao Samsung.");
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível encerrar a sessão."); }
    finally { setMediaBusy(""); }
  }
  async function revoke(id: string) {
    if (!window.confirm("Revogar o vínculo deste aparelho? O aparelho perderá a autorização de sincronizar novos dados e iniciar sessões.")) return;
    setRevoking(id);
    try { await revokeFamilyDevice(id); toast.success("Vínculo revogado. O registro foi preservado no histórico."); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Não foi possível revogar."); }
    finally { setRevoking(""); }
  }
  const activeItems = items.filter(d => !d.revoked_at);
  const revokedItems = items.filter(d => Boolean(d.revoked_at));
  const onlineWindowMs = 45 * 60 * 1000;
  function deviceState(d: FamilyDevice) {
    if (d.revoked_at) return { label: "Revogado", kind: "demo" as const };
    if (d.status?.connection_type === "none" && d.last_seen_at && Date.now() - new Date(d.last_seen_at).getTime() <= onlineWindowMs) return { label: "Sem internet", kind: "demo" as const };
    if (d.last_seen_at && Date.now() - new Date(d.last_seen_at).getTime() <= onlineWindowMs) return { label: "Conectado recentemente", kind: "safe" as const };
    if (d.last_seen_at) return { label: "Sem sinal recente", kind: "demo" as const };
    return { label: "Aguardando primeiro sinal", kind: "demo" as const };
  }
  function renderDevice(d: FamilyDevice, archived = false) {
    const status = d.status;
    const connection = status?.connection_type === "wifi" ? "Wi-Fi" : status?.connection_type === "mobile" ? "Dados móveis" : status?.connection_type === "ethernet" ? "Ethernet" : status?.connection_type === "none" ? "Sem conexão" : "Não informado";
    const state = deviceState(d);
    return <article key={d.id} className="device-card">
      <div className="device-card-top"><span className="device-icon"><Smartphone size={26}/></span><Status kind={state.kind}>{state.label}</Status></div>
      <h3>{d.device_label || "Android"}</h3>
      <p>{(d.platform || "android").toUpperCase()} · Vinculado em {new Date(d.linked_at).toLocaleString("pt-BR")}</p>
      <p>Último sinal: {d.last_seen_at ? new Date(d.last_seen_at).toLocaleString("pt-BR") : "Ainda não recebido"}</p>
      {archived && <p>Revogado em: {d.revoked_at ? new Date(d.revoked_at).toLocaleString("pt-BR") : "Data não informada"}</p>}
      <div className="detail-stats">
        <div><span>Bateria</span><strong>{status?.battery_percent != null ? `${status.battery_percent}%` : "—"}</strong><small>{status ? (status.is_charging ? "Carregando" : "Não carregando") : "Aguardando status"}</small></div>
        <div><span>Conexão</span><strong>{connection}</strong><small>{status ? `Atualizado ${new Date(status.updated_at).toLocaleString("pt-BR")}` : "Sem leitura recente"}</small></div>
      </div>
      {!archived && <div className="mt-4 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => void requestMedia(d.id)} disabled={mediaBusy === d.id || (mediaSessions[d.id] || []).some(s => ["pending","approved","active"].includes(s.status))}>{mediaBusy === d.id ? "Enviando…" : "Solicitar autorização de câmera + microfone"}</Button>
        <Button variant="destructive" size="sm" onClick={() => void revoke(d.id)} disabled={revoking === d.id}>{revoking === d.id ? "Revogando…" : "Revogar vínculo"}</Button>
      </div>}
      {!archived && (mediaSessions[d.id] || []).slice(0,1).map(s => <div key={s.session_id} className="mt-3 rounded-lg border p-3 text-sm">
        <strong>Sessão de câmera + microfone</strong>
        <p className="mt-1">Estado: {({pending:"Aguardando confirmação no Samsung",approved:"Aceita no Samsung — aguardando conexão",active:"Conexão de mídia iniciada",rejected:"Recusada no Samsung",ended:"Encerrada",expired:"Solicitação expirada"} as Record<string,string>)[s.status] || s.status}</p>
        {["pending","approved","active"].includes(s.status) && <Button className="mt-2" size="sm" variant="outline" onClick={() => void stopMedia(s.session_id,d.id,s.status)} disabled={mediaBusy === d.id}>Encerrar solicitação</Button>}
      </div>)}
      {!archived && (mediaSessions[d.id] || []).filter(s => ["approved","active"].includes(s.status)).slice(0,1).map(s => <RemoteMediaViewer key={s.session_id} sessionId={s.session_id}/>)}
    </article>;
  }
  return <>
    <PageHeading title="Dispositivos da família" description="Estado real dos aparelhos vinculados, com histórico separado para vínculos revogados." action={<Button variant="outline" onClick={() => void load()} disabled={busy}>Atualizar</Button>}/>
    {error && <div className="notice"><Info size={19}/><p>{error}</p></div>}
    {busy ? <div className="notice"><Info size={19}/><p>Carregando aparelhos vinculados…</p></div> : <>
      <div className="summary-grid">
        <div className="summary-item"><span className="summary-icon"><Smartphone/></span><div><p>Vínculos ativos</p><strong>{activeItems.length} <span>/ 2</span></strong><small>Dispositivos autorizados</small></div></div>
        <div className="summary-item"><span className="summary-icon summary-blue"><ShieldCheck/></span><div><p>Com sinal recente</p><strong>{activeItems.filter(d => d.last_seen_at && Date.now() - new Date(d.last_seen_at).getTime() <= onlineWindowMs).length}</strong><small>Últimos 45 minutos</small></div></div>
        <div className="summary-item"><span className="summary-icon summary-coral"><Info/></span><div><p>Vínculos revogados</p><strong>{revokedItems.length}</strong><small>Preservados no histórico</small></div></div>
      </div>
      <section className="plain-section"><SectionHeading title="Aparelhos ativos" subtitle="Aparelhos revogados não aparecem nesta lista e não podem iniciar novas sessões."/>
        {activeItems.length ? <div className="device-grid">{activeItems.map(d => renderDevice(d))}</div> : <EmptyState title="Nenhum aparelho ativo" description="Gere um convite temporário para conectar o Android ao espaço da família." action={<Button asChild><Link to="/vinculo" search={{ device: "galaxy-j6" }}>Vincular aparelho <ArrowRight/></Link></Button>}/>}
      </section>
      {revokedItems.length > 0 && <section className="plain-section"><SectionHeading title="Histórico de vínculos revogados" subtitle="Registro preservado para consulta. Esses aparelhos não estão autorizados a sincronizar novos dados."/><div className="device-grid">{revokedItems.map(d => renderDevice(d, true))}</div></section>}
    </>}
    <section className="plain-section"><SectionHeading title="Privacidade e sessões" subtitle="Câmera e microfone só podem ser iniciados após confirmação explícita no próprio Samsung."/><p className="helper">A revogação bloqueia novas ações no painel. A aplicação das regras no servidor e no Android deve ser confirmada junto às políticas RPC e ao teste físico; este painel não tenta ativar sensores sem autorização local.</p></section>
  </>;
}
export function FeatureList() { return <div className="feature-grid">{plannedFeatures.map(f => { const Icon = featureIcons[f.icon]; return <article key={f.id} className="feature-row"><span className="feature-icon"><Icon size={21}/></span><div><div className="feature-title"><h3>{f.title}</h3><Status>{f.status}</Status></div><p>{f.description}</p></div></article>; })}</div>; }
export function MapScreen() {
  const [locations, setLocations] = useState<import("@/lib/family-link-api").DeviceLocation[]>([]);
  const [devicesNow, setDevicesNow] = useState<FamilyDevice[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [selectedDay, setSelectedDay] = useState("");
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  async function load() {
    setBusy(true);
    try {
      const [points, linked] = await Promise.all([listFamilyLocations(), listFamilyDevices()]);
      setLocations(points);
      setDevicesNow(linked);
      setSelectedDeviceId(current => current || linked.find(d => !d.revoked_at)?.id || points[0]?.device_link_id || "");
      setError("");
      if (!selectedDay && points.length) setSelectedDay(dayKey(points[0].recorded_at));
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível consultar as localizações."); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, []);
  const dayKey = (value: string) => { const d = new Date(value); const y = d.getFullYear(); const m = String(d.getMonth() + 1).padStart(2, "0"); const day = String(d.getDate()).padStart(2, "0"); return `${y}-${m}-${day}`; };
  const visibleLocations = selectedDeviceId ? locations.filter(p => p.device_link_id === selectedDeviceId) : locations;
  const days = Array.from(new Set(visibleLocations.map(p => dayKey(p.recorded_at)))).sort().reverse();
  useEffect(() => { if (days.length > 0 && !days.includes(selectedDay)) setSelectedDay(days[0]); }, [selectedDeviceId, locations, selectedDay]);
  const dayPoints = visibleLocations.filter(p => dayKey(p.recorded_at) === selectedDay).sort((a,b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());
  const latestByDevice = devicesNow.filter(d => !d.revoked_at).map(d => ({
    device: d,
    point: locations.find(p => p.device_link_id === d.id) ?? null,
  }));
  const latest = dayPoints[dayPoints.length - 1] ?? null;
  const mapUrl = latest
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${latest.longitude - 0.025}%2C${latest.latitude - 0.018}%2C${latest.longitude + 0.025}%2C${latest.latitude + 0.018}&layer=mapnik&marker=${latest.latitude}%2C${latest.longitude}`
    : "https://www.openstreetmap.org/export/embed.html?bbox=-46.98%2C-23.72%2C-46.85%2C-23.58&layer=mapnik";
  const routeStops = dayPoints.length > 1
    ? dayPoints.filter((_,i) => i === 0 || i === dayPoints.length-1 || i % Math.max(1,Math.floor(dayPoints.length/9)) === 0).slice(0,10)
    : [];
  const routeUrl = routeStops.length > 1
    ? `https://www.google.com/maps/dir/?api=1&origin=${routeStops[0].latitude},${routeStops[0].longitude}&destination=${routeStops[routeStops.length-1].latitude},${routeStops[routeStops.length-1].longitude}&waypoints=${routeStops.slice(1,-1).map(p => `${p.latitude},${p.longitude}`).join("|")}&travelmode=driving`
    : "";
  return <>
    <PageHeading title="Mapa e histórico de localização" description="Consulte os registros sincronizados por aparelho e por dia. O mapa não atualiza sozinho para não interromper sua consulta." action={<Button variant="outline" onClick={() => void load()} disabled={busy}>{busy ? "Atualizando…" : "Atualizar histórico"}</Button>}/>
    {error && <div className="notice"><Info size={19}/><p>{error}</p></div>}
    <section className="plain-section">
      <SectionHeading title="Histórico diário" subtitle="Os pontos registrados offline aparecem aqui depois que o celular sincronizar."/>
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm font-medium" htmlFor="location-day">Dia do percurso</label>
        <input id="location-day" type="date" value={selectedDay} max={days[0] || undefined} onChange={e => setSelectedDay(e.target.value)} className="rounded-md border bg-background px-3 py-2"/>
        <label className="text-sm font-medium" htmlFor="location-device">Aparelho</label><select id="location-device" value={selectedDeviceId} onChange={e => { setSelectedDeviceId(e.target.value); setSelectedDay(""); }} className="rounded-md border bg-background px-3 py-2"><option value="">Todos os aparelhos</option>{devicesNow.filter(d => !d.revoked_at).map(d => <option key={d.id} value={d.id}>{d.device_label || "Android"}</option>)}</select><span className="text-sm text-muted-foreground">{dayPoints.length} pontos registrados</span>
      </div>
      {busy ? <div className="notice"><Info size={18}/><p>Consultando histórico…</p></div> : days.length === 0 ? <EmptyState title="Ainda não há histórico" description="Ative o compartilhamento de localização no Samsung. Os registros feitos sem internet serão enviados quando houver conexão."/> :
        dayPoints.length === 0 ? <EmptyState title="Nenhum registro neste dia" description="Escolha uma data que tenha pontos sincronizados."/> : <>
          <div className="mt-4" style={{width:"100%",height:430,borderRadius:16,overflow:"hidden",border:"1px solid var(--border)"}}>
            <iframe title="Mapa do último ponto do dia" src={mapUrl} style={{width:"100%",height:"100%",border:0}} loading="lazy"/>
          </div>
          {dayPoints.length > 1 && (() => {
            const lats = dayPoints.map(p => p.latitude), lons = dayPoints.map(p => p.longitude);
            const minLat = Math.min(...lats), maxLat = Math.max(...lats), minLon = Math.min(...lons), maxLon = Math.max(...lons);
            const x = (v:number) => 24 + ((v-minLon)/(maxLon-minLon || 1))*552;
            const y = (v:number) => 24 + (1-(v-minLat)/(maxLat-minLat || 1))*192;
            const path = dayPoints.map(p => `${x(p.longitude)},${y(p.latitude)}`).join(" ");
            return <div className="mt-4 rounded-xl border p-3">
              <strong className="text-sm">Traçado GPS do dia</strong>
              <p className="text-xs text-muted-foreground">Linha conectando os pontos registrados em ordem cronológica; não representa ruas ou caminhos exatos.</p>
              <svg viewBox="0 0 600 240" role="img" aria-label="Traçado aproximado dos pontos GPS do dia" style={{width:"100%",height:"auto",maxHeight:260}}>
                <polyline points={path} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
                <circle cx={x(dayPoints[0].longitude)} cy={y(dayPoints[0].latitude)} r="8" fill="#16a34a"/>
                <circle cx={x(latest.longitude)} cy={y(latest.latitude)} r="8" fill="#dc2626"/>
              </svg>
              <div className="flex justify-between text-xs text-muted-foreground"><span>Início {new Date(dayPoints[0].recorded_at).toLocaleTimeString("pt-BR")}</span><span>Fim {new Date(latest.recorded_at).toLocaleTimeString("pt-BR")}</span></div>
            </div>;
          })()}
          <div className="mt-3 flex flex-wrap gap-3">
            {routeUrl && <a className="text-sm underline" href={routeUrl} target="_blank" rel="noreferrer">Abrir rota aproximada no OpenStreetMap</a>}
            {latest && <a className="text-sm underline" href={`https://www.openstreetmap.org/?mlat=${latest.latitude}&mlon=${latest.longitude}#map=17/${latest.latitude}/${latest.longitude}`} target="_blank" rel="noreferrer">Ver último ponto</a>}
          </div>
          <div className="mt-5 space-y-2">{dayPoints.map((point,index) => <article key={point.id} className="device-card">
            <div className="flex items-center justify-between gap-3"><strong>{index === 0 ? "Início do registro" : index === dayPoints.length-1 ? "Último registro do dia" : `Ponto ${index+1}`}</strong><span className="text-sm text-muted-foreground">{new Date(point.recorded_at).toLocaleTimeString("pt-BR")}</span></div>
            <p className="text-sm">{point.latitude.toFixed(6)}, {point.longitude.toFixed(6)} · precisão {point.accuracy_m != null ? `±${Math.round(point.accuracy_m)} m` : "não informada"}</p>
          </article>)}</div>
        </>}
    </section>
    <section className="plain-section">
      <SectionHeading title="Última posição de cada aparelho" subtitle="Mostra os dados carregados nesta consulta. Use Atualizar histórico quando quiser buscar novos pontos."/>
      {latestByDevice.length === 0 ? <EmptyState title="Nenhum aparelho vinculado" description="Vincule um aparelho para iniciar o compartilhamento de localização com consentimento."/> :
        <div className="device-grid">{latestByDevice.map(({device,point}) => <article className="device-card" key={device.id}>
          <div className="device-card-top"><span className="device-icon"><MapPin size={24}/></span><Status kind={point ? "safe" : "demo"}>{point ? "Posição recebida" : "Aguardando GPS"}</Status></div>
          <h3>{device.device_label || "Android"}</h3>
          {point ? <><p>{point.latitude.toFixed(6)}, {point.longitude.toFixed(6)}</p><p>Registrada: {new Date(point.recorded_at).toLocaleString("pt-BR")}</p><p>Precisão: {point.accuracy_m != null ? `±${Math.round(point.accuracy_m)} metros` : "Não informada"}</p></> : <p>O aparelho ainda não enviou uma localização.</p>}
        </article>)}</div>}
    </section>
    <div className="notice"><Info size={19}/><p>O percurso exibido é reconstruído a partir dos pontos GPS coletados; o link de rotas do mapa é uma aproximação entre pontos, não uma reprodução exata de cada rua percorrida. A localização é compartilhada de forma visível e pode ser interrompida no Android.</p></div>
  </>;
}
export function AlertsScreen() {
  const [samples, setSamples] = useState(true);
  return <><PageHeading title="Alertas da família" description="Avisos relevantes, com transparência em cada detalhe."/><div className="tab-bar"><Button variant={samples ? "secondary" : "ghost"} onClick={() => setSamples(true)}>Exemplos demonstrativos</Button><Button variant={!samples ? "secondary" : "ghost"} onClick={() => setSamples(false)}>Alertas reais <span className="tiny-count">0</span></Button></div>{samples ? <><div className="notice"><Info size={19}/><p>Todos os avisos abaixo são fictícios. Nenhum evento aconteceu e nenhuma notificação foi enviada.</p></div><div className="full-alert-list">{demoAlerts.map(a => { const Icon = featureIcons[a.icon]; return <article key={a.id} className="full-alert"><span className="alert-icon"><Icon size={23}/></span><div><Status kind="demo">Exemplo fictício</Status><h3>{a.title}</h3><p>{a.description}</p></div><span className="planned-label">Planejado</span></article>; })}</div></> : <EmptyState title="Nenhum alerta real" description="Não há dispositivos vinculados ou coleta de dados. As notificações são um recurso planejado."/>}</>;
}
export function DeviceScreen({ id }: { id: string }) {
  const d = devices.find(item => item.id === id);
  if (!d) return <><PageHeading title="Dispositivo não encontrado" description="Este aparelho não faz parte dos dois espaços da família."/><Button variant="outline" asChild><Link to="/dispositivos"><ArrowLeft/>Voltar aos aparelhos</Link></Button></>;
  return <><Button variant="link" asChild className="back-link"><Link to="/dispositivos"><ArrowLeft/>Todos os dispositivos</Link></Button><PageHeading eyebrow="DISPOSITIVO DA FAMÍLIA" title={d.name} description={`${d.subtitle} · ${d.system}`} action={<Status>Aguardando vínculo</Status>}/><div className="device-detail-banner"><span className="device-icon"><Smartphone size={30}/></span><div><h2>O cuidado começa com um convite</h2><p>Este aparelho ainda não compartilha dados com sua família.</p></div><Button asChild><Link to="/vinculo" search={{ device: d.id }}>Iniciar vínculo <ArrowRight/></Link></Button></div><div className="detail-stats">{["Localização", "Bateria", "Conexão", "Última atualização"].map(label => <div key={label}><span>{label}</span><strong>—</strong><small>Sem dados</small></div>)}</div><section className="plain-section"><SectionHeading title="Consentimento e permissões"/><div className="consent-empty"><FileCheck2 size={25}/><div><h3>Nenhum consentimento registrado</h3><p>As permissões serão apresentadas no aparelho Android. Esta página não concede acesso ao dispositivo.</p></div><Button variant="outline" asChild><Link to="/privacidade">Ver permissões</Link></Button></div></section><section className="plain-section"><SectionHeading title="Recursos deste aparelho"/><FeatureList/></section></>;
}
export function PrivacyScreen() { return <><PageHeading title="Permissões e privacidade" description="Sua família merece cuidado. E o direito de escolher." action={<Status kind="safe"><ShieldCheck size={13}/>Consentimento explícito</Status>}/><div className="privacy-intro"><ShieldCheck size={36}/><div><h2>Nada escondido. Nada sem permissão.</h2><p>O compartilhamento será visível no Android, autorizado por quem usa o aparelho e poderá ser interrompido a qualquer momento. As permissões sensíveis são solicitadas no Android no momento do uso e podem ser recusadas. A localização e o status do aparelho dependem do vínculo e das autorizações correspondentes.</p></div></div><section className="plain-section"><SectionHeading title="Permissões previstas no Android" subtitle="O status abaixo diferencia recursos já disponíveis daqueles que ainda dependem de desenvolvimento e validação."/><div className="permission-list">{plannedFeatures.map(f => { const Icon = featureIcons[f.icon]; return <article key={f.id}><Icon size={21}/><div><h3>{f.title}</h3><p>{f.permission}</p></div><Status>{f.status}</Status></article>; })}</div></section><section className="plain-section"><SectionHeading title="Compromissos de segurança"/><div className="commitments">{[{icon:LockKeyhole,title:"Acesso privado por família",text:"O painel usa autenticação Supabase e consultas vinculadas ao espaço familiar do responsável. Revogue um aparelho quando não quiser mais compartilhar dados."},{icon:Fingerprint,title:"Só o necessário",text:"O aplicativo envia somente os dados necessários aos recursos ativados, como localização e estado básico do aparelho. Câmera e microfone dependem de aceite por sessão."},{icon:FileCheck2,title:"Consentimento com registro",text:"Cada solicitação de câmera e microfone exige aceite ou recusa no próprio Samsung. O responsável pode encerrar a sessão pelo painel e a pessoa pode pará-la pela notificação do Android."},{icon:Eye,title:"Controle nas suas mãos",text:"Sem captura oculta ou contorno das permissões do Android. A sessão de mídia mantém notificação visível, com ação para parar tudo. A gravação no computador só começa por clique explícito."}].map(c => <div key={c.title}><c.icon size={22}/><h3>{c.title}</h3><p>{c.text}</p></div>)}</div></section><div className="notice"><Info size={19}/><p>O projeto possui painel web e aplicativo Android nativo. A localização, o status do aparelho e o fluxo de consentimento já estão conectados. A mídia WebRTC foi implementada nesta branch e ainda precisa de validação no Samsung físico.</p></div></>; }
export function FamilyScreen() {
  const { familyName, setFamilyName, dark, toggleTheme } = useFamilyDemo();
  const [name, setName] = useState(familyName);
  const [dialog, setDialog] = useState(false);
  const [notice, setNotice] = useState("");
  const exportDemo = () => { const blob = new Blob([JSON.stringify({ tipo: "protótipo demonstrativo", familia: familyName, dispositivos: devices, consentimentos: [], dadosReais: false }, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = "familia-segura-demonstracao.json"; anchor.click(); URL.revokeObjectURL(url); toast.success("Arquivo demonstrativo exportado. Não contém dados reais de aparelhos."); };
  return <><PageHeading title="Minha família" description="Um espaço privado para acordos que fazem sentido para vocês."/><section className="settings-section"><SectionHeading title="Espaço da família"/><form className="settings-form" onSubmit={e => { e.preventDefault(); setFamilyName(name.trim() || "Minha família"); toast.success("Nome atualizado apenas nesta demonstração."); }}><label htmlFor="family-name">Nome da família</label><div className="input-action"><Input id="family-name" value={name} maxLength={40} onChange={e => setName(e.target.value)}/><Button type="submit">Salvar prévia</Button></div><p className="helper">Alterações ficam somente nesta sessão. Nenhum dado é salvo em um servidor.</p></form><div className="settings-row"><span className="feature-icon"><Users size={22}/></span><div><h3>Responsável</h3><p>Conta ainda não configurada</p></div><Button variant="outline" asChild><Link to="/login">Entrar <ArrowRight/></Link></Button></div><div className="settings-row"><span className="feature-icon"><Smartphone size={22}/></span><div><h3>Dois aparelhos, por consentimento</h3><p>0 vinculados · 2 espaços reservados · sem adicionar terceiros</p></div><Status>2 / 2 previstos</Status></div></section><section className="settings-section"><SectionHeading title="Preferências do painel"/><div className="settings-row"><span className="feature-icon">{dark ? <Moon size={22}/> : <Sun size={22}/>}</span><div><h3>Tema escuro</h3><p>Uma apresentação mais confortável para você.</p></div><Switch aria-label="Tema escuro" checked={dark} onCheckedChange={toggleTheme}/></div><div className="settings-row"><span className="feature-icon"><Smartphone size={22}/></span><div><h3>Instalar no Android</h3><p>No Chrome, abra o menu e escolha “Adicionar à tela inicial”. Sem modo offline.</p></div><Status kind="safe">Painel web</Status></div></section><section className="settings-section"><SectionHeading title="Seus dados, suas escolhas"/><div className="settings-row"><span className="feature-icon"><Download size={22}/></span><div><h3>Exportar demonstração</h3><p>Baixe os exemplos deste protótipo. Exportação de dados reais: planejada.</p></div><Button variant="outline" size="icon" aria-label="Exportar dados demonstrativos" onClick={exportDemo}><Download/></Button></div><div className="settings-row"><span className="feature-icon destructive-icon"><Trash2 size={22}/></span><div><h3>Limpar a prévia da família</h3><p>Restaura o nome local. Exclusão de dados reais: planejada.</p></div><Button variant="outline" size="icon" aria-label="Limpar prévia da família" onClick={() => setDialog(true)}><Trash2/></Button></div><div className="settings-row"><span className="feature-icon"><ShieldCheck size={22}/></span><div><h3>Trilha de consentimento</h3><p>Nenhum consentimento real registrado.</p></div><Button variant="ghost" size="icon" asChild><Link to="/privacidade" aria-label="Ver compromissos de consentimento"><ChevronRight/></Link></Button></div></section>{notice && <p className="notice" role="status">{notice}</p>}<Dialog open={dialog} onOpenChange={setDialog}><DialogContent><DialogHeader><DialogTitle>Limpar a prévia?</DialogTitle><DialogDescription>O nome demonstrativo voltará ao padrão. Não há dados de aparelhos ou conta real para excluir.</DialogDescription></DialogHeader><div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setDialog(false)}>Cancelar</Button><Button variant="destructive" onClick={() => { setFamilyName("Minha família"); setName("Minha família"); setNotice("Prévia restaurada. Nenhum dado real foi excluído."); setDialog(false); }}>Limpar prévia</Button></div></DialogContent></Dialog></>;
}
export function PairingScreen({ deviceId }: { deviceId: string }) {
  const device = devices.find(d => d.id === deviceId) ?? devices[0];
  const [invite, setInvite] = useState<PairingInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  async function generateInvite() {
    setBusy(true); setError(""); setInvite(null); setCopied(false);
    try { setInvite(await createPairingInvite()); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível gerar o convite."); }
    finally { setBusy(false); }
  }
  async function copyCode() {
    if (!invite?.pairing_code) return;
    try { await navigator.clipboard.writeText(invite.pairing_code); setCopied(true); }
    catch { setError("Não foi possível copiar automaticamente. Selecione o código e copie manualmente."); }
  }
  const expiry = invite ? new Date(invite.expires_at).toLocaleString("pt-BR") : "";
  return <><Button variant="link" asChild className="back-link"><Link to="/dispositivos"><ArrowLeft/>Voltar aos dispositivos</Link></Button>
    <PageHeading eyebrow="VÍNCULO COM CONSENTIMENTO" title="Vincular um aparelho" description={`Gere um convite temporário para ${device.name}. O código só poderá ser usado uma vez.`} action={<Status kind="safe">Convite protegido</Status>}/>
    <div className="pairing-content"><div className="pairing-copy"><span className="feature-icon"><QrCode size={24}/></span><h2>Convite de uso único</h2><p>O código é gerado pelo Supabase, expira em 10 minutos e não concede acesso à câmera, ao microfone ou à localização. A pessoa deverá confirmar o vínculo no próprio Android.</p><ul className="check-list"><li><Check/>Máximo de dois aparelhos ativos</li><li><Check/>Código temporário e de uso único</li><li><Check/>Revogação pelo responsável</li><li><Check/>Sem ativação automática de sensores</li></ul>
      <Button onClick={generateInvite} disabled={busy}>{busy ? "Gerando convite..." : invite ? "Gerar novo código" : "Gerar código de pareamento"} <ArrowRight/></Button>
      {error && <div className="login-feedback" role="alert"><Info size={20}/><p>{error}</p></div>}
    </div><div className="demo-code">{invite ? <><Status kind="safe">Convite real criado</Status><strong className="pairing-code">{invite.pairing_code}</strong><Button variant="outline" onClick={copyCode}>{copied ? <Check/> : <QrCode/>}{copied ? "Código copiado" : "Copiar código"}</Button><p>Válido até: {expiry}</p><small>Compartilhe somente com a pessoa que está com o aparelho. O código será consumido no primeiro resgate.</small></> : <><div className="qr-illustration" aria-label="Convite ainda não gerado"><QrCode size={124} strokeWidth={1}/></div><Status kind="demo">Aguardando geração</Status><p>Nenhum código ativo nesta tela.</p><small>Gere o convite quando estiver pronto para parear o Android.</small></>}</div></div>
    <div className="notice mt-5"><Info size={19}/><p>Esta etapa registra apenas o vínculo do dispositivo. O compartilhamento de localização já possui fluxo próprio. A solicitação e o aceite no Android precedem a conexão WebRTC. A transmissão e a gravação opcional no computador estão implementadas nesta branch, aguardando validação no aparelho físico.</p></div>
  </>;
}
export function LoginScreen() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    if (accessToken && refreshToken) {
      const finishLogin = async () => {
        try {
          const base = String(import.meta.env.VITE_SUPABASE_URL || "").replace(/\/$/, "");
          const key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || "");
          const response = await fetch(`${base}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${accessToken}` } });
          if (!response.ok) throw new Error("Não foi possível validar a conta.");
          const user = await response.json();
          const expiresIn = Number(params.get("expires_in") || 3600);
          sessionStorage.setItem("familia-segura-auth-session", JSON.stringify({
            access_token: accessToken, refresh_token: refreshToken, user,
            token_type: params.get("token_type") || "bearer",
            expires_in: expiresIn, expires_at: Math.floor(Date.now() / 1000) + expiresIn,
          }));
          window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
          window.location.replace("/");
        } catch {
          sessionStorage.removeItem("familia-segura-auth-session");
          window.location.replace("/login");
        }
      };
      void finishLogin();
    }
  }, []);

  const [signup, setSignup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const { dark, toggleTheme } = useFamilyDemo();

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email") || "").trim().toLowerCase();
    const password = String(form.get("password") || "");
    const name = String(form.get("name") || "").trim();
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) {
      setMessage("A conexão com o Supabase ainda não está configurada. Confira VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY no Vercel.");
      return;
    }
    setBusy(true);
    try {
      const baseUrl = url.endsWith("/") ? url.slice(0, -1) : url;
      const redirect = `${window.location.origin}/login`;
      const endpoint = signup
        ? `/auth/v1/signup?redirect_to=${encodeURIComponent(redirect)}`
        : "/auth/v1/token?grant_type=password";
      const response = await fetch(`${baseUrl}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: key },
        body: JSON.stringify(signup ? { email, password, data: { full_name: name } } : { email, password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = data.msg || data.message || data.error_description || data.error || "Não foi possível concluir a solicitação.";
        throw new Error(detail);
      }
      if (signup && !data.access_token) {
        setMessage("Cadastro enviado! Verifique seu e-mail para confirmar a conta. Depois volte aqui e entre.");
      } else if (data.access_token) {
        sessionStorage.setItem("familia-segura-auth-session", JSON.stringify(data));
        window.location.assign("/");
      } else {
        setMessage("Resposta inesperada do serviço de autenticação. Tente novamente.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Falha ao conectar com o serviço. Confira sua internet e tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="login-page"><header><Link to="/" className="login-brand"><span className="brand-mark"><ShieldCheck/></span>Família Segura</Link><Button variant="ghost" size="icon" aria-label={dark ? "Usar tema claro" : "Usar tema escuro"} onClick={toggleTheme}>{dark ? <Sun/> : <Moon/>}</Button></header><main className="login-content"><span className="login-emblem"><ShieldCheck size={39}/></span><Status kind="safe">Acesso protegido</Status><h1>{signup ? "O cuidado começa aqui." : "Seu espaço de confiança."}</h1><p>{signup ? "Crie a conta responsável pela sua família." : "Entre para acessar seu espaço familiar."}</p><div className="login-tabs"><Button variant={!signup ? "secondary" : "ghost"} onClick={() => { setSignup(false); setMessage(""); }}>Entrar</Button><Button variant={signup ? "secondary" : "ghost"} onClick={() => { setSignup(true); setMessage(""); }}>Criar conta</Button></div><form onSubmit={submit}>{signup && <label>Nome do responsável<Input name="name" autoComplete="name" placeholder="Como podemos chamar você?" required maxLength={80}/></label>}<label>E-mail<div className="input-icon"><Mail size={17}/><Input name="email" type="email" autoComplete="email" placeholder="seu@email.com" required/></div></label><label>Senha<div className="input-icon"><KeyRound size={17}/><Input name="password" type={showPassword ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} minLength={8} placeholder="Pelo menos 8 caracteres" required/><Button variant="ghost" size="icon" type="button" aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"} onClick={() => setShowPassword(!showPassword)}><Eye/></Button></div></label>{signup && <label className="consent-checkbox"><input type="checkbox" required/><span>Concordo em criar uma conta e aceito os termos de uso e a política de privacidade.</span></label>}<Button className="w-full" type="submit" disabled={busy}>{busy ? "Aguarde..." : signup ? "Criar minha conta" : "Entrar"}<ArrowRight/></Button>{message && <div className="login-feedback" role="alert"><Info size={22}/><p>{message}</p></div>}<p className="helper login-disclaimer">Sua senha é enviada diretamente ao Supabase por conexão segura. Nunca compartilhe sua senha.</p></form><div className="login-divider"><span>privacidade e segurança</span></div><Button variant="outline" className="w-full" asChild><Link to="/privacidade">Conhecer as permissões <ArrowRight/></Link></Button><p className="login-privacy"><LockKeyhole size={14}/>Acesso individual e protegido.</p></main><footer>Painel web Família Segura</footer></div>;
}
