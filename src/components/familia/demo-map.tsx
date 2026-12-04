import { useState } from "react";
import { Layers, Minus, Plus, LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Status } from "./primitives";
export function DemoMap({ expanded = false }: { expanded?: boolean }) {
  const [zoom, setZoom] = useState(1);
  const [parks, setParks] = useState(true);
  return <div className={`demo-map ${expanded ? "map-expanded" : ""}`}>
    <svg viewBox="0 0 900 420" preserveAspectRatio="xMidYMid slice" role="img" aria-label="Mapa ilustrativo fictício, sem coordenadas ou localização real">
      <defs><pattern id="blocks" width="120" height="100" patternUnits="userSpaceOnUse"><rect className="map-block" x="8" y="8" width="104" height="84" rx="6"/><path className="map-road-small" d="M0 0H120M0 0V100"/></pattern></defs>
      <g transform={`translate(${450 - 450 * zoom} ${210 - 210 * zoom}) scale(${zoom})`}>
        <rect className="map-base" width="900" height="420"/><rect width="900" height="420" fill="url(#blocks)"/>
        {parks && <g className="map-park"><path d="M45 15h195v125H45z"/><path d="M665 245h165v150H665z"/><path d="M350 310h150v110H350z"/></g>}
        <path className="map-water" d="M640 -40C550 70 670 150 610 245S540 370 590 460H680C620 345 705 295 700 200S640 90 735 -40Z"/>
        <g className="map-road"><path d="M-50 270L960 100"/><path d="M250 -30L380 450"/><path d="M-20 170H950"/><path d="M-20 350H950"/><path d="M510 -30V450"/></g>
        <g className="map-road-center"><path d="M-50 270L960 100"/><path d="M250 -30L380 450"/></g>
        <g className="map-label"><text x="77" y="79">PARQUE ILUSTRATIVO</text><text x="698" y="322">ÁREA VERDE</text><text x="95" y="323">CENÁRIO FICTÍCIO</text></g>
      </g>
    </svg>
    <div className="map-badge"><Status kind="demo">Mapa demonstrativo</Status></div>
    <div className="map-controls"><Button variant="outline" size="icon" aria-label="Ampliar mapa fictício" onClick={() => setZoom(Math.min(1.8, zoom + .2))}><Plus/></Button><Button variant="outline" size="icon" aria-label="Reduzir mapa fictício" onClick={() => setZoom(Math.max(1, zoom - .2))}><Minus/></Button><Button variant="outline" size="icon" aria-label="Alternar áreas verdes ilustrativas" aria-pressed={parks} onClick={() => setParks(!parks)}><Layers/></Button></div>
    <div className="map-empty"><span className="map-marker"><LocateFixed size={23}/></span><strong>Aguardando o primeiro vínculo</strong><span>Nenhuma localização real disponível</span></div>
    <div className="map-caption"><span className="live-dot"/>Dados fictícios · nenhum aparelho está sendo localizado</div>
  </div>;
}