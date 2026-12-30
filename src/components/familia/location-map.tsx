import { useEffect, useMemo, useRef, useState } from "react";
import { listFamilyLocations, type DeviceLocation } from "@/lib/family-link-api";
import { Button } from "@/components/ui/button";

declare global { interface Window { L?: any } }

type Props = { points: DeviceLocation[]; deviceId: string; selectedDay: string; onLivePoints?: (points: DeviceLocation[]) => void };

let leafletPromise: Promise<void> | null = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (!leafletPromise) leafletPromise = new Promise((resolve, reject) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(css);
    const script = document.createElement("script"); script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; script.async = true;
    script.onload = () => resolve(); script.onerror = () => { leafletPromise = null; reject(new Error("Não foi possível carregar o mapa interativo.")); }; document.head.appendChild(script);
  });
  return leafletPromise;
}

export function LocationMap({ points, deviceId, selectedDay, onLivePoints }: Props) {
  const element = useRef<HTMLDivElement>(null);
  const map = useRef<any>(null);
  const route = useRef<any>(null);
  const markers = useRef<any[]>([]);
  const layer = useRef<any>(null);
  const [mode, setMode] = useState<"satellite"|"hybrid"|"street">("satellite");
  const [live, setLive] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [mapError, setMapError] = useState("");
  const [mapReady, setMapReady] = useState(false);
  const onLivePointsRef = useRef(onLivePoints);
  useEffect(() => { onLivePointsRef.current = onLivePoints; }, [onLivePoints]);
  const [playing, setPlaying] = useState(false);
  const [playIndex, setPlayIndex] = useState(0);
  const ordered = useMemo(() => [...points].sort((a,b) => new Date(a.recorded_at).getTime()-new Date(b.recorded_at).getTime()), [points]);

  useEffect(() => {
    let cancelled = false;
    loadLeaflet().then(() => {
      if (cancelled || !element.current || map.current) return;
      const L = window.L;
      const instance = L.map(element.current, { zoomControl: true, preferCanvas: true }).setView([-23.60,-46.92], 13);
      map.current = instance;
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics" }).addTo(instance);
      layer.current = L.layerGroup().addTo(instance);
      instance.whenReady(() => { instance.invalidateSize(); setMapReady(true); });
    }).catch(e => setMapError(e instanceof Error ? e.message : "Erro ao abrir o mapa."));
    return () => { cancelled = true; if (map.current) { map.current.remove(); map.current = null; } };
  }, []);

  useEffect(() => {
    if (!map.current || !window.L || !mapReady) return;
    const L = window.L;
    if (layer.current) layer.current.remove();
    const group = L.layerGroup();
    const imagery = L.tileLayer(mode === "street" ? "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" : "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: mode === "street" ? "© OpenStreetMap contributors" : "Tiles © Esri — Source: Esri, Maxar, Earthstar Geographics" });
    imagery.addTo(map.current);
    if (mode === "hybrid") L.tileLayer("https://{s}.basemaps.cartocdn.com/light_only_labels/{z}/{x}/{y}{r}.png", { maxZoom: 19, attribution: "© OpenStreetMap © CARTO", pane: "overlayPane" }).addTo(map.current);
    layer.current = group;
  }, [mode, mapReady]);

  useEffect(() => {
    if (!map.current || !window.L) return;
    const L = window.L;
    if (route.current) route.current.remove();
    markers.current.forEach(m => m.remove()); markers.current = [];
    if (!ordered.length) return;
    const shown = playing ? ordered.slice(0, Math.max(1, playIndex + 1)) : ordered;
    route.current = L.polyline(shown.map(p => [p.latitude,p.longitude]), { color: "#22d3ee", weight: 5, opacity: .9, lineCap: "round" }).addTo(map.current);
    const first = shown[0], last = shown[shown.length-1];
    markers.current.push(L.circleMarker([first.latitude,first.longitude], { radius: 8, color: "#fff", weight: 2, fillColor: "#16a34a", fillOpacity: 1 }).bindPopup("Início · " + new Date(first.recorded_at).toLocaleString("pt-BR")).addTo(map.current));
    if (shown.length > 1) markers.current.push(L.circleMarker([last.latitude,last.longitude], { radius: 9, color: "#fff", weight: 2, fillColor: "#ef4444", fillOpacity: 1 }).bindPopup("Último ponto · " + new Date(last.recorded_at).toLocaleString("pt-BR") + "<br>Precisão: " + (last.accuracy_m == null ? "não informada" : "±" + Math.round(last.accuracy_m) + " m")).addTo(map.current));
    if (!live && !playing) map.current.fitBounds(route.current.getBounds(), { padding: [36,36], maxZoom: 17 });
    else map.current.panTo([last.latitude,last.longitude], { animate: true });
  }, [ordered, live, playing, playIndex, mapReady]);

  useEffect(() => {
    if (!live) return;
    let active = true;
    const refresh = async () => { try { const fresh = await listFamilyLocations(); if (!active) return; onLivePointsRef.current?.(fresh); setLastSync(new Date()); } catch { /* preserve last good position */ } };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [live]);

  useEffect(() => {
    if (!playing) return;
    if (playIndex >= ordered.length - 1) { setPlaying(false); return; }
    const timer = window.setTimeout(() => setPlayIndex(i => i + 1), 650);
    return () => window.clearTimeout(timer);
  }, [playing, playIndex, ordered.length]);

  return <div className="mt-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant={mode === "satellite" ? "default" : "outline"} onClick={() => setMode("satellite")}>Satélite</Button>
        <Button size="sm" variant={mode === "hybrid" ? "default" : "outline"} onClick={() => setMode("hybrid")}>Híbrido</Button>
        <Button size="sm" variant={mode === "street" ? "default" : "outline"} onClick={() => setMode("street")}>Ruas</Button>
      </div>
      <Button size="sm" variant={live ? "default" : "outline"} onClick={() => { setLive(v => !v); setPlaying(false); }}>{live ? "● Ao vivo ativado" : "Acompanhar ao vivo"}</Button>
    </div>
    <div ref={element} role="application" aria-label="Mapa interativo do histórico de localização" style={{ width:"100%", height:460, borderRadius:16, overflow:"hidden", border:"1px solid var(--border)", background:"#17212b" }}/>
    {mapError && <p className="text-sm text-destructive">{mapError}</p>}
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span>{live ? "Consulta automática a cada 15 segundos; depende da conexão e do envio do Samsung." : "Histórico pausado — use Acompanhar ao vivo para buscar novos registros."}</span>
      <span>{lastSync ? "Consulta: " + lastSync.toLocaleTimeString("pt-BR") : "Sem consulta ao vivo nesta sessão"}</span>
    </div>
    {ordered.length > 1 && <div className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
      <Button size="sm" variant="outline" onClick={() => { setPlayIndex(0); setPlaying(v => !v); }}>{playing ? "Pausar reprodução" : "Reproduzir trajeto"}</Button>
      <input aria-label="Posição da reprodução do trajeto" type="range" min={0} max={ordered.length-1} value={Math.min(playIndex,ordered.length-1)} onChange={e => { setPlaying(false); setPlayIndex(Number(e.target.value)); }} className="min-w-32 flex-1"/>
      <span className="text-xs text-muted-foreground">{new Date(ordered[Math.min(playIndex,ordered.length-1)].recorded_at).toLocaleTimeString("pt-BR")}</span>
    </div>}
  </div>;
}
