import { useEffect, useMemo, useRef, useState } from "react";
import { listFamilyDevices, listFamilyLocations, type DeviceLocation, type FamilyDevice } from "@/lib/family-link-api";
import { Button } from "@/components/ui/button";
import { PageHeading, EmptyState } from "@/components/familia/primitives";
import { toast } from "sonner";

declare global { interface Window { L?: any } }
const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";

function dayKey(value: string) {
  const d = new Date(value);
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
}
function loadLeaflet() {
  return new Promise<void>((resolve,reject) => {
    if (window.L) return resolve();
    if (!document.querySelector('link[data-leaflet="1"]')) {
      const link=document.createElement("link"); link.rel="stylesheet"; link.href=LEAFLET_CSS; link.dataset.leaflet="1"; document.head.appendChild(link);
    }
    const existing=document.querySelector<HTMLScriptElement>('script[data-leaflet="1"]');
    if (existing) { existing.addEventListener("load",()=>resolve(),{once:true}); existing.addEventListener("error",()=>reject(new Error("Não foi possível carregar o mapa.")),{once:true}); return; }
    const script=document.createElement("script"); script.src=LEAFLET_JS; script.async=true; script.dataset.leaflet="1";
    script.onload=()=>resolve(); script.onerror=()=>reject(new Error("Não foi possível carregar a biblioteca do mapa.")); document.head.appendChild(script);
  });
}

