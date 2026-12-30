package br.com.familiasegura

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

class DeviceHeartbeatWorker(context: Context, params: WorkerParameters) : Worker(context, params) {
    override fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences("device_session_state", Context.MODE_PRIVATE)
        val deviceId = prefs.getString("device_uuid", null) ?: return Result.success()
        val deviceSecret = SecureStore.get(applicationContext, "device_secret") ?: return Result.success()
        val apiKey = SecureStore.get(applicationContext, "supabase_publishable_key") ?: return Result.retry()
        return try {
            val battery = applicationContext.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
            val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
            val batteryPercent = if (level >= 0 && scale > 0) (level * 100 / scale).coerceIn(0, 100) else JSONObject.NULL
            val batteryStatus = battery?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            val charging = batteryStatus == BatteryManager.BATTERY_STATUS_CHARGING ||
                batteryStatus == BatteryManager.BATTERY_STATUS_FULL
            val connectionType = readConnectionType()

            val body = JSONObject()
                .put("p_device_uuid", deviceId)
                .put("p_device_secret", deviceSecret)
                .put("p_battery_percent", batteryPercent)
                .put("p_is_charging", charging)
                .put("p_connection_type", connectionType)
            val response = postRpc("device_status_heartbeat_v2", body, apiKey)
            if (response.first !in 200..299) return if (response.first >= 500 || response.first == 429) Result.retry() else Result.failure()
            if (response.second.trim() != "true" && response.second.trim() != "[true]") return Result.failure()

            // Best-effort background check: notify the device user to open the app.
            // Camera/microphone are never enabled by this worker; approval remains in MainActivity.
            notifyPendingMediaRequest(deviceId, deviceSecret, apiKey)
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    private fun notifyPendingMediaRequest(deviceId: String, deviceSecret: String, apiKey: String) {
        val result = postRpc(
            "poll_device_media_requests_v2",
            JSONObject().put("p_device_uuid", deviceId).put("p_device_secret", deviceSecret),
            apiKey
        )
        if (result.first !in 200..299) return
        val rows = try { JSONArray(result.second) } catch (_: Exception) { return }
        val sessionId = rows.optJSONObject(0)?.optString("session_id").orEmpty()
        if (sessionId.isBlank()) return
        val prefs = applicationContext.getSharedPreferences("device_session_state", Context.MODE_PRIVATE)
        if (prefs.getString("last_notified_media_session", null) == sessionId) return
        createMediaNotificationChannel()
        val openApp = PendingIntent.getActivity(
            applicationContext, 4301,
            Intent(applicationContext, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(applicationContext, MEDIA_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Família Segura — autorização solicitada")
            .setContentText("Abra o aplicativo para analisar e aceitar ou recusar a solicitação de câmera e microfone.")
            .setStyle(NotificationCompat.BigTextStyle().bigText("Uma solicitação de câmera e microfone foi recebida. Nenhum sensor foi ativado. Abra o Família Segura para analisar e aceitar ou recusar."))
            .setContentIntent(openApp)
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .build()
        try {
            NotificationManagerCompat.from(applicationContext).notify(MEDIA_NOTIFICATION_ID, notification)
            prefs.edit().putString("last_notified_media_session", sessionId).apply()
        } catch (_: SecurityException) {
            // Notifications may be disabled by the user; the app remains usable in foreground.
        }
    }

    private fun createMediaNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = applicationContext.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(MEDIA_CHANNEL_ID, "Solicitações de autorização", NotificationManager.IMPORTANCE_HIGH)
            )
        }
    }

    private fun postRpc(name: String, body: JSONObject, apiKey: String): Pair<Int, String> {
        val conn = (URL("https://cjgtrofbkgkzowjwvjix.supabase.co/rest/v1/rpc/$name").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 15000
            readTimeout = 15000
            setRequestProperty("apikey", apiKey)
            setRequestProperty("Authorization", "Bearer $apiKey")
            setRequestProperty("Content-Type", "application/json")
            doOutput = true
            outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        }
        val code = conn.responseCode
        val text = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
        conn.disconnect()
        return code to text
    }

    private fun readConnectionType(): String {
        val manager = applicationContext.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val network = manager.activeNetwork ?: return "none"
        val caps = manager.getNetworkCapabilities(network) ?: return "unknown"
        return when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "mobile"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
            else -> "unknown"
        }
    }

    companion object {
        private const val UNIQUE_NAME = "familia-segura-device-heartbeat"
        private const val MEDIA_CHANNEL_ID = "media_request_alerts"
        private const val MEDIA_NOTIFICATION_ID = 4301

        fun schedule(context: Context) {
            val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
            val request = PeriodicWorkRequestBuilder<DeviceHeartbeatWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .setInitialDelay(15, TimeUnit.MINUTES)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                UNIQUE_NAME, ExistingPeriodicWorkPolicy.UPDATE, request
            )
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_NAME)
        }
    }
}
