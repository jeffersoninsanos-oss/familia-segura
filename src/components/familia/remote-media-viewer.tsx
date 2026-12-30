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
  const pendingRemoteIceRef = useRef<RTCIceCandidateInit[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const [status, setStatus] = useState("Aguardando início da conexão…");
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [recording, setRecording] = useState(false);
  const [paused, setPaused] = useState(false);
  const [cameraSide, setCameraSide] = useState<"front" | "back">("front");
  const [switchingCamera, setSwitchingCamera] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    let offerSent = false;
    let offerInFlight = false;
    let reconnectTimer: number | null = null;
    let reconnecting = false;
    let reconnectAttempts = 0;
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
        const scheduleIceRestart = (delayMs: number) => {
          if (cancelled || reconnectTimer !== null || reconnecting) return;
          reconnectTimer = window.setTimeout(async () => {
            reconnectTimer = null;
            if (cancelled || pc.signalingState !== "stable") {
              if (!cancelled) scheduleIceRestart(2500);
              return;
            }
            reconnecting = true;
            try {
              setStatus("Internet oscilou. Tentando reconectar automaticamente…");
              // Hold ICE candidates until the matching restart offer is stored first.
              offerInFlight = true;
              pc.restartIce();
              const restartOffer = await pc.createOffer({ iceRestart: true });
              await pc.setLocalDescription(restartOffer);
              await writeDeviceMediaSignal(sessionId, "offer", {
                type: "offer",
                sdp: restartOffer.sdp,
                iceServers,
                iceRestart: true,
              });
              offerInFlight = false;
              for (const candidate of queuedIceRef.current.splice(0)) {
                await writeDeviceMediaSignal(sessionId, "ice", candidate as Record<string, unknown>);
              }
              reconnectAttempts += 1;
              setStatus("Reconexão solicitada. Aguardando o Samsung restabelecer a mídia…");
            } catch (e) {
              offerInFlight = false;
              queuedIceRef.current = [];
              reconnectAttempts += 1;
              setError(e instanceof Error ? e.message : "Falha ao tentar reconectar.");
              scheduleIceRestart(Math.min(30000, Math.max(3000, 2000 * reconnectAttempts)));
            } finally {
              reconnecting = false;
            }
          }, delayMs);
        };
        pc.oniceconnectionstatechange = () => {
          const iceState = pc.iceConnectionState;
          if (iceState === "failed") scheduleIceRestart(500);
          else if (iceState === "disconnected") scheduleIceRestart(2500);
        };
        pc.onconnectionstatechange = () => {
          const state = pc.connectionState;
          setStatus(state === "connected" ? "Conectado — áudio e vídeo recebidos." :
            state === "disconnected" || state === "failed" ? "Conexão interrompida. Recuperando automaticamente…" : "Conexão: " + state);
          setConnected(state === "connected");
          if (state === "connected") {
            reconnectAttempts = 0;
            if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
            reconnectTimer = null;
          } else if (state === "failed") {
            scheduleIceRestart(500);
          } else if (state === "disconnected") {
            scheduleIceRestart(2500);
          }
        };
        pc.onicecandidate = (event) => {
          if (!event.candidate) return;
          const candidate = event.candidate.toJSON();
          if (!offerSent || offerInFlight) queuedIceRef.current.push(candidate);
          else void writeDeviceMediaSignal(sessionId, "ice", candidate).catch((e) => setError(e instanceof Error ? e.message : "Falha ao enviar ICE."));
        };
        offerInFlight = true;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await writeDeviceMediaSignal(sessionId, "offer", {
          type: "offer",
          sdp: offer.sdp,
          iceServers,
        });
        offerSent = true;
        offerInFlight = false;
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
              if (signal.signal_type === "answer" && signal.payload.event === "camera-state") {
                const front = signal.payload.front === true;
                setCameraSide(front ? "front" : "back");
                setSwitchingCamera(false);
                setStatus(front ? "Câmera frontal ativa." : "Câmera traseira ativa.");
              } else if (signal.signal_type === "answer" && typeof signal.payload.sdp === "string" && pc.signalingState !== "stable") {
                await pc.setRemoteDescription({ type: "answer", sdp: signal.payload.sdp });
                for (const candidate of pendingRemoteIceRef.current.splice(0)) {
                  try { await pc.addIceCandidate(candidate); } catch (e) {
                    setError(e instanceof Error ? e.message : "Falha ao aplicar candidato ICE recebido.");
                  }
                }
                setStatus("Resposta recebida. Negociando mídia…");
              } else if (signal.signal_type === "ice") {
                if (!pc.remoteDescription) pendingRemoteIceRef.current.push(signal.payload as RTCIceCandidateInit);
                else { try { await pc.addIceCandidate(signal.payload as RTCIceCandidateInit); } catch { /* Ignore stale ICE after close. */ } }
              } else if (signal.signal_type === "camera-state") {
                setCameraSide(signal.payload.front === true ? "front" : "back");
                setSwitchingCamera(false);
                setStatus(signal.payload.front === true ? "Câmera frontal ativa." : "Câmera traseira ativa.");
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
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      const pc = peerRef.current;
      if (pc) {
        pc.ontrack = null; pc.onicecandidate = null; pc.close();
        peerRef.current = null;
      }
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [sessionId]);

  function startRecording() {
    const stream = videoRef.current?.srcObject as MediaStream | null;
    if (!stream || !stream.getTracks().length) { setError("Ainda não há áudio/vídeo para gravar."); return; }
    if (typeof MediaRecorder === "undefined") { setError("Este navegador não oferece gravação compatível."); return; }
    try {
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus") ? "video/webm;codecs=vp8,opus" : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      recordedChunksRef.current = [];
      recorder.ondataavailable = (event) => { if (event.data.size) recordedChunksRef.current.push(event.data); };
      recorder.onstop = () => {
        const blob = new Blob(recordedChunksRef.current, { type: recorder.mimeType || "video/webm" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url; link.download = "familia-segura-sessao-" + sessionId + ".webm";
        link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        recordedChunksRef.current = [];
      };
      recorder.start(1000); recorderRef.current = recorder; setRecording(true); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível iniciar a gravação."); }
  }

  function stopRecording() {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    recorderRef.current = null; setRecording(false);
  }

  async function togglePause() {
    const nextPaused = !paused;
    try {
      await writeDeviceMediaSignal(sessionId, "offer", { command: nextPaused ? "pause" : "resume" });
      if (nextPaused && recording) stopRecording();
      setPaused(nextPaused);
      setStatus(nextPaused ? "Envio de áudio/vídeo pausado no Samsung." : "Envio de áudio/vídeo retomado.");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível alterar a transmissão."); }
  }

  async function switchCamera() {
    if (switchingCamera || !connected || paused) return;
    setSwitchingCamera(true);
    setError("");
    try {
      await writeDeviceMediaSignal(sessionId, "offer", { command: "switch-camera" });
      setStatus("Solicitando troca de câmera no Samsung…");
      window.setTimeout(() => setSwitchingCamera(false), 5000);
    } catch (e) {
      setSwitchingCamera(false);
      setError(e instanceof Error ? e.message : "Não foi possível solicitar a troca de câmera.");
    }
  }

  async function stop() {
    if (recording) stopRecording();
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
    {paused && <p className="mt-2 text-sm">Envio de áudio/vídeo pausado. A câmera e o microfone continuam autorizados no Android; use “Parar tudo” no Samsung para desligar os sensores.</p>}
    {recording && <p className="mt-2 text-sm font-medium text-destructive">● GRAVANDO áudio e vídeo — clique em parar para salvar o arquivo.</p>}
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    <div className="mt-2 flex flex-wrap gap-2">
      {connected && <Button size="sm" variant="outline" onClick={() => void switchCamera()} disabled={paused || switchingCamera}>{switchingCamera ? "Trocando câmera…" : cameraSide === "front" ? "Usar câmera traseira" : "Usar câmera frontal"}</Button>}
      {connected && <Button size="sm" variant="outline" onClick={() => void togglePause()}>{paused ? "Retomar transmissão" : "Pausar transmissão"}</Button>}
      {!recording ? <Button size="sm" variant="outline" onClick={startRecording} disabled={!connected || paused}>Iniciar gravação no computador</Button> : <Button size="sm" variant="destructive" onClick={stopRecording}>Parar e salvar gravação</Button>}
      <Button size="sm" variant="destructive" onClick={() => void stop()} disabled={busy}>Encerrar transmissão</Button>
      {onClose && <Button size="sm" variant="outline" onClick={onClose}>Fechar visualização</Button>}
    </div>
  </div>;
}
