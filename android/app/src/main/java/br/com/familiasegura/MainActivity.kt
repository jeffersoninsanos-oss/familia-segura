package br.com.familiasegura

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

class MainActivity : ComponentActivity() {
    private lateinit var status: TextView
    private lateinit var cameraButton: Button
    private lateinit var micButton: Button
    private var pendingCamera = false
    private var pendingMic = false
    private val requestCamera = 201
    private val requestMic = 202
    private val requestNotifications = 203
    private val prefs by lazy { getSharedPreferences("device_session_state", MODE_PRIVATE) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(28, 36, 28, 28)
            setBackgroundColor(Color.rgb(246, 248, 251))
        }
        val title = TextView(this).apply {
            text = "Família Segura"
            textSize = 27f
            setTextColor(Color.rgb(22, 82, 60))
            gravity = Gravity.CENTER
        }
        val intro = TextView(this).apply {
            text = "As sessões autorizadas continuam ativas ao sair desta tela. Uma notificação permanente informa quando câmera ou microfone estão em uso."
            textSize = 15f
            setPadding(0, 18, 0, 18)
        }
        cameraButton = Button(this).apply { setOnClickListener { toggleCamera() } }
        micButton = Button(this).apply { setOnClickListener { toggleMic() } }
        status = TextView(this).apply {
            textSize = 15f
            setTextColor(Color.DKGRAY)
            setPadding(0, 20, 0, 16)
        }
        val stop = Button(this).apply {
            text = "Parar todas as sessões"
            setOnClickListener { sendServiceAction(DeviceSessionService.ACTION_STOP_ALL) }
        }
        val note = TextView(this).apply {
            text = "Privacidade: esta versão mantém a câmera e o microfone ativos localmente, sem transmitir ou gravar mídia. O Android mostra uma notificação enquanto a sessão está ativa. Inicie cada recurso com o aplicativo aberto; o painel remoto ainda será integrado em uma etapa posterior."
            textSize = 13f
            setTextColor(Color.rgb(75, 75, 75))
            setPadding(0, 18, 0, 12)
        }
        root.addView(title); root.addView(intro); root.addView(cameraButton)
        root.addView(micButton); root.addView(stop); root.addView(status); root.addView(note)
        setContentView(root)
        requestNotificationPermissionIfNeeded()
        refresh()
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), requestNotifications)
        }
    }

    private fun toggleCamera() {
        if (prefs.getBoolean(DeviceSessionService.EXTRA_CAMERA, false)) {
            sendServiceAction(DeviceSessionService.ACTION_STOP_CAMERA)
            return
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            pendingCamera = true
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.CAMERA), requestCamera)
        } else {
            beginSession(true, prefs.getBoolean(DeviceSessionService.EXTRA_MIC, false))
        }
    }

    private fun toggleMic() {
        if (prefs.getBoolean(DeviceSessionService.EXTRA_MIC, false)) {
            sendServiceAction(DeviceSessionService.ACTION_STOP_MIC)
            return
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingMic = true
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.RECORD_AUDIO), requestMic)
        } else {
            beginSession(prefs.getBoolean(DeviceSessionService.EXTRA_CAMERA, false), true)
        }
    }

    private fun beginSession(camera: Boolean, mic: Boolean) {
        if (!camera && !mic) return
        val intent = Intent(this, DeviceSessionService::class.java).apply {
            action = DeviceSessionService.ACTION_START
            putExtra(DeviceSessionService.EXTRA_CAMERA, camera)
            putExtra(DeviceSessionService.EXTRA_MIC, mic)
        }
        ContextCompat.startForegroundService(this, intent)
        window.decorView.postDelayed({ refresh() }, 500)
    }

    private fun sendServiceAction(action: String) {
        startService(Intent(this, DeviceSessionService::class.java).setAction(action))
        window.decorView.postDelayed({ refresh() }, 500)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        val granted = grantResults.isNotEmpty() && grantResults[0] == PackageManager.PERMISSION_GRANTED
        if (granted && requestCode == requestCamera && pendingCamera) beginSession(true, prefs.getBoolean(DeviceSessionService.EXTRA_MIC, false))
        if (granted && requestCode == requestMic && pendingMic) beginSession(prefs.getBoolean(DeviceSessionService.EXTRA_CAMERA, false), true)
        pendingCamera = false; pendingMic = false
        refresh()
    }

    private fun refresh() {
        val camera = prefs.getBoolean(DeviceSessionService.EXTRA_CAMERA, false)
        val mic = prefs.getBoolean(DeviceSessionService.EXTRA_MIC, false)
        cameraButton.text = if (camera) "Desativar câmera" else "Ativar câmera"
        micButton.text = if (mic) "Desativar microfone" else "Ativar microfone"
        status.text = "Câmera: ${if (camera) "ATIVA" else "parada"}  |  Microfone: ${if (mic) "ATIVO" else "parado"}"
    }

    override fun onResume() { super.onResume(); refresh() }
}
