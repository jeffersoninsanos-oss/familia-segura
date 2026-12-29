import { useEffect, useRef, useState } from "react";
import { getTurnIceServers, readDeviceMediaSignals, writeDeviceMediaSignal } from "@/lib/family-link-api";
import { Button } from "@/components/ui/button";

type Props = { sessionId: string; onClose?: () => void };

export function RemoteMediaViewer({ sessionId, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastSignalRef = useRef(0);
  const queuedIceRef = useRef<RTCIceCandidateInit[]>([]);
  const [status, setStatus] = useState("Aguardando início da conexão…");
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let offerSent = false;
    const start = async () => {
      setBusy(true); setError("");
      try {
        const iceServers = await getTurnIceServers();
        if (cancelled) return;
        const pc = new RTCPeerConnection({ iceServers });
        peerRef.current = pc;
        pc.addTransceiver("video", { direction: "recvonly" });
        pc.addTransceiver("audio", { direction: "recvonly" });
        pc.ontrack = (event) => {
          if (videoRef.current && event.streams[0]) {
            videoRef.current.srcObject = event.streams[0];
            void videoRef.current.play().catch(() => setStatus("Toque em reproduzir para ouvir e ver a transmissão."));
          }
          setStatus("Mídia recebida do Samsung.");
        };
        pc.onconnectionstatechange = () => {
          const state = pc.connectionState;
          setStatus(state === "connected" ? "Conectado — áudio e vídeo recebidos." : "Conexão: " + state);
          setConnected(state === "connected");
        };
        pc.onicecandidate = (event) => {
          if (!event.candidate) return;
          const candidate = event.candidate.toJSON();
          if (!offerSent) queuedIceRef.current.push(candidate);
          else void writeDeviceMediaSignal(sessionId, "ice", candidate).catch((e) => setError(e instanceof Error ? e.message : "Falha ao enviar ICE."));
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await writeDeviceMediaSignal(sessionId, "offer", {
          type: "offer",
          sdp: offer.sdp,
          iceServers,
        });
        offerSent = true;
        for (const candidate of queuedIceRef.current.splice(0)) {
          await writeDeviceMediaSignal(sessionId, "ice", candidate as Record<string, unknown>);
        }
        setStatus("Oferta enviada. Aguardando o Samsung responder…");
        timerRef.current = window.setInterval(async () => {
          if (cancelled) return;
          try {
            const signals = await readDeviceMediaSignals(sessionId, lastSignalRef.current);
            for (const signal of signals) {
              lastSignalRef.current = Math.max(lastSignalRef.current, signal.signal_id);
              if (signal.sender !== "device") continue;
              if (signal.signal_type === "answer" && typeof signal.payload.sdp === "string" && pc.signalingState !== "stable") {
                await pc.setRemoteDescription({ type: "answer", sdp: signal.payload.sdp });
                setStatus("Resposta recebida. Negociando mídia…");
              } else if (signal.signal_type === "ice") {
                try { await pc.addIceCandidate(signal.payload as RTCIceCandidateInit); } catch { /* ICE may arrive before remote SDP. */ }
              } else if (signal.signal_type === "hangup") {
                setStatus("O Samsung encerrou a sessão.");
                pc.close();
              }
            }
          } catch (e) { setError(e instanceof Error ? e.message : "Falha ao consultar sinalização."); }
        }, 1000);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Não foi possível iniciar a conexão WebRTC.");
        setStatus("Conexão não iniciada.");
      } finally { if (!cancelled) setBusy(false); }
    };
    void start();
    return () => {
      cancelled = true;
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      const pc = peerRef.current;
      if (pc) {
        pc.ontrack = null; pc.onicecandidate = null; pc.close();
        peerRef.current = null;
      }
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [sessionId]);

  async function stop() {
    try { await writeDeviceMediaSignal(sessionId, "hangup", { reason: "owner-ended" }); } catch { /* session may already be offline */ }
    peerRef.current?.close();
    setConnected(false); setStatus("Sessão encerrada pelo painel.");
    onClose?.();
  }

  return <div className="mt-3 rounded-lg border p-3">
    <div className="mb-2 flex items-center justify-between gap-2">
      <strong>Transmissão autorizada</strong>
      <span className="text-xs text-muted-foreground">{connected ? "Conectado" : status}</span>
    </div>
    <video ref={videoRef} autoPlay playsInline controls className="w-full rounded-md bg-black" style={{ minHeight: 180, maxHeight: 420 }} />
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    <div className="mt-2 flex flex-wrap gap-2">
      <Button size="sm" variant="destructive" onClick={() => void stop()} disabled={busy}>Encerrar transmissão</Button>
      {onClose && <Button size="sm" variant="outline" onClick={onClose}>Fechar visualização</Button>}
    </div>
  </div>;
}
