package br.com.familiasegura

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

class LocationTrackingService : Service(), LocationListener {
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var manager: LocationManager
    private lateinit var connectivityManager: ConnectivityManager
    private var networkCallback: ConnectivityManager.NetworkCallback? = null
    private val prefs by lazy { getSharedPreferences("device_session_state", Context.MODE_PRIVATE) }
    private val queuePrefs by lazy { getSharedPreferences("location_outbox", Context.MODE_PRIVATE) }

    override fun onCreate() {
        super.onCreate()
        createChannel()
        startForeground(NOTIFICATION_ID, notification())
        manager = getSystemService(LOCATION_SERVICE) as LocationManager
        connectivityManager = getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            networkCallback = object : ConnectivityManager.NetworkCallback() {
                override fun onAvailable(network: Network) { io.execute { syncQueuedPoints() } }
            }
            try { connectivityManager.registerDefaultNetworkCallback(networkCallback!!) } catch (_: Exception) {}
        }
        beginUpdates()
        io.execute { syncQueuedPoints() }
    }

    private fun beginUpdates() {
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fine && !coarse) { stopSelf(); return }
        try {
            if (manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                manager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 30_000L, 10f, this)
                manager.getLastKnownLocation(LocationManager.GPS_PROVIDER)?.let { onLocationChanged(it) }
            }
            if (manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                manager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 60_000L, 25f, this)
                if (!manager.isProviderEnabled(LocationManager.GPS_PROVIDER)) manager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER)?.let { onLocationChanged(it) }
            }
        } catch (_: SecurityException) { stopSelf() }
    }

    override fun onLocationChanged(location: Location) {
        val point = JSONObject()
            .put("client_point_id", java.util.UUID.randomUUID().toString())
            .put("latitude", location.latitude)
            .put("longitude", location.longitude)
            .put("accuracy_m", location.accuracy.toDouble())
            .put("recorded_at", java.time.Instant.ofEpochMilli(location.time).toString())
            .put("provider", location.provider ?: "unknown")
        synchronized(queuePrefs) {
            val queue = try { JSONArray(queuePrefs.getString("points", "[]")) } catch (_: Exception) { JSONArray() }
            queue.put(point)
            while (queue.length() > 10000) queue.remove(0)
            queuePrefs.edit().putString("points", queue.toString()).apply()
        }
        io.execute { syncQueuedPoints() }
    }

    private fun syncQueuedPoints() {
        val deviceId = prefs.getString("device_uuid", null) ?: return
        val deviceSecret = SecureStore.get(this, "device_secret") ?: return
        val apiKey = SecureStore.get(this, "supabase_publishable_key") ?: return
        val queue = try { JSONArray(queuePrefs.getString("points", "[]")) } catch (_: Exception) { JSONArray() }
        if (queue.length() == 0) return
        val sent = mutableListOf<String>()
        for (i in 0 until queue.length()) {
            val point = queue.optJSONObject(i) ?: continue
            try {
                val body = JSONObject()
                    .put("p_client_point_id", point.getString("client_point_id"))
                    .put("p_device_uuid", deviceId)
                    .put("p_device_secret", deviceSecret)
                    .put("p_latitude", point.getDouble("latitude"))
                    .put("p_longitude", point.getDouble("longitude"))
                    .put("p_accuracy_m", point.optDouble("accuracy_m"))
                    .put("p_recorded_at", point.getString("recorded_at"))
                    .put("p_provider", point.optString("provider", "unknown"))
                val conn = (URL("https://cjgtrofbkgkzowjwvjix.supabase.co/rest/v1/rpc/record_device_location_v2").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    connectTimeout = 12000
                    readTimeout = 12000
                    setRequestProperty("apikey", apiKey)
                    setRequestProperty("Authorization", "Bearer $apiKey")
                    setRequestProperty("Content-Type", "application/json")
                    doOutput = true
                    outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                }
                val code = conn.responseCode
                val response = (if (code in 200..299) conn.inputStream else conn.errorStream)?.bufferedReader()?.use { it.readText() }.orEmpty()
                conn.disconnect()
                if (code !in 200..299 || response.trim() !in listOf("true", "[true]")) break
                sent.add(point.toString())
            } catch (_: Exception) { break }
        }
        if (sent.isNotEmpty()) {
            synchronized(queuePrefs) {
                val current = try { JSONArray(queuePrefs.getString("points", "[]")) } catch (_: Exception) { JSONArray() }
                val remaining = JSONArray()
                for (i in 0 until current.length()) {
                    val item = current.optJSONObject(i) ?: continue
                    if (!sent.contains(item.toString())) remaining.put(item)
                }
                queuePrefs.edit().putString("points", remaining.toString()).apply()
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int = START_STICKY
    override fun onBind(intent: Intent?): IBinder? = null
    override fun onDestroy() {
        try { manager.removeUpdates(this) } catch (_: Exception) {}
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) { try { networkCallback?.let { connectivityManager.unregisterNetworkCallback(it) } } catch (_: Exception) {} }
        io.shutdown()
        super.onDestroy()
    }
    private fun createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            val channel = NotificationChannel(CHANNEL_ID, "Localização compartilhada", NotificationManager.IMPORTANCE_LOW)
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        }
    }
    private fun notification(): Notification = NotificationCompat.Builder(this, CHANNEL_ID)
        .setSmallIcon(android.R.drawable.ic_menu_mylocation)
        .setContentTitle("Família Segura")
        .setContentText("Compartilhamento de localização ativo e visível")
        .setOngoing(true)
        .build()

    companion object {
        const val ACTION_START = "br.com.familiasegura.LOCATION_START"
        const val ACTION_STOP = "br.com.familiasegura.LOCATION_STOP"
        private const val CHANNEL_ID = "location_tracking"
        private const val NOTIFICATION_ID = 4202
    }
}
