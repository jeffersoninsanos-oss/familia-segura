package br.com.familiasegura

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.view.Gravity
import android.graphics.Color
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

class MainActivity : Activity() {
    private lateinit var status: TextView
    private val cameraRequest = 100
    private val audioRequest = 101
    private val locationRequest = 102

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(36, 56, 36, 36)
            setBackgroundColor(Color.rgb(246, 248, 251))
        }
        val title = TextView(this).apply {
            text = "Família Segura"
            textSize = 28f
            setTextColor(Color.rgb(22, 82, 60))
            gravity = Gravity.CENTER
        }
        val intro = TextView(this).apply {
            text = "Dispositivo vinculado com transparência. Cada recurso sensível só funciona após autorização explícita e enquanto estiver em uso visível."
            textSize = 16f
            setPadding(0, 24, 0, 24)
        }
        status = TextView(this).apply {
            textSize = 15f
            setTextColor(Color.DKGRAY)
            text = "Câmera: não autorizada\nMicrofone: não autorizado\nLocalização: não autorizada"
            setPadding(0, 12, 0, 24)
        }
        root.addView(title)
        root.addView(intro)
        root.addView(status)
        root.addView(actionButton("Autorizar câmera") { request(Manifest.permission.CAMERA, cameraRequest) })
        root.addView(actionButton("Autorizar microfone") { request(Manifest.permission.RECORD_AUDIO, audioRequest) })
        root.addView(actionButton("Autorizar localização") { request(Manifest.permission.ACCESS_FINE_LOCATION, locationRequest) })
        root.addView(TextView(this).apply {
            text = "Este protótipo não transmite áudio/vídeo remotamente nem grava em segundo plano. A pessoa usando o aparelho mantém controle das permissões nas configurações do Android."
            textSize = 13f
            setPadding(0, 28, 0, 0)
        })
        setContentView(root)
        refreshStatus()
    }

    private fun actionButton(label: String, action: () -> Unit) = Button(this).apply {
        text = label
        setOnClickListener { action() }
    }

    private fun request(permission: String, code: Int) {
        if (ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED) {
            refreshStatus()
        } else {
            ActivityCompat.requestPermissions(this, arrayOf(permission), code)
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        refreshStatus()
    }

    private fun granted(permission: String) =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    private fun refreshStatus() {
        status.text = "Câmera: ${if (granted(Manifest.permission.CAMERA)) "autorizada" else "não autorizada"}\n" +
            "Microfone: ${if (granted(Manifest.permission.RECORD_AUDIO)) "autorizado" else "não autorizado"}\n" +
            "Localização: ${if (granted(Manifest.permission.ACCESS_FINE_LOCATION)) "autorizada" else "não autorizada"}"
    }
}
