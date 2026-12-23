package br.com.familiasegura

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.log10
import kotlin.math.sqrt

class MainActivity : ComponentActivity() {
    private lateinit var status: TextView
    private lateinit var audioLevel: TextView
    private lateinit var previewView: PreviewView
    private lateinit var cameraButton: Button
    private lateinit var micButton: Button
    private var cameraProvider: ProcessCameraProvider? = null
    private var cameraActive = false
    @Volatile private var micActive = false
    private var recorder: AudioRecord? = null
    private var audioThread: Thread? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val cameraExecutor: ExecutorService = Executors.newSingleThreadExecutor()
    private val requestCamera = 201
    private val requestMic = 202

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(24, 28, 24, 24)
            setBackgroundColor(Color.rgb(246, 248, 251))
        }
        val title = TextView(this).apply {
            text = "Família Segura"
            textSize = 27f
            setTextColor(Color.rgb(22, 82, 60))
            gravity = Gravity.CENTER
        }
        val intro = TextView(this).apply {
            text = "Pré-visualização local ao vivo. Câmera e microfone só funcionam enquanto esta tela estiver aberta e após autorização."
            textSize = 15f
            setPadding(0, 14, 0, 16)
        }
        previewView = PreviewView(this).apply {
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(230)
            )
        }
        status = TextView(this).apply {
            textSize = 14f
            setTextColor(Color.DKGRAY)
            setPadding(0, 14, 0, 8)
        }
        cameraButton = Button(this).apply {
            text = "Iniciar câmera"
            setOnClickListener { toggleCamera() }
        }
        micButton = Button(this).apply {
            text = "Iniciar microfone"
            setOnClickListener { toggleMicrophone() }
        }
        audioLevel = TextView(this).apply {
            text = "Nível do microfone: desligado"
            textSize = 15f
            setPadding(0, 10, 0, 12)
        }
        val note = TextView(this).apply {
            text = "Privacidade: não há gravação nem envio remoto nesta versão. A câmera mostra a prévia neste aparelho; o microfone exibe apenas o nível de áudio. Feche esta tela ou toque em Parar para encerrar."
            textSize = 13f
            setTextColor(Color.rgb(75, 75, 75))
            setPadding(0, 16, 0, 12)
        }

        root.addView(title)
        root.addView(intro)
        root.addView(previewView)
        root.addView(cameraButton)
        root.addView(micButton)
        root.addView(audioLevel)
        root.addView(status)
        root.addView(note)

        val scroll = ScrollView(this).apply { addView(root) }
        setContentView(scroll)
        refreshStatus()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    private fun toggleCamera() {
        if (cameraActive) {
            stopCamera()
            return
        }
        if (!hasPermission(Manifest.permission.CAMERA)) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.CAMERA), requestCamera)
        } else {
            startCamera()
        }
    }

    private fun startCamera() {
        val providerFuture = ProcessCameraProvider.getInstance(this)
        providerFuture.addListener({
            try {
                cameraProvider = providerFuture.get()
                val preview = Preview.Builder().build().also {
                    it.setSurfaceProvider(previewView.surfaceProvider)
                }
                cameraProvider?.unbindAll()
                cameraProvider?.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview)
                cameraActive = true
                cameraButton.text = "Parar câmera"
                refreshStatus()
            } catch (error: Exception) {
                status.text = "Não foi possível iniciar a câmera: ${error.localizedMessage ?: "erro desconhecido"}"
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun stopCamera() {
        cameraProvider?.unbindAll()
        cameraActive = false
        cameraButton.text = "Iniciar câmera"
        refreshStatus()
    }

    private fun toggleMicrophone() {
        if (micActive) {
            stopMicrophone()
            return
        }
        if (!hasPermission(Manifest.permission.RECORD_AUDIO)) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), requestMic)
        } else {
            startMicrophone()
        }
    }

    private fun startMicrophone() {
        val sampleRate = 16_000
        val minSize = AudioRecord.getMinBufferSize(
            sampleRate,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        )
        if (minSize <= 0) {
            status.text = "Este aparelho não disponibilizou uma entrada de áudio compatível."
            return
        }
        try {
            val bufferSize = maxOf(minSize, sampleRate / 2)
            val audio = AudioRecord(
                MediaRecorder.AudioSource.MIC,
                sampleRate,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                bufferSize
            )
            if (audio.state != AudioRecord.STATE_INITIALIZED) {
                audio.release()
                status.text = "Não foi possível inicializar o microfone."
                return
            }
            recorder = audio
            micActive = true
            micButton.text = "Parar microfone"
            audio.startRecording()
            audioThread = Thread {
                val samples = ShortArray(bufferSize / 2)
                try {
                    while (micActive) {
                        val count = audio.read(samples, 0, samples.size)
                        if (count > 0) {
                            var sum = 0.0
                            for (i in 0 until count) {
                                val sample = samples[i].toDouble()
                                sum += sample * sample
                            }
                            val rms = sqrt(sum / count)
                            val db = if (rms > 0) (20 * log10(rms / 32767.0)).toInt() else -90
                            mainHandler.post {
                                if (micActive) audioLevel.text = "Nível do microfone: ${db.coerceAtLeast(-90)} dBFS"
                            }
                        }
                    }
                } catch (_: Exception) {
                    mainHandler.post { audioLevel.text = "Nível do microfone: indisponível" }
                } finally {
                    audio.release()
                    if (recorder === audio) recorder = null
                }
            }.apply { name = "FamiliaSeguraAudioMeter"; start() }
            refreshStatus()
        } catch (error: SecurityException) {
            status.text = "Permissão de microfone não concedida."
        } catch (error: Exception) {
            status.text = "Falha ao iniciar microfone: ${error.localizedMessage ?: "erro desconhecido"}"
        }
    }

    private fun stopMicrophone() {
        micActive = false
        try { recorder?.stop() } catch (_: Exception) { }
        micButton.text = "Iniciar microfone"
        audioLevel.text = "Nível do microfone: desligado"
        refreshStatus()
    }

    private fun hasPermission(permission: String) =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        if (granted && requestCode == requestCamera) startCamera()
        if (granted && requestCode == requestMic) startMicrophone()
        refreshStatus()
    }

    private fun refreshStatus() {
        if (!::status.isInitialized) return
        status.text = "Câmera: ${if (cameraActive) "ATIVA" else "parada"}  |  Microfone: ${if (micActive) "ATIVO" else "parado"}"
    }

    override fun onStop() {
        stopCamera()
        stopMicrophone()
        super.onStop()
    }

    override fun onDestroy() {
        cameraExecutor.shutdown()
        super.onDestroy()
    }
}