export function LocationMapScreen() {
  const [points,setPoints]=useState<DeviceLocation[]>([]);
  const [devices,setDevices]=useState<FamilyDevice[]>([]);
  const [selectedDevice,setSelectedDevice]=useState("all");
  const [date,setDate]=useState("");
  const [from,setFrom]=useState("00:00");
  const [to,setTo]=useState("23:59");
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const [selected,setSelected]=useState(0);
  const [address,setAddress]=useState("");
  const [playing,setPlaying]=useState(false);
  const mapEl=useRef<HTMLDivElement>(null);
  const mapRef=useRef<any>(null);
  const layerRef=useRef<any>(null);

  async function refresh() {
    setBusy(true); setError("");
    try {
      const [p,d]=await Promise.all([listFamilyLocations(),listFamilyDevices()]);
      setPoints(p); setDevices(d.filter(x=>!x.revoked_at));
      if (!date && p.length) setDate(dayKey(p[0].recorded_at));
    } catch(e) { const msg=e instanceof Error?e.message:"Falha ao consultar o histórico."; setError(msg); }
    finally { setBusy(false); }
  }
  useEffect(()=>{ void refresh(); const id=window.setInterval(()=>void refresh(),30000); return ()=>window.clearInterval(id); },[]);
  const days=useMemo(()=>Array.from(new Set(points.map(p=>dayKey(p.recorded_at)))).sort().reverse(),[points]);
  const filtered=useMemo(()=>points.filter(p=>(selectedDevice==="all"||p.device_link_id===selectedDevice)&&dayKey(p.recorded_at)===date).filter(p=>{const t=new Date(p.recorded_at).toLocaleTimeString("pt-BR",{hour:"2-digit",minute:"2-digit",hour12:false});return t>=from&&t<=to;}).sort((a,b)=>Date.parse(a.recorded_at)-Date.parse(b.recorded_at)),[points,selectedDevice,date,from,to]);

  useEffect(()=>{
    let cancelled=false;
    loadLeaflet().then(()=>{
      if(cancelled||!mapEl.current||!window.L)return;
      const L=window.L;
      if(!mapRef.current){mapRef.current=L.map(mapEl.current,{zoomControl:true}).setView([-23.612,-46.897],15);L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(mapRef.current);layerRef.current=L.layerGroup().addTo(mapRef.current);}
      const layer=layerRef.current; layer.clearLayers();
      if(filtered.length){
        const latlngs=filtered.map(p=>[p.latitude,p.longitude]);
        L.polyline(latlngs,{color:"#2563eb",weight:5,opacity:.9}).addTo(layer);
        filtered.forEach((p,i)=>{
          const marker=L.circleMarker([p.latitude,p.longitude],{radius:i===0||i===filtered.length-1?8:5,color:i===0?"#16a34a":i===filtered.length-1?"#dc2626":"#2563eb",fillOpacity:.95}).addTo(layer);
          marker.bindPopup('<b>'+ (i===0?"Início":i===filtered.length-1?"Último ponto":"Ponto "+(i+1)) +'</b><br>'+new Date(p.recorded_at).toLocaleString("pt-BR")+'<br>Precisão: '+(p.accuracy_m==null?"não informada":"±"+Math.round(p.accuracy_m)+" m"));
          marker.on("click",()=>setSelected(i));
        });
        mapRef.current.fitBounds(L.latLngBounds(latlngs).pad(.18),{maxZoom:17});
      }
      setTimeout(()=>mapRef.current?.invalidateSize(),100);
    }).catch(e=>setError(e instanceof Error?e.message:"Mapa indisponível."));
    return ()=>{cancelled=true;};
  },[filtered]);

  useEffect(()=>{
    if(!playing||filtered.length<2)return;
    const timer=window.setInterval(()=>setSelected(v=>{if(v>=filtered.length-1){setPlaying(false);return 0;}return v+1;}),1200);
    return ()=>window.clearInterval(timer);
  },[playing,filtered.length]);

  useEffect(()=>{
    const p=filtered[selected]; if(!p){setAddress("");return;}
    setAddress("Consultando endereço aproximado…");
    const timer=window.setTimeout(async()=>{
      try {
        const url="https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat="+p.latitude+"&lon="+p.longitude+"&zoom=18&addressdetails=1";
        const r=await fetch(url,{headers:{Accept:"application/json"}});
        if(!r.ok)throw new Error();
        const d=await r.json(); setAddress(d.display_name||"Endereço não identificado");
      } catch {setAddress("Endereço indisponível; confira o ponto no mapa.");}
    },700);
    return ()=>window.clearTimeout(timer);
  },[filtered,selected]);

  const active=filtered[selected]??null;
  const openPoint=()=>{if(active)window.open("https://www.google.com/maps?q="+active.latitude+","+active.longitude,"_blank","noopener,noreferrer");};
  return <>
    <PageHeading title="Mapa e histórico de rotas" description="Consulte os pontos GPS reais, ruas próximas e horários registrados." action={<Button variant="outline" onClick={()=>void refresh()} disabled={busy}>Atualizar</Button>}/>
    {error&&<div className="notice" role="alert">{error}</div>}
    <section className="plain-section">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-sm font-medium">Dispositivo<select className="mt-1 w-full rounded-md border bg-background p-2" value={selectedDevice} onChange={e=>setSelectedDevice(e.target.value)}><option value="all">Todos os aparelhos</option>{devices.map(d=><option key={d.id} value={d.id}>{d.device_label||"Android"}</option>)}</select></label>
        <label className="text-sm font-medium">Data<select className="mt-1 w-full rounded-md border bg-background p-2" value={date} onChange={e=>setDate(e.target.value)}><option value="">Selecione</option>{days.map(d=><option key={d} value={d}>{new Date(d+"T12:00:00").toLocaleDateString("pt-BR")}</option>)}</select></label>
        <label className="text-sm font-medium">Horário inicial<input className="mt-1 w-full rounded-md border bg-background p-2" type="time" value={from} onChange={e=>setFrom(e.target.value)}/></label>
        <label className="text-sm font-medium">Horário final<input className="mt-1 w-full rounded-md border bg-background p-2" type="time" value={to} onChange={e=>setTo(e.target.value)}/></label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm"><span>{filtered.length} pontos encontrados</span><span className="text-muted-foreground">· GPS original, sem deslocar os pontos para as ruas</span></div>
      {busy?<div className="notice mt-4">Carregando histórico de localização…</div>:filtered.length===0?<EmptyState title="Nenhum ponto neste filtro" description="Escolha outra data, horário ou dispositivo. Os dados aparecem após a sincronização do Samsung."/>:<>
        <div ref={mapEl} className="mt-4 w-full rounded-xl border" style={{height:500,zIndex:0}} aria-label="Mapa interativo do histórico GPS"/>
        <div className="mt-3 flex flex-wrap items-center gap-2"><Button size="sm" onClick={()=>{setSelected(0);setPlaying(v=>!v);}} disabled={filtered.length<2}>{playing?"Pausar reprodução":"Reproduzir trajeto"}</Button><input aria-label="Percorrer pontos do histórico" className="min-w-40 flex-1" type="range" min={0} max={filtered.length-1} value={Math.min(selected,filtered.length-1)} onChange={e=>{setPlaying(false);setSelected(Number(e.target.value));}}/><span className="text-sm text-muted-foreground">{selected+1}/{filtered.length}</span></div>
        {active&&<article className="device-card mt-3"><div className="flex flex-wrap items-center justify-between gap-2"><strong>{selected===0?"Início do registro":selected===filtered.length-1?"Último registro":"Ponto "+(selected+1)}</strong><span className="text-sm text-muted-foreground">{new Date(active.recorded_at).toLocaleString("pt-BR")}</span></div><p className="mt-2 text-sm">{address}</p><p className="text-sm">{active.latitude.toFixed(6)}, {active.longitude.toFixed(6)} · precisão {active.accuracy_m==null?"não informada":"±"+Math.round(active.accuracy_m)+" m"} · fonte {active.provider}</p><Button className="mt-2" size="sm" variant="outline" onClick={openPoint}>Abrir ponto no Google Maps</Button></article>}
      </>}
      <p className="helper mt-3">A linha conecta os registros GPS na ordem em que foram recebidos. O endereço é aproximado pela base OpenStreetMap; precisão GPS é a informada pelo Android. Não é possível afirmar a rua exata entre dois pontos sem amostras intermediárias.</p>
    </section>
  </>;
}
