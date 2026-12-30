package br.com.familiasegura

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.app.AlertDialog
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.view.Gravity
import android.widget.*
import androidx.activity.ComponentActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import java.util.concurrent.Executors

class MainActivity : ComponentActivity() {
    companion object {
        private const val BASE = "https://cjgtrofbkgkzowjwvjix.supabase.co"
        private const val REQ_CAMERA = 201
        private const val REQ_MIC = 202
        private const val REQ_NOTIF = 203
        private const val REQ_LOCATION = 204
        private const val REQ_BACKGROUND_LOCATION = 205
        private const val REQ_MEDIA_SESSION = 206
    }
    private val io = Executors.newSingleThreadExecutor()
    private val prefs by lazy { getSharedPreferences("device_session_state", MODE_PRIVATE) }
    private lateinit var status: TextView
    private lateinit var mediaPollStatus: TextView
    private lateinit var cameraButton: Button
    private lateinit var micButton: Button
    private lateinit var locationButton: Button
    private lateinit var email: EditText
    private lateinit var password: EditText
    private lateinit var key: EditText
    private lateinit var code: EditText
    private var pendingCamera = false
    private var pendingMic = false
    private var pendingMediaSessionId: String? = null
    private val mediaPollHandler = Handler(Looper.getMainLooper())
    @Volatile private var mediaPollBusy = false
    private var mediaPromptOpen = false
    private val mediaPollRunnable = object : Runnable {
        override fun run() {
            pollMediaRequests()
            mediaPollHandler.postDelayed(this, 5000)
        }
    }

