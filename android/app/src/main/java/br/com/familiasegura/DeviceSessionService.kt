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
        const val EXTRA_CAMERA = "camera_enabled"
        const val EXTRA_MIC = "microphone_enabled"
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

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        super.onStartCommand(intent, flags, startId)
        when (intent?.action) {
            ACTION_STOP_CAMERA -> stopCamera()
            ACTION_STOP_MIC -> stopMicrophone()
            ACTION_STOP_ALL -> { stopCamera(); stopMicrophone(); stopSelf(); return START_NOT_STICKY }
            ACTION_START -> {
                cameraEnabled = intent.getBooleanExtra(EXTRA_CAMERA, false)
                micEnabled = intent.getBooleanExtra(EXTRA_MIC, false)
                if (!cameraEnabled && !micEnabled) { stopSelf(); return START_NOT_STICKY }
                if (cameraEnabled && !hasPermission(Manifest.permission.CAMERA)) {
                    stopSelf(); return START_NOT_STICKY
                }
                if (micEnabled && !hasPermission(Manifest.permission.RECORD_AUDIO)) {
                    stopSelf(); return START_NOT_STICKY
                }
                startAsForeground()
                if (cameraEnabled) startCamera()
                if (micEnabled) startMicrophone()
                saveState()
                updateNotification()
            }
        }
        if (!cameraEnabled && !micEnabled) stopSelf()
        return START_NOT_STICKY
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
        recording = false
        try { recorder?.stop() } catch (_: Exception) { }
        micEnabled = false
        saveState()
        updateNotification()
        stopIfIdle()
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
        val active = listOfNotNull(if (cameraEnabled) "Câmera" else null, if (micEnabled) "Microfone" else null).joinToString(" e ")
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_camera)
            .setContentTitle("Família Segura — sessão ativa")
            .setContentText(if (active.isBlank()) "Encerrando sessão" else "$active em uso. A sessão está visível.")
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
        recording = false
        try { recorder?.stop() } catch (_: Exception) { }
        cameraProvider?.unbindAll()
        cameraExecutor.shutdown()
        saveState()
        super.onDestroy()
    }
}
