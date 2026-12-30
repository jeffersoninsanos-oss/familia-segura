package br.com.familiasegura

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.*
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * WebRTC publisher. It is created only after the person accepts the request
 * and Android has granted CAMERA and RECORD_AUDIO.
 */
class DeviceWebRtcSession(
    context: Context,
    private val iceJson: JSONArray,
    private val onSignal: (String, JSONObject) -> Unit,
    private val onState: (String) -> Unit
) {
    private val app = context.applicationContext
    private val egl = EglBase.create()
    private val closed = AtomicBoolean(false)
    private val recovering = AtomicBoolean(false)
    private val recoveryAttempts = AtomicInteger(0)
    private val recoveryExecutor = Executors.newSingleThreadScheduledExecutor()
    private val captureLock = Any()
    private var remoteDescriptionSet = false
    private val pendingIce = mutableListOf<IceCandidate>()
    private val factory: PeerConnectionFactory
    private val peer: PeerConnection
    private val capturer: CameraVideoCapturer
    private val textureHelper: SurfaceTextureHelper
    private val videoSource: VideoSource
    private val audioSource: AudioSource
    private val videoTrack: VideoTrack
    private val audioTrack: AudioTrack
    @Volatile private var frontCameraActive = true

    init {
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(app).createInitializationOptions()
        )
        factory = PeerConnectionFactory.builder()
            .setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext, true, true))
            .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext))
            .createPeerConnectionFactory()

        val servers = mutableListOf<PeerConnection.IceServer>()
        for (i in 0 until iceJson.length()) {
            val item = iceJson.optJSONObject(i) ?: continue
            val urls = item.opt("urls")
            val builder = when (urls) {
                is JSONArray -> PeerConnection.IceServer.builder((0 until urls.length()).mapNotNull { urls.optString(it).takeIf(String::isNotBlank) })
                is String -> PeerConnection.IceServer.builder(urls)
                else -> null
            } ?: continue
            if (item.has("username")) builder.setUsername(item.optString("username"))
            if (item.has("credential")) builder.setPassword(item.optString("credential"))
            servers.add(builder.createIceServer())
        }
        if (servers.isEmpty()) throw IllegalStateException("Servidores ICE ausentes na oferta.")

        val config = PeerConnection.RTCConfiguration(servers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
        }
        peer = factory.createPeerConnection(config, object : PeerConnection.Observer {
            override fun onSignalingChange(state: PeerConnection.SignalingState) {}
            override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) {
                onState(
                    if (state == PeerConnection.IceConnectionState.FAILED)
                        "Conexão perdida; aguardando reconexão automática."
                    else "ICE: $state"
                )
                // Do not dispose the capturer/peer on FAILED. The panel can send an
                // ICE-restart offer over the same approved session when internet returns.
                if (state == PeerConnection.IceConnectionState.CLOSED) close()
            }
            override fun onIceConnectionReceivingChange(receiving: Boolean) {}
            override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) {}
            override fun onIceCandidate(candidate: IceCandidate) {
                onSignal("ice", JSONObject().put("sdpMid", candidate.sdpMid).put("sdpMLineIndex", candidate.sdpMLineIndex).put("candidate", candidate.sdp))
            }
            override fun onIceCandidatesRemoved(candidates: Array<IceCandidate>) {}
            override fun onAddStream(stream: MediaStream) {}
            override fun onRemoveStream(stream: MediaStream) {}
            override fun onDataChannel(channel: DataChannel) { channel.close() }
            override fun onRenegotiationNeeded() {}
            override fun onAddTrack(receiver: RtpReceiver, streams: Array<MediaStream>) {}
            override fun onConnectionChange(state: PeerConnection.PeerConnectionState) { onState("Conexão: $state") }
            override fun onSelectedCandidatePairChanged(event: CandidatePairChangeEvent) {}
        }) ?: throw IllegalStateException("Não foi possível criar a conexão WebRTC.")

        val enumerator: CameraEnumerator = if (Camera2Enumerator.isSupported(app)) Camera2Enumerator(app) else Camera1Enumerator(false)
        val cameraName = enumerator.deviceNames.firstOrNull { enumerator.isFrontFacing(it) }
            ?: enumerator.deviceNames.firstOrNull()
            ?: throw IllegalStateException("Nenhuma câmera disponível.")
        frontCameraActive = enumerator.isFrontFacing(cameraName)
        capturer = enumerator.createCapturer(cameraName, object : CameraVideoCapturer.CameraEventsHandler {
            override fun onCameraError(errorDescription: String) {
                onState("Câmera interrompida: $errorDescription. Tentando recuperar automaticamente…")
                scheduleCameraRecovery()
            }
            override fun onCameraDisconnected() {
                onState("Câmera desconectada pelo Android. Tentando recuperar automaticamente…")
                scheduleCameraRecovery()
            }
            override fun onCameraFreezed(errorDescription: String) {
                onState("Imagem congelada: $errorDescription. Recuperando câmera…")
                scheduleCameraRecovery()
            }
            override fun onCameraOpening(cameraName: String) {}
            override fun onFirstFrameAvailable() {
                recoveryAttempts.set(0)
                recovering.set(false)
                onState("Vídeo ativo — câmera recuperada.")
            }
            override fun onCameraClosed() {}
        }) ?: throw IllegalStateException("Não foi possível abrir a câmera.")
        textureHelper = SurfaceTextureHelper.create("FS-Camera", egl.eglBaseContext)
        videoSource = factory.createVideoSource(false)
        capturer.initialize(textureHelper, app, videoSource.capturerObserver)
        capturer.startCapture(640, 480, 20)
        videoTrack = factory.createVideoTrack("fs-video", videoSource)
        audioSource = factory.createAudioSource(MediaConstraints())
        audioTrack = factory.createAudioTrack("fs-audio", audioSource)
        peer.addTrack(videoTrack, listOf("fs-stream"))
        peer.addTrack(audioTrack, listOf("fs-stream"))
    }

    fun acceptOffer(sdp: String) {
        if (closed.get()) return
        val offer = SessionDescription(SessionDescription.Type.OFFER, sdp)
        peer.setRemoteDescription(object : SdpObserver {
            override fun onCreateSuccess(desc: SessionDescription?) {}
            override fun onSetSuccess() {
                remoteDescriptionSet = true
                synchronized(pendingIce) { pendingIce.forEach { peer.addIceCandidate(it) }; pendingIce.clear() }
                peer.createAnswer(object : SdpObserver {
                    override fun onCreateSuccess(answer: SessionDescription?) {
                        if (answer == null || closed.get()) return
                        peer.setLocalDescription(object : SdpObserver {
                            override fun onCreateSuccess(desc: SessionDescription?) {}
                            override fun onSetSuccess() {
                                onSignal("answer", JSONObject().put("type", "answer").put("sdp", answer.description))
                            }
                            override fun onCreateFailure(error: String?) { onState("Falha ao preparar resposta: $error") }
                            override fun onSetFailure(error: String?) { onState("Falha ao aplicar resposta local: $error") }
                        }, answer)
                    }
                    override fun onSetSuccess() {}
                    override fun onCreateFailure(error: String?) { onState("Falha ao criar resposta: $error") }
                    override fun onSetFailure(error: String?) {}
                }, MediaConstraints())
            }
            override fun onCreateFailure(error: String?) { onState("Falha na oferta: $error") }
            override fun onSetFailure(error: String?) { onState("Falha ao aceitar oferta: $error") }
        }, offer)
    }

    private fun scheduleCameraRecovery() {
        if (closed.get() || !recovering.compareAndSet(false, true)) return
        val attempt = recoveryAttempts.incrementAndGet()
        if (attempt > 6) {
            recovering.set(false)
            onState("Câmera indisponível. Desbloqueie e abra o Família Segura para tentar novamente.")
            return
        }
        val delaySeconds = minOf(15L, 1L shl (attempt - 1))
        recoveryExecutor.schedule({
            if (closed.get()) { recovering.set(false); return@schedule }
            try {
                onState("Recuperando vídeo automaticamente (tentativa " + attempt + "/6)…")
                synchronized(captureLock) {
                    if (closed.get()) return@synchronized
                    try { capturer.stopCapture() } catch (_: Exception) {}
                    if (!closed.get()) capturer.startCapture(640, 480, 20)
                }
                // If no first frame arrives, allow a bounded retry instead of remaining stuck.
                recoveryExecutor.schedule({
                    if (!closed.get() && recoveryAttempts.get() == attempt && recovering.get()) {
                        recovering.set(false)
                        scheduleCameraRecovery()
                    }
                }, 5, TimeUnit.SECONDS)
            } catch (e: Exception) {
                onState("Ainda não foi possível recuperar a câmera: " + (e.message ?: "aguardando o Android"))
                recovering.set(false)
                scheduleCameraRecovery()
            }
        }, delaySeconds, TimeUnit.SECONDS)
    }

    /** Reattempts capture inside the already-approved session; it never requests permissions. */
    fun recoverCamera() {
        if (closed.get()) return
        recoveryAttempts.set(0)
        onState("Retomada do aplicativo detectada. Verificando a câmera…")
        scheduleCameraRecovery()
    }

    fun switchCamera() {
        if (closed.get()) return
        capturer.switchCamera(object : CameraVideoCapturer.CameraSwitchHandler {
            override fun onCameraSwitchDone(isFrontCamera: Boolean) {
                frontCameraActive = isFrontCamera
                onSignal("answer", JSONObject().put("event", "camera-state").put("front", isFrontCamera))
                onState(if (isFrontCamera) "Câmera frontal ativa." else "Câmera traseira ativa.")
            }
            override fun onCameraSwitchError(errorDescription: String?) {
                onState("Não foi possível trocar a câmera: ${errorDescription ?: "erro desconhecido"}")
            }
        })
    }

    fun setSendingEnabled(enabled: Boolean) {
        if (closed.get()) return
        videoTrack.setEnabled(enabled)
        audioTrack.setEnabled(enabled)
    }

    fun addIce(payload: JSONObject) {
        if (closed.get()) return
        val mid = payload.optString("sdpMid").takeIf { it.isNotBlank() }
        val line = payload.optInt("sdpMLineIndex", 0)
        val candidate = payload.optString("candidate")
        if (candidate.isNotBlank()) {
            val item = IceCandidate(mid, line, candidate)
            if (remoteDescriptionSet) peer.addIceCandidate(item) else synchronized(pendingIce) { pendingIce.add(item) }
        }
    }

    fun close() {
        if (!closed.compareAndSet(false, true)) return
        recoveryExecutor.shutdownNow()
        synchronized(captureLock) {
            try { capturer.stopCapture() } catch (_: Exception) {}
            try { capturer.dispose() } catch (_: Exception) {}
        }
        try { videoTrack.dispose(); audioTrack.dispose() } catch (_: Exception) {}
        try { videoSource.dispose(); audioSource.dispose() } catch (_: Exception) {}
        try { textureHelper.dispose(); peer.close(); peer.dispose(); factory.dispose(); egl.release() } catch (_: Exception) {}
        onState("Sessão de mídia encerrada.")
    }
}
