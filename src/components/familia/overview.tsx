import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowRight, Bell, CircleCheck, Info, Plus, ShieldCheck, Smartphone, Users, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { listFamilyDevices, listFamilyLocations, type FamilyDevice, type DeviceLocation } from "@/lib/family-link-api";
import { PageHeading, SectionHeading, Status } from "./primitives";

export function Overview() {
  const [devices, setDevices] = useState<FamilyDevice[]>([]);
  const [locations, setLocations] = useState<DeviceLocation[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  async function load() {
    try {
      const [linked, points] = await Promise.all([listFamilyDevices(), listFamilyLocations()]);
      setDevices(linked);
      setLocations(points);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível carregar os dados reais do espaço.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void load(); const timer = window.setInterval(() => void load(), 30000); return () => window.clearInterval(timer); }, []);
  const active = devices.filter(d => !d.revoked_at);
  const revoked = devices.filter(d => Boolean(d.revoked_at));
  const recent = active.filter(d => d.last_seen_at && Date.now() - new Date(d.last_seen_at).getTime() <= 45 * 60 * 1000);
  const latestPoint = locations[0];
  return <>
    <PageHeading title="Visão geral da família" description="Informações sincronizadas dos aparelhos vinculados, sem dados demonstrativos." action={<Button asChild><Link to="/vinculo" search={{ device: "galaxy-j6" }}><Plus/>Vincular dispositivo</Link></Button>}/>
    <section className="welcome-band"><div className="welcome-emblem"><ShieldCheck size={30}/></div><div><div className="welcome-title"><h2>Mais segurança. Sempre com consentimento.</h2><Status kind="safe">Privacidade primeiro</Status></div><p>Este painel apresenta apenas informações recebidas dos aparelhos autorizados.</p><Link to="/privacidade">Consultar permissões <ArrowRight size={14}/></Link></div><div className="welcome-art" aria-hidden="true"><div className="art-phone"><Smartphone size={50}/><Users className="art-heart" size={22}/></div><div className="art-shield"><ShieldCheck size={37}/></div></div></section>
    {error && <div className="notice"><Info size={19}/><p>{error}</p></div>}
    <div className="summary-grid">
      <div className="summary-item"><span className="summary-icon"><Smartphone/></span><div><p>Vínculos ativos</p><strong>{busy ? "—" : active.length} <span>/ 2</span></strong><small>{revoked.length} revogado(s) no histórico</small></div></div>
      <div className="summary-item"><span className="summary-icon summary-coral"><ShieldCheck/></span><div><p>Com sinal recente</p><strong>{busy ? "—" : recent.length}</strong><small>Últimos 45 minutos</small></div></div>
      <div className="summary-item"><span className="summary-icon summary-blue"><MapPin/></span><div><p>Pontos GPS recebidos</p><strong>{busy ? "—" : locations.length}</strong><small>{latestPoint ? `Último: ${new Date(latestPoint.recorded_at).toLocaleString("pt-BR")}` : "Nenhum ponto sincronizado"}</small></div></div>
    </div>
    <section className="devices-section"><SectionHeading title="Dispositivos ativos" subtitle="Atualização automática a cada 30 segundos." action={<Button variant="outline" size="sm" onClick={() => void load()}>Atualizar</Button>}/>
      {busy ? <div className="notice"><Info size={18}/><p>Consultando aparelhos…</p></div> : active.length === 0 ? <div className="empty-state"><p>Nenhum aparelho ativo vinculado.</p><Button asChild><Link to="/vinculo" search={{ device: "galaxy-j6" }}>Vincular aparelho</Link></Button></div> :
        <div className="device-grid">{active.map(d => {
          const isRecent = Boolean(d.last_seen_at && Date.now() - new Date(d.last_seen_at).getTime() <= 45 * 60 * 1000);
          const connection = d.status?.connection_type === "wifi" ? "Wi-Fi" : d.status?.connection_type === "mobile" ? "Dados móveis" : d.status?.connection_type === "none" ? "Sem internet" : d.status?.connection_type === "ethernet" ? "Ethernet" : "Não informado";
          return <article className="device-card" key={d.id}><div className="device-card-top"><span className="device-icon"><Smartphone size={25}/></span><Status kind={isRecent ? "safe" : "demo"}>{isRecent ? "Sinal recente" : "Sem sinal recente"}</Status></div><h3>{d.device_label || "Android"}</h3><p>{(d.platform || "android").toUpperCase()} · {connection}</p><p>Último contato: {d.last_seen_at ? new Date(d.last_seen_at).toLocaleString("pt-BR") : "Ainda não recebido"}</p><div className="detail-stats"><div><span>Bateria</span><strong>{d.status?.battery_percent != null ? `${d.status.battery_percent}%` : "—"}</strong><small>{d.status?.is_charging ? "Carregando" : "Estado não informado"}</small></div><div><span>Vínculo</span><strong>Ativo</strong><small>Desde {new Date(d.linked_at).toLocaleDateString("pt-BR")}</small></div></div></article>;
        })}</div>}
    </section>
    <div className="overview-bottom"><section className="location-section"><SectionHeading title="Localização sincronizada" action={<Button variant="link" size="sm" asChild><Link to="/mapa">Abrir mapa e histórico <ArrowRight size={14}/></Link></Button>}/><div className="device-card">{latestPoint ? <><div className="device-card-top"><MapPin/><Status kind="safe">Ponto recebido</Status></div><strong>{latestPoint.latitude.toFixed(6)}, {latestPoint.longitude.toFixed(6)}</strong><p>Registrado em {new Date(latestPoint.recorded_at).toLocaleString("pt-BR")}</p><p>Precisão: {latestPoint.accuracy_m != null ? `±${Math.round(latestPoint.accuracy_m)} metros` : "Não informada"}</p></> : <><MapPin/><p>Nenhuma localização foi sincronizada ainda.</p><p className="helper">Pontos coletados offline só aparecem no painel depois que o aparelho recuperar a internet e concluir o envio.</p></>}</div></section><section className="alerts-section"><SectionHeading title="Estado do serviço" action={<Status kind="safe">Dados reais</Status>}/><div className="alert-list"><div className="alert-row"><span className="alert-icon"><CircleCheck size={19}/></span><div><strong>Atualização automática</strong><p>O painel consulta os dados periodicamente enquanto estiver aberto.</p></div></div><div className="alert-empty-note"><Bell size={16}/><span>Alertas reais serão exibidos quando houver eventos registrados pelo sistema.</span></div><Button variant="ghost" asChild className="all-alerts"><Link to="/dispositivos">Gerenciar aparelhos <ArrowRight size={15}/></Link></Button></div></section></div>
    <div className="consent-footnote"><ShieldCheck size={16}/><p>Dados exibidos conforme permissões concedidas. O usuário do aparelho pode interromper o compartilhamento a qualquer momento.</p></div>
  </>;
}