    private fun secret(name: String) = SecureStore.get(this, name)
    private fun save(name: String, value: String) = SecureStore.put(this, name, value)
    private fun apiKey() = secret("supabase_publishable_key") ?: ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val scroll = ScrollView(this)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(26, 28, 26, 28)
            setBackgroundColor(Color.rgb(246, 248, 251))
        }
        scroll.addView(root)
        root.addView(TextView(this).apply {
            text = "Família Segura"; textSize = 27f; gravity = Gravity.CENTER
            setTextColor(Color.rgb(22, 82, 60))
        })
        root.addView(label("Entre com o mesmo e-mail e senha do painel no computador."))
        root.addView(section("Configuração de conexão"))
        key = field("Chave publicável do Supabase (sb_publishable_…)", false)
        key.setText(apiKey()); root.addView(key)
        root.addView(button("Salvar chave de conexão") {
            val v = key.text.toString().trim()
            if (!v.startsWith("sb_publishable_") && !v.startsWith("eyJ")) toast("Informe a chave publicável correta.")
            else { save("supabase_publishable_key", v); toast("Chave salva com proteção do Android.") }
        })
        root.addView(section("Login do responsável"))
        email = field("E-mail da conta do painel", false); root.addView(email)
        password = field("Senha da conta", true); root.addView(password)
        root.addView(button("Entrar no Família Segura") { login() })
        root.addView(button("Sair da conta neste celular") {
            SecureStore.remove(this, "auth_access_token")
            SecureStore.remove(this, "auth_user_id")
            toast("Sessão encerrada. O sinal do aparelho vinculado continua independente da conta.")
        })
        root.addView(section("Vincular este celular ao painel"))
        root.addView(label("Gere um código no painel do computador e digite-o aqui. Ele expira em 10 minutos e só pode ser usado uma vez."))
        code = field("Código de pareamento", false); root.addView(code)
        root.addView(button("Vincular ao painel") { pair() })
        root.addView(button("Verificar conexão") { heartbeat() })
        root.addView(section("Localização do aparelho"))
        root.addView(label("Com sua autorização, o compartilhamento visível registra a posição pelo GPS, guarda pontos sem internet e sincroniza quando a conexão voltar. O serviço pode ser interrompido a qualquer momento."))
        locationButton = button(if (prefs.getBoolean("location_tracking_enabled", false)) "Parar compartilhamento de localização" else "Iniciar compartilhamento de localização") { toggleLocationTracking() }; root.addView(locationButton)
        root.addView(section("Histórico salvo neste aparelho"))
        root.addView(label("Os pontos GPS ficam guardados no celular mesmo depois de enviados ao painel. O histórico pode ser consultado sem internet."))
        root.addView(button("Consultar histórico GPS local") { showLocalLocationHistory() })
        root.addView(button("Abrir mapa offline de Cotia") { startActivity(Intent(this, CotiaMapActivity::class.java)) })
        root.addView(section("Recursos locais autorizados"))
        root.addView(label("Câmera e microfone só são usados após aceitar uma solicitação no celular e conceder as permissões do Android. Uma notificação permanente mostra a sessão e permite pará-la."))
        cameraButton = button("Ativar câmera") { toggleCamera() }; root.addView(cameraButton)
        micButton = button("Ativar microfone") { toggleMic() }; root.addView(micButton)
        root.addView(button("Parar todas as sessões") { sendServiceAction(DeviceSessionService.ACTION_STOP_ALL) })
        status = label(""); root.addView(status)
        mediaPollStatus = label("Solicitações remotas: aguardando primeira consulta.")
        root.addView(mediaPollStatus)
        root.addView(label("Privacidade: a senha não é armazenada. A sessão e a credencial do dispositivo ficam protegidas pelo Android Keystore. O pareamento não ativa câmera, microfone ou localização remotamente."))
        setContentView(scroll)
        requestNotificationPermissionIfNeeded()
        if (!secret("device_secret").isNullOrBlank()) DeviceHeartbeatWorker.schedule(this)
        refresh()
    }

    private fun section(s: String) = TextView(this).apply {
        text = s; textSize = 18f; setTextColor(Color.rgb(22,82,60)); setPadding(0,22,0,8)
    }
    private fun label(s: String) = TextView(this).apply {
        text = s; textSize = 14f; setTextColor(Color.DKGRAY); setPadding(0,8,0,10)
    }
    private fun field(h: String, isPassword: Boolean) = EditText(this).apply {
        hint = h; textSize = 15f; setSingleLine(true); setPadding(16,10,16,10)
        inputType = if (isPassword) android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD else android.text.InputType.TYPE_CLASS_TEXT
    }
    private fun button(s: String, action: () -> Unit) = Button(this).apply {
        text = s; isAllCaps = false; setOnClickListener { action() }
    }

    private fun login() {
        if (apiKey().isBlank()) { toast("Salve primeiro a chave publicável."); return }
        val mail = email.text.toString().trim()
        val pass = password.text.toString()
        if (mail.isBlank() || pass.isBlank()) { toast("Informe e-mail e senha."); return }
        runTask("Autenticando…") {
            val data = request("/auth/v1/token?grant_type=password", JSONObject().put("email",mail).put("password",pass), null)
            val access = data.optString("access_token")
            val uid = data.optJSONObject("user")?.optString("id").orEmpty()
            if (access.isBlank() || uid.isBlank()) throw Exception("Login sem sessão válida.")
            save("auth_access_token", access); save("auth_user_id", uid)
            runOnUiThread { password.setText("") }
            "Login realizado. Agora você pode vincular o celular."
        }
    }

    private fun pair() {
        val token = secret("auth_access_token")
        if (token.isNullOrBlank()) { toast("Entre primeiro com a conta do painel."); return }
        val pairingCode = code.text.toString().trim().uppercase()
        if (pairingCode.length < 8) { toast("Digite o código completo do painel."); return }
        runTask("Vinculando…") {
            val deviceId = prefs.getString("device_uuid", null) ?: UUID.randomUUID().toString().also { prefs.edit().putString("device_uuid",it).apply() }
            val body = JSONObject().put("p_pairing_code",pairingCode)
                .put("p_device_uuid",deviceId)
                .put("p_device_label",(Build.MANUFACTURER + " " + Build.MODEL).take(80))
                .put("p_platform","android")
            val result = rpc("redeem_device_pairing_invite_v2",body,token)
            val row = if (result is JSONArray) result.optJSONObject(0) else result as? JSONObject
            val deviceSecret = row?.optString("device_secret").orEmpty()
            if (deviceSecret.isBlank()) throw Exception("O servidor não retornou a credencial do aparelho.")
            save("device_secret",deviceSecret)
            save("device_link_id",row?.optString("device_link_id").orEmpty())
            DeviceHeartbeatWorker.schedule(this)
            runOnUiThread { code.setText("") }
            "Celular vinculado com sucesso ao painel."
        }
    }

    private fun heartbeat() {
        val deviceSecret = secret("device_secret")
        val deviceId = prefs.getString("device_uuid",null)
        if (deviceSecret.isNullOrBlank() || deviceId.isNullOrBlank()) { toast("Este celular ainda não foi vinculado."); return }
        runTask("Verificando vínculo…") {
            val result = rpc("device_pairing_heartbeat_v2",JSONObject().put("p_device_uuid",deviceId).put("p_device_secret",deviceSecret),null)
            val ok = when(result) { is JSONArray -> result.optBoolean(0); is JSONObject -> result.optBoolean("_scalar", result.optBoolean("device_pairing_heartbeat_v2")); is Boolean -> result; else -> result.toString().contains("true") }
            if (!ok) throw Exception("Vínculo não confirmado. Gere outro código no painel.")
            "Conexão confirmada com o painel."
        }
    }

    private fun runTask(wait: String, task: () -> String) {
        status.text = wait
        io.execute {
            try { val msg = task(); runOnUiThread { status.text=msg; toast(msg) } }
            catch(e: Exception) { val msg=e.message ?: "Falha de comunicação."; runOnUiThread { status.text=msg; toast(msg) } }
        }
    }

    private fun request(path: String, body: JSONObject, access: String?): JSONObject {
        val publishable = apiKey()
        if (publishable.isBlank()) throw Exception("Chave publicável não configurada.")
        val conn = (URL(BASE+path).openConnection() as HttpURLConnection).apply {
            requestMethod="POST"; connectTimeout=15000; readTimeout=15000
            setRequestProperty("apikey",publishable)
            setRequestProperty("Authorization","Bearer " + (access ?: publishable))
            setRequestProperty("Content-Type","application/json")
            doOutput=true; outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
        }
        val statusCode=conn.responseCode
        val stream=if(statusCode in 200..299) conn.inputStream else conn.errorStream
        val text=stream?.bufferedReader()?.use { it.readText() }.orEmpty()
        conn.disconnect()
        if(statusCode !in 200..299) {
            val message=try { val j=JSONObject(text); j.optString("message").ifBlank { j.optString("msg").ifBlank { j.optString("error_description").ifBlank { text } } } } catch(_:Exception) { text }
            throw Exception(message.ifBlank { "Erro HTTP $statusCode" })
        }
        return when { text.trim().startsWith("[") -> JSONObject().put("_array",JSONArray(text)); text.trim() == "true" -> JSONObject().put("_scalar",true); text.trim() == "false" -> JSONObject().put("_scalar",false); text.trim().startsWith("\"") -> JSONObject().put("_scalar_text",org.json.JSONTokener(text).nextValue()); else -> JSONObject(text) }
    }
    private fun rpc(name:String, body:JSONObject, access:String?): Any {
        val result=request("/rest/v1/rpc/"+name,body,access)
        return result.opt("_array") ?: result
    }

    // Solicitações remotas são apenas notificadas enquanto o app está aberto e visível.
    // A câmera/microfone nunca são ligados sem aceite explícito nesta tela.
    private fun pollMediaRequests() {
        val deviceSecret = secret("device_secret") ?: return
        val deviceId = prefs.getString("device_uuid", null) ?: return
        if (mediaPollBusy || isFinishing || isDestroyed) return
        mediaPollBusy = true
        io.execute {
            try {
                val result = rpc("poll_device_media_requests_v2",
                    JSONObject().put("p_device_uuid", deviceId).put("p_device_secret", deviceSecret), null)
                val rows = result as? JSONArray
                val row = rows?.optJSONObject(0)
                val sessionId = row?.optString("session_id").orEmpty()
                val checkedAt = java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.getDefault()).format(java.util.Date())
                runOnUiThread {
                    if (::mediaPollStatus.isInitialized) {
                        mediaPollStatus.text = if (sessionId.isBlank()) {
                            "Solicitações remotas: consulta OK às $checkedAt; nenhuma solicitação pendente encontrada."
                        } else {
                            "Solicitações remotas: consulta OK às $checkedAt; solicitação pendente encontrada."
                        }
                    }
                    if (sessionId.isNotBlank() && !isFinishing && !isDestroyed && !mediaPromptOpen &&
                        prefs.getString("last_media_prompt_session", null) != sessionId) {
                        showMediaConsentDialog(sessionId)
                    }
                }
            } catch (e: Exception) {
                val checkedAt = java.text.SimpleDateFormat("HH:mm:ss", java.util.Locale.getDefault()).format(java.util.Date())
                val detail = e.message ?: "sem conexão"
                runOnUiThread {
                    if (::mediaPollStatus.isInitialized) mediaPollStatus.text = "Solicitações remotas: falha às $checkedAt — $detail"
                }
            } finally { mediaPollBusy = false }
        }
    }

    private fun showMediaConsentDialog(sessionId: String) {
        if (mediaPromptOpen || isFinishing || isDestroyed) return
        mediaPromptOpen = true
        try {
            val dialog = AlertDialog.Builder(this)
                .setTitle("Solicitação de câmera e microfone")
                .setMessage("O responsável solicitou uma sessão de áudio e vídeo. Se aceitar, o aplicativo solicitará as permissões necessárias e mostrará um indicador visível. Você pode recusar ou encerrar a sessão neste celular.")
                .setCancelable(false)
                .setPositiveButton("Aceitar") { _, _ -> respondMediaRequest(sessionId, true) }
                .setNegativeButton("Recusar") { _, _ -> respondMediaRequest(sessionId, false) }
                .setOnDismissListener { mediaPromptOpen = false }
                .create()
            dialog.show()
            prefs.edit().putString("last_media_prompt_session", sessionId).apply()
            if (::mediaPollStatus.isInitialized) mediaPollStatus.text = "Solicitações remotas: autorização exibida no celular. Aguardando sua escolha."
        } catch (e: Exception) {
            mediaPromptOpen = false
            if (::mediaPollStatus.isInitialized) mediaPollStatus.text = "Solicitações remotas: solicitação encontrada, mas não foi possível abrir a autorização: ${e.message ?: "erro de tela"}"
        }
    }

    private fun respondMediaRequest(sessionId: String, approved: Boolean) {
        val deviceSecret = secret("device_secret") ?: return
        val deviceId = prefs.getString("device_uuid", null) ?: return
        runTask(if (approved) "Enviando aceite…" else "Enviando recusa…") {
            rpc("respond_device_media_session_v2",
                JSONObject().put("p_session_id", sessionId).put("p_device_uuid", deviceId)
                    .put("p_device_secret", deviceSecret).put("p_approved", approved), null)
            if (approved) {
                runOnUiThread {
                    pendingMediaSessionId = sessionId
                    val missing = arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO)
                        .filter { ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED }
                        .toTypedArray()
                    if (missing.isEmpty()) { pendingMediaSessionId = null; beginSession(true, true, sessionId) }
                    else ActivityCompat.requestPermissions(this, missing, REQ_MEDIA_SESSION)
                }
                "Solicitação aceita. O Android pedirá as permissões antes de iniciar a sessão visível."
            } else "Solicitação recusada no celular."
        }
    }

    private fun endApprovedMediaSession(sessionId: String) {
        val deviceSecret = secret("device_secret") ?: return
        val deviceId = prefs.getString("device_uuid", null) ?: return
        io.execute {
            try {
                rpc("set_device_media_session_state_v2",
                    JSONObject().put("p_session_id", sessionId).put("p_device_uuid", deviceId)
                        .put("p_device_secret", deviceSecret).put("p_state", "ended"), null)
            } catch (_: Exception) { }
        }
    }

    private fun showLocalLocationHistory() {
        val historyPrefs = getSharedPreferences("location_history", MODE_PRIVATE)
        val points = try { JSONArray(historyPrefs.getString("points", "[]")) } catch (_: Exception) { JSONArray() }
        if (points.length() == 0) {
            AlertDialog.Builder(this).setTitle("Histórico GPS")
                .setMessage("Ainda não há pontos gravados. Inicie o compartilhamento autorizado de localização para começar a registrar.")
                .setPositiveButton("Fechar", null).show()
            return
        }
        val lines = ArrayList<String>()
        val start = maxOf(0, points.length() - 100)
        for (i in points.length() - 1 downTo start) {
            val p = points.optJSONObject(i) ?: continue
            val time = p.optString("recorded_at")
            val lat = p.optDouble("latitude")
            val lon = p.optDouble("longitude")
            val accuracy = p.optDouble("accuracy_m", -1.0)
            val accuracyText = if (accuracy >= 0) "${accuracy.toInt()} m" else "não informada"
            lines.add("$time\n$lat, $lon  |  precisão: $accuracyText")
        }
        val message = "Total armazenado neste aparelho: ${points.length()} pontos. Exibindo os 100 mais recentes.\n\n" + lines.joinToString("\n\n")
        AlertDialog.Builder(this).setTitle("Histórico GPS local")
            .setMessage(message).setPositiveButton("Fechar", null)
            .setNeutralButton("Atualizar") { _, _ -> showLocalLocationHistory() }.show()
    }

    private fun toggleLocationTracking() {
        if (prefs.getBoolean("location_tracking_enabled", false)) {
            startService(Intent(this, LocationTrackingService::class.java).setAction(LocationTrackingService.ACTION_STOP))
            prefs.edit().putBoolean("location_tracking_enabled", false)
                .putString("location_service_status", "Compartilhamento interrompido pelo usuário.").apply()
            locationButton.text = "Iniciar compartilhamento de localização"
            toast("Compartilhamento de localização interrompido.")
            return
        }
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fine && !coarse) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), REQ_LOCATION)
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_BACKGROUND_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION), REQ_BACKGROUND_LOCATION)
            return
        }
        startLocationTracking()
    }

    private fun startLocationTracking() {
        try {
            val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            if (!fine && !coarse) {
                toast("Autorize a localização antes de iniciar o compartilhamento.")
                return
            }
            val intent = Intent(this, LocationTrackingService::class.java).setAction(LocationTrackingService.ACTION_START)
            ContextCompat.startForegroundService(this, intent)
            prefs.edit().putBoolean("location_tracking_enabled", true)
                .putString("location_service_status", "Solicitando início do serviço…").apply()
            locationButton.text = "Parar compartilhamento de localização"
            status.text = "Solicitando início do compartilhamento…"
            window.decorView.postDelayed({ refresh() }, 1500)
        } catch (e: Exception) {
            prefs.edit().putBoolean("location_tracking_enabled", false)
                .putString("location_service_status", "Falha ao iniciar: ${e.message ?: "verifique as permissões"}").apply()
            locationButton.text = "Iniciar compartilhamento de localização"
            status.text = prefs.getString("location_service_status", "")
            toast("Não foi possível iniciar localização: " + (e.message ?: "verifique as permissões"))
        }
    }

    private fun requestLocation() {
        val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fine && !coarse) {
            ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION), REQ_LOCATION)
            return
        }
        readCurrentLocation()
    }

    private fun readCurrentLocation() {
        try {
            val manager = getSystemService(LOCATION_SERVICE) as LocationManager
            val provider = when {
                manager.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
                manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
                else -> { toast("Ative a localização do Android nas configurações."); return }
            }
            status.text = "Buscando posição… mantenha o app aberto."
            if (Build.VERSION.SDK_INT >= 30) {
                manager.getCurrentLocation(provider, null, mainExecutor) { loc ->
                    if (loc != null) status.text = "Localização obtida: " + loc.latitude + ", " + loc.longitude
                    else status.text = "Não foi possível obter posição. Tente em área aberta com GPS ligado."
                }
            } else {
                @Suppress("DEPRECATION")
                manager.requestSingleUpdate(provider, object : LocationListener {
                    override fun onLocationChanged(loc: Location) { status.text = "Localização obtida: " + loc.latitude + ", " + loc.longitude }
                    @Deprecated("Deprecated by Android") override fun onStatusChanged(provider: String?, statusValue: Int, extras: Bundle?) {}
                    override fun onProviderEnabled(provider: String) {}
                    override fun onProviderDisabled(provider: String) {}
                }, mainLooper)
            }
        } catch (e: SecurityException) { toast("Permissão de localização não concedida.") }
        catch (e: Exception) { toast("Falha ao consultar GPS: " + (e.message ?: "verifique as configurações")) }
    }

    private fun toggleCamera() {
        if(prefs.getBoolean(DeviceSessionService.EXTRA_CAMERA,false)) { sendServiceAction(DeviceSessionService.ACTION_STOP_CAMERA); return }
        if(ContextCompat.checkSelfPermission(this,Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED) {
            pendingCamera=true; ActivityCompat.requestPermissions(this,arrayOf(Manifest.permission.CAMERA),REQ_CAMERA)
        } else beginSession(true,prefs.getBoolean(DeviceSessionService.EXTRA_MIC,false))
    }
    private fun toggleMic() {
        if(prefs.getBoolean(DeviceSessionService.EXTRA_MIC,false)) { sendServiceAction(DeviceSessionService.ACTION_STOP_MIC); return }
        if(ContextCompat.checkSelfPermission(this,Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED) {
            pendingMic=true; ActivityCompat.requestPermissions(this,arrayOf(Manifest.permission.RECORD_AUDIO),REQ_MIC)
        } else beginSession(prefs.getBoolean(DeviceSessionService.EXTRA_CAMERA,false),true)
    }
    private fun beginSession(camera:Boolean,mic:Boolean, mediaSessionId:String? = null) {
        if(!camera && !mic) return
        val intent=Intent(this,DeviceSessionService::class.java).apply {
            action=DeviceSessionService.ACTION_START
            putExtra(DeviceSessionService.EXTRA_CAMERA,camera); putExtra(DeviceSessionService.EXTRA_MIC,mic)
            if (mediaSessionId != null) putExtra(DeviceSessionService.EXTRA_MEDIA_SESSION_ID, mediaSessionId)
        }
        ContextCompat.startForegroundService(this,intent)
        window.decorView.postDelayed({refresh()},500)
    }
    private fun sendServiceAction(action:String) {
        startService(Intent(this,DeviceSessionService::class.java).setAction(action))
        window.decorView.postDelayed({refresh()},500)
    }
    private fun requestNotificationPermissionIfNeeded() {
        if(Build.VERSION.SDK_INT>=33 && ContextCompat.checkSelfPermission(this,Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
            ActivityCompat.requestPermissions(this,arrayOf(Manifest.permission.POST_NOTIFICATIONS),REQ_NOTIF)
    }
    override fun onRequestPermissionsResult(requestCode:Int,permissions:Array<String>,grantResults:IntArray) {
        super.onRequestPermissionsResult(requestCode,permissions,grantResults)
        val granted=grantResults.isNotEmpty() && grantResults[0]==PackageManager.PERMISSION_GRANTED
        if(requestCode==REQ_LOCATION) {
            if(granted) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                    ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_BACKGROUND_LOCATION) != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(this, arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION), REQ_BACKGROUND_LOCATION)
                } else startLocationTracking()
            } else toast("Permissão de localização negada.")
        }
        if(requestCode==REQ_BACKGROUND_LOCATION) {
            if(granted) startLocationTracking()
            else toast("Para compartilhar localização com o app em segundo plano, habilite 'Permitir o tempo todo' nas configurações de localização do Família Segura.")
        }
        if(granted && requestCode==REQ_CAMERA && pendingCamera) beginSession(true,prefs.getBoolean(DeviceSessionService.EXTRA_MIC,false))
        if(granted && requestCode==REQ_MIC && pendingMic) beginSession(prefs.getBoolean(DeviceSessionService.EXTRA_CAMERA,false),true)
        if (requestCode == REQ_MEDIA_SESSION) {
            val sessionId = pendingMediaSessionId
            pendingMediaSessionId = null
            if (permissions.isNotEmpty() && permissions.indices.all { grantResults.getOrNull(it) == PackageManager.PERMISSION_GRANTED } && sessionId != null) beginSession(true, true, sessionId)
            else if (sessionId != null) { toast("Permissões negadas. A sessão não foi iniciada."); endApprovedMediaSession(sessionId) }
        }
        pendingCamera=false; pendingMic=false; refresh()
    }
    private fun refresh() {
        if(!::status.isInitialized) return
        val cam=prefs.getBoolean(DeviceSessionService.EXTRA_CAMERA,false)
        val mic=prefs.getBoolean(DeviceSessionService.EXTRA_MIC,false)
        cameraButton.text=if(cam) "Desativar câmera" else "Ativar câmera"
        micButton.text=if(mic) "Desativar microfone" else "Ativar microfone"
        val tracking = prefs.getBoolean("location_tracking_enabled", false)
        if (::locationButton.isInitialized) locationButton.text = if (tracking) "Parar compartilhamento de localização" else "Iniciar compartilhamento de localização"
        val locationStatus = prefs.getString("location_service_status", if (tracking) "Iniciando serviço…" else "Compartilhamento desligado")
        val lastCaptured = prefs.getString("location_last_captured_at", null)
        val lastSent = prefs.getString("location_last_sent_at", null)
        val queue = try { org.json.JSONArray(getSharedPreferences("location_outbox", MODE_PRIVATE).getString("points", "[]")).length() } catch (_: Exception) { 0 }
        status.text = "Localização: $locationStatus\nÚltima posição: ${lastCaptured ?: "nenhuma"}\nÚltimo envio: ${lastSent ?: "nenhum"}\nPontos aguardando envio: $queue\nCâmera: ${if(cam) "ATIVA" else "parada"} | Microfone: ${if(mic) "ATIVO" else "parado"} | Pareamento: ${if(secret("device_secret").isNullOrBlank()) "pendente" else "registrado"}"
    }
    private fun toast(s:String)=Toast.makeText(this,s,Toast.LENGTH_LONG).show()
    override fun onResume(){
        super.onResume()
        if(::status.isInitialized) {
            refresh()
            // Retoma somente o compartilhamento de localização já autorizado pelo usuário.
            if (prefs.getBoolean("location_tracking_enabled", false)) {
                val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
                val background = Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
                    ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED
                if ((fine || coarse) && background) {
                    try {
                        ContextCompat.startForegroundService(this, Intent(this, LocationTrackingService::class.java).setAction(LocationTrackingService.ACTION_START))
                    } catch (e: Exception) {
                        prefs.edit().putString("location_service_status", "Não foi possível retomar: ${e.message ?: "verifique as permissões"}").apply()
                        refresh()
                    }
                } else {
                    prefs.edit().putBoolean("location_tracking_enabled", false)
                        .putString("location_service_status", "Permissão de localização em segundo plano precisa ser revisada nas configurações do Android.").apply()
                    refresh()
                }
            }
            // If an already-approved remote media session is still active, ask the
            // foreground service to recover its camera capture after unlock/resume.
            // This does not create a new session or request permissions again.
            if (!prefs.getString("approved_media_session_id", null).isNullOrBlank()) {
                try {
                    startService(Intent(this, DeviceSessionService::class.java)
                        .setAction(DeviceSessionService.ACTION_RECOVER_CAMERA))
                } catch (_: Exception) { }
            }
            if(!secret("device_secret").isNullOrBlank()) {
                heartbeat()
                mediaPollHandler.removeCallbacks(mediaPollRunnable)
                mediaPollHandler.post(mediaPollRunnable)
            }
        }
    }
    override fun onPause(){
        mediaPollHandler.removeCallbacks(mediaPollRunnable)
        super.onPause()
    }
    override fun onDestroy(){ mediaPollHandler.removeCallbacks(mediaPollRunnable); io.shutdown(); super.onDestroy() }
}