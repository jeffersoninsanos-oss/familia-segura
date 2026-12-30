package br.com.familiasegura

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleService
import java.util.concurrent.Executors

class DeviceSessionService : LifecycleService() {
    companion object {
        const val ACTION_START = "br.com.familiasegura.START_SESSION"
        const val ACTION_STOP_CAMERA = "br.com.familiasegura.STOP_CAMERA"
        const val ACTION_STOP_MIC = "br.com.familiasegura.STOP_MIC"
        const val ACTION_STOP_ALL = "br.com.familiasegura.STOP_ALL"
        const val ACTION_RECOVER_CAMERA = "br.com.familiasegura.RECOVER_CAMERA"
        const val EXTRA_CAMERA = "camera_enabled"
        const val EXTRA_MIC = "microphone_enabled"
        const val EXTRA_MEDIA_SESSION_ID = "media_session_id"
        private const val SUPABASE_BASE = "https://cjgtrofbkgkzowjwvjix.supabase.co"
        private const val CHANNEL_ID = "device_session"
        private const val NOTIFICATION_ID = 4101
        private const val PREFS = "device_session_state"
    }

    private var cameraProvider: ProcessCameraProvider? = null
    private var analysis: ImageAnalysis? = null
    private var recorder: AudioRecord? = null
    @Volatile private var recording = false
    private var audioThread: Thread? = null
    private val cameraExecutor = Executors.newSingleThreadExecutor()
    private var cameraEnabled = false
    private var micEnabled = false
    private var mediaSessionId: String? = null
    private var webRtc: DeviceWebRtcSession? = null
    private var sessionWakeLock: PowerManager.WakeLock? = null
    private val signalHandler = Handler(Looper.getMainLooper())
    @Volatile private var signalPollBusy = false
    private var lastSignalId = 0L
    private val signalPoll = object : Runnable { override fun run() { pollSignals(); if (mediaSessionId != null) signalHandler.postDelayed(this, 1500) } }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        when (intent?.action) {
            null -> {
                // Android may recreate a sticky foreground service after reclaiming the process.
                // Restore only the exact session that was previously approved by the device user.
                val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
                val savedSessionId = prefs.getString("approved_media_session_id", null)
                val savedCamera = prefs.getBoolean(EXTRA_CAMERA, false)
                val savedMic = prefs.getBoolean(EXTRA_MIC, false)
                if (!savedSessionId.isNullOrBlank() && (savedCamera || savedMic) &&
                    (!savedCamera || hasPermission(Manifest.permission.CAMERA)) &&
                    (!savedMic || hasPermission(Manifest.permission.RECORD_AUDIO))) {
                    mediaSessionId = savedSessionId
                    cameraEnabled = savedCamera
                    micEnabled = savedMic
                    try {
                        startAsForeground()
                        startRemoteMedia()
                        saveState()
                        prefs.edit().putString(
                            "media_status",
                            "Sessão previamente autorizada restaurada; aguardando reconexão."
                        ).apply()
                        updateNotification()
                    } catch (_: RuntimeException) {
                        // Android may deny a background camera/microphone FGS restart on newer versions.
                        // Never bypass that restriction; wait for the user to reopen the app.
                        releaseSessionWakeLock()
                        stopSelf()
                        return START_NOT_STICKY
                    }
                } else {
                    stopSelf()
                    return START_NOT_STICKY
                }
            }
            ACTION_STOP_CAMERA -> stopCamera()
            ACTION_STOP_MIC -> stopMicrophone()
            ACTION_STOP_ALL -> { stopCamera(); stopMicrophone(); stopSelf(); return START_NOT_STICKY }
            ACTION_RECOVER_CAMERA -> {
                val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
                // If Android reclaimed the service while the screen was locked, restore
                // only the previously approved session. Never create a new consent or
                // enable sensors unless the saved session and Android permissions remain.
                if (mediaSessionId == null) {
                    val savedSessionId = prefs.getString("approved_media_session_id", null)
                    val savedCamera = prefs.getBoolean(EXTRA_CAMERA, false)
                    val savedMic = prefs.getBoolean(EXTRA_MIC, false)
                    if (!savedSessionId.isNullOrBlank() && savedCamera && savedMic &&
                        hasPermission(Manifest.permission.CAMERA) &&
                        hasPermission(Manifest.permission.RECORD_AUDIO)) {
                        mediaSessionId = savedSessionId
                        cameraEnabled = true
                        micEnabled = true
                        startAsForeground()
                        startRemoteMedia()
                        saveState()
                        prefs.edit().putString(
                            "media_status",
                            "Sessão previamente autorizada restaurada; aguardando renegociação segura da conexão."
                        ).apply()
                        updateNotification()
                    }
                } else if (cameraEnabled && hasPermission(Manifest.permission.CAMERA)) {
                    webRtc?.recoverCamera()
                    prefs.edit()
                        .putString("media_status", "Aplicativo retomado; recuperando vídeo na sessão já autorizada.").apply()
                    updateNotification()
                }
            }
            ACTION_START -> {
                cameraEnabled = intent.getBooleanExtra(EXTRA_CAMERA, false)
                micEnabled = intent.getBooleanExtra(EXTRA_MIC, false)
                mediaSessionId = intent.getStringExtra(EXTRA_MEDIA_SESSION_ID)
                if (mediaSessionId != null) {
                    getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("approved_media_session_id", mediaSessionId).apply()
                }
                if (!cameraEnabled && !micEnabled) { stopSelf(); return START_NOT_STICKY }
                if (cameraEnabled && !hasPermission(Manifest.permission.CAMERA)) {
                    stopSelf(); return START_NOT_STICKY
                }
                if (micEnabled && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
                    stopSelf(); return START_NOT_STICKY
                }
                startAsForeground()
                if (mediaSessionId != null) startRemoteMedia() else {
                    if (cameraEnabled) startCamera()
                    if (micEnabled) startMicrophone()
                }
                saveState()
                updateNotification()
            }
        }
        if (!cameraEnabled && !micEnabled) {
            stopSelf()
            return START_NOT_STICKY
        }
        // Keep an approved foreground session eligible for Android's sticky service
        // recreation. This does not relaunch after force-stop or override OS restrictions.
        return if (mediaSessionId != null) START_STICKY else START_NOT_STICKY
    }

    private fun startAsForeground() {
        val notification = buildNotification()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            var types = 0
            if (cameraEnabled) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
            if (micEnabled) types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            startForeground(NOTIFICATION_ID, notification, types)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun startCamera() {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            try {
                cameraProvider = future.get()
                val useCase = ImageAnalysis.Builder().build()
                useCase.setAnalyzer(cameraExecutor) { image -> image.close() }
                analysis = useCase
                cameraProvider?.unbindAll()
                cameraProvider?.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, useCase)
                saveState()
                updateNotification()
            } catch (_: Exception) {
                cameraEnabled = false
                saveState()
                updateNotification()
                stopIfIdle()
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun stopCamera() {
        if (mediaSessionId != null) { stopRemoteMedia(); return }
        cameraProvider?.unbindAll()
        analysis?.clearAnalyzer()
        analysis = null
        cameraEnabled = false
        saveState()
        updateNotification()
        stopIfIdle()
    }

    private fun startMicrophone() {
        try {
            val rate = 16000
            val min = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
            if (min <= 0) throw IllegalStateException("Microfone indisponível")
            val audio = AudioRecord(MediaRecorder.AudioSource.MIC, rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(min, rate / 2))
            if (audio.state != AudioRecord.STATE_INITIALIZED) { audio.release(); throw IllegalStateException("Falha ao iniciar microfone") }
            recorder = audio
            recording = true
            audio.startRecording()
            audioThread = Thread {
                val buffer = ShortArray(maxOf(min, rate / 2) / 2)
                try { while (recording) { if (audio.read(buffer, 0, buffer.size) < 0) break } }
                catch (_: Exception) { }
                finally { try { audio.release() } catch (_: Exception) {}; if (recorder === audio) recorder = null }
            }.apply { name = "FamiliaSeguraMic"; start() }
            saveState()
            updateNotification()
        } catch (_: Exception) {
            micEnabled = false
            saveState()
            updateNotification()
            stopIfIdle()
        }
    }

    private fun stopMicrophone() {
        if (mediaSessionId != null) { stopRemoteMedia(); return }
        recording = false
        try { recorder?.stop() } catch (_: Exception) { }
        micEnabled = false
        saveState()
        updateNotification()
        stopIfIdle()
    }


    private fun startRemoteMedia() {
        val sessionId = mediaSessionId ?: return
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        // Resume from the last consumed signal after Android recreates this service.
        // Replaying the old offer/ICE history can leave the peer in a stale negotiation.
        lastSignalId = prefs.getLong("last_signal_id_$sessionId", 0L)
        if (prefs.getString("device_uuid", null).isNullOrBlank() ||
            SecureStore.get(this, "device_secret").isNullOrBlank() ||
            !hasPermission(Manifest.permission.CAMERA) || !hasPermission(Manifest.permission.RECORD_AUDIO)) {
            stopSelf(); return
        }
        // Keep the foreground session's CPU/network polling alive while the screen is off.
        // This lock is held only after explicit approval and released on stop/destroy.
        if (sessionWakeLock?.isHeld != true) {
            val powerManager = getSystemService(PowerManager::class.java)
            sessionWakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "FamiliaSegura:MediaSession")
                .also { it.setReferenceCounted(false); it.acquire() }
        }
        signalHandler.removeCallbacks(signalPoll)
        signalHandler.post(signalPoll)
        updateNotification()
    }

    private fun pollSignals() {
        val sessionId = mediaSessionId ?: return
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        val deviceId = prefs.getString("device_uuid", null) ?: return
        val deviceSecret = SecureStore.get(this, "device_secret") ?: return
        val apiKey = SecureStore.get(this, "supabase_publishable_key") ?: return
        if (signalPollBusy) return
        signalPollBusy = true
        Thread {
            try {
                val body = JSONObject().put("p_session_id", sessionId).put("p_after_id", lastSignalId)
                    .put("p_device_uuid", deviceId).put("p_device_secret", deviceSecret)
                val rows = rpcRaw("read_device_media_signals_v2", body, apiKey)
                for (i in 0 until rows.length()) {
                    val row = rows.optJSONObject(i) ?: continue
                    lastSignalId = maxOf(lastSignalId, row.optLong("signal_id"))
                    prefs.edit().putLong("last_signal_id_$sessionId", lastSignalId).apply()
                    if (row.optString("sender") != "owner") continue
                    val payload = row.optJSONObject("payload") ?: continue
                    when (row.optString("signal_type")) {
                        "offer" -> {
                            when (payload.optString("command")) {
                                "pause" -> { webRtc?.setSendingEnabled(false); getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("media_status", "Envio pausado; câmera e microfone continuam ativos. Use Parar tudo para desligar.").apply(); updateNotification(); continue }
                                "resume" -> { webRtc?.setSendingEnabled(true); getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("media_status", "Transmissão retomada.").apply(); updateNotification(); continue }
                                "switch-camera" -> { webRtc?.switchCamera(); continue }
                            }
                            val ice = payload.optJSONArray("iceServers") ?: JSONArray()
                            if (webRtc == null) {
                                webRtc = DeviceWebRtcSession(this, ice, { type, data -> sendDeviceSignal(sessionId, type, data) }) { state ->
                                    getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("media_status", state).apply()
                                    updateNotification()
                                }
                                setMediaState(sessionId, deviceId, deviceSecret, apiKey, "active")
                            }
                            // A fresh offer with iceRestart=true reuses the approved media session.
                            // It renegotiates ICE after Wi-Fi/mobile network changes without asking again.
                            webRtc?.acceptOffer(payload.optString("sdp"))
                        }
                        "ice" -> webRtc?.addIce(payload)
                        "hangup" -> stopRemoteMedia()
                    }
                }
            } catch (e: Exception) {
                getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("media_status", "Falha na sinalização: " + (e.message ?: "sem conexão")).apply()
            } finally { signalPollBusy = false }
        }.start()
    }

    private fun sendDeviceSignal(sessionId: String, type: String, payload: JSONObject) {
        Thread {
            try {
                val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
                val deviceId = prefs.getString("device_uuid", null) ?: return@Thread
                val deviceSecret = SecureStore.get(this, "device_secret") ?: return@Thread
                val apiKey = SecureStore.get(this, "supabase_publishable_key") ?: return@Thread
                val body = JSONObject().put("p_session_id", sessionId).put("p_sender", "device")
                    .put("p_signal_type", type).put("p_payload", payload)
                    .put("p_device_uuid", deviceId).put("p_device_secret", deviceSecret)
                rpcRaw("write_device_media_signal_v2", body, apiKey)
            } catch (_: Exception) { }
        }.start()
    }

    private fun setMediaState(sessionId: String, deviceId: String, deviceSecret: String, apiKey: String, state: String) {
        try {
            rpcRaw("set_device_media_session_state_v2",
                JSONObject().put("p_session_id", sessionId).put("p_device_uuid", deviceId)
                    .put("p_device_secret", deviceSecret).put("p_state", state), apiKey)
        } catch (_: Exception) { }
    }

    private fun rpcRaw(name: String, body: JSONObject, apiKey: String): JSONArray {
        val connection = (URL(SUPABASE_BASE + "/rest/v1/rpc/" + name).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"; connectTimeout = 12000; readTimeout = 12000
            setRequestProperty("apikey", apiKey); setRequestProperty("Authorization", "Bearer " + apiKey)
            setRequestProperty("Content-Type", "application/json"); doOutput = true
            outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        }
        val code = connection.responseCode
        val text = (if (code in 200..299) connection.inputStream else connection.errorStream)
            ?.bufferedReader()?.use { it.readText() }.orEmpty()
        connection.disconnect()
        if (code !in 200..299) throw IllegalStateException("Supabase HTTP " + code + ": " + text)
        return if (text.trim().startsWith("[")) JSONArray(text) else JSONArray()
    }

    private fun stopRemoteMedia() {
        signalHandler.removeCallbacks(signalPoll)
        webRtc?.close(); webRtc = null
        releaseSessionWakeLock()
        val sessionId = mediaSessionId
        mediaSessionId = null
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .remove("approved_media_session_id")
            .remove("last_signal_id_$sessionId")
            .apply()
        if (sessionId != null) {
            Thread {
                try {
                    val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
                    val deviceId = prefs.getString("device_uuid", null) ?: return@Thread
                    val secret = SecureStore.get(this, "device_secret") ?: return@Thread
                    val key = SecureStore.get(this, "supabase_publishable_key") ?: return@Thread
                    setMediaState(sessionId, deviceId, secret, key, "ended")
                } catch (_: Exception) { }
            }.start()
        }
        cameraEnabled = false; micEnabled = false; saveState()
        stopSelf()
    }

    private fun releaseSessionWakeLock() {
        try { if (sessionWakeLock?.isHeld == true) sessionWakeLock?.release() } catch (_: Exception) { }
        sessionWakeLock = null
    }

    private fun stopIfIdle() {
        if (!cameraEnabled && !micEnabled) stopSelf()
    }

    private fun saveState() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putBoolean(EXTRA_CAMERA, cameraEnabled)
            .putBoolean(EXTRA_MIC, micEnabled)
            .apply()
    }

    private fun updateNotification() {
        val manager = getSystemService(NotificationManager::class.java)
        manager.notify(NOTIFICATION_ID, buildNotification())
    }

    private fun buildNotification(): Notification {
        val stopIntent = Intent(this, DeviceSessionService::class.java).setAction(ACTION_STOP_ALL)
        val stopPending = PendingIntent.getService(this, 4102, stopIntent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        val active = if (mediaSessionId != null) "Câmera e microfone via WebRTC" else listOfNotNull(if (cameraEnabled) "Câmera" else null, if (micEnabled) "Microfone" else null).joinToString(" e ")
        val mediaStatus = getSharedPreferences(PREFS, MODE_PRIVATE).getString("media_status", "Sessão autorizada e visível.") ?: "Sessão autorizada e visível."
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentTitle("Família Segura — sessão ativa")
            .setContentText(if (mediaSessionId != null) mediaStatus else if (active.isBlank()) "Encerrando sessão" else "$active em uso. A sessão está visível.")
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(android.R.drawable.ic_media_pause, "Parar tudo", stopPending)
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(CHANNEL_ID, "Sessões do dispositivo", NotificationManager.IMPORTANCE_LOW)
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }

    private fun hasPermission(permission: String) =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    override fun onDestroy() {
        signalHandler.removeCallbacks(signalPoll)
        webRtc?.close(); webRtc = null
        releaseSessionWakeLock()
        recording = false
        try { recorder?.stop() } catch (_: Exception) { }
        cameraProvider?.unbindAll()
        cameraExecutor.shutdown()
        saveState()
        super.onDestroy()
    }
}
