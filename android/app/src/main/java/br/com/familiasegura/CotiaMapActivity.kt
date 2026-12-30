package br.com.familiasegura

import android.app.Activity
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.os.Bundle
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import kotlin.math.max
import kotlin.math.min

class CotiaMapActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(245, 247, 249))
        }
        val header = TextView(this).apply {
            text = "Mapa offline • Cotia e região"
            textSize = 19f
            setTextColor(Color.rgb(22, 82, 60))
            setPadding(18, 16, 18, 12)
        }
        root.addView(header)
        root.addView(CotiaRoadMapView(this), LinearLayout.LayoutParams(-1, 0, 1f))
        val footer = TextView(this).apply {
            text = "Mapa armazenado no APK • © OpenStreetMap contributors (ODbL)\nTrajeto GPS aparece quando houver registros salvos neste aparelho."
            textSize = 11f
            setTextColor(Color.DKGRAY)
            setPadding(14, 10, 14, 12)
        }
        root.addView(footer)
        setContentView(root)
    }
}

private class CotiaRoadMapView(context: android.content.Context) : View(context) {
    private data class Road(val type: String, val name: String, val points: List<Pair<Double, Double>>)
    private val roads = mutableListOf<Road>()
    private val history = mutableListOf<Pair<Double, Double>>()
    private val basePaint = Paint(Paint.ANTI_ALIAS_FLAG)
    private val roadPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private val routePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(25, 112, 220); style = Paint.Style.STROKE; strokeWidth = 7f; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    private val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(211, 55, 55); style = Paint.Style.FILL }
    private val labelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.rgb(66, 76, 85); textSize = 22f }
    private var scale = 1f
    private var offsetX = 0f
    private var offsetY = 0f
    private var lastX = 0f
    private var lastY = 0f
    private var dragging = false
    private val minLat = -23.70
    private val maxLat = -23.56
    private val minLon = -46.98
    private val maxLon = -46.86
    private val cosLat = kotlin.math.cos(Math.toRadians(-23.63))

    private val scaleDetector = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
        override fun onScale(detector: ScaleGestureDetector): Boolean {
            scale = (scale * detector.scaleFactor).coerceIn(1f, 8f)
            invalidate()
            return true
        }
    })

    init {
        loadRoads()
        loadHistory()
        isClickable = true
    }

    private fun loadRoads() {
        try {
            val json = context.assets.open("cotia_roads.json").bufferedReader().use { it.readText() }
            val root = org.json.JSONObject(json)
            val rows = root.getJSONArray("roads")
            for (i in 0 until rows.length()) {
                val row = rows.getJSONArray(i)
                val coords = row.getJSONArray(2)
                val pts = ArrayList<Pair<Double, Double>>(coords.length())
                for (j in 0 until coords.length()) {
                    val p = coords.getJSONArray(j)
                    pts.add(Pair(p.getDouble(0) / 100000.0, p.getDouble(1) / 100000.0))
                }
                if (pts.size >= 2) roads.add(Road(row.optString(0), row.optString(1), pts))
            }
        } catch (_: Exception) { }
    }

    private fun loadHistory() {
        try {
            val prefs = context.getSharedPreferences("location_history", Activity.MODE_PRIVATE)
            val rows = JSONArray(prefs.getString("points", "[]"))
            for (i in 0 until rows.length()) {
                val p = rows.optJSONObject(i) ?: continue
                val lat = p.optDouble("latitude", Double.NaN)
                val lon = p.optDouble("longitude", Double.NaN)
                if (lat.isFinite() && lon.isFinite() && lat in minLat..maxLat && lon in minLon..maxLon) history.add(Pair(lat, lon))
            }
        } catch (_: Exception) { }
    }

    private fun project(lat: Double, lon: Double, w: Float, h: Float): Pair<Float, Float> {
        val mapW = (maxLon - minLon) * cosLat
        val mapH = maxLat - minLat
        val fit = min(w / mapW.toFloat(), h / mapH.toFloat()) * 0.94f
        val x = ((lon - minLon) * cosLat).toFloat() * fit
        val y = ((maxLat - lat).toFloat()) * fit
        val fullW = mapW.toFloat() * fit
        val fullH = mapH.toFloat() * fit
        val left = (w - fullW) / 2f
        val top = (h - fullH) / 2f
        return Pair((left + x) * scale + offsetX, (top + y) * scale + offsetY)
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        canvas.drawColor(Color.rgb(239, 242, 238))
        val save = canvas.save()
        val major = setOf("motorway", "trunk", "primary", "secondary")
        for (road in roads) {
            roadPaint.color = when (road.type) {
                "motorway" -> Color.rgb(230, 157, 111)
                "trunk", "primary" -> Color.rgb(239, 190, 125)
                "secondary" -> Color.rgb(248, 218, 159)
                "tertiary", "unclassified" -> Color.rgb(255, 255, 255)
                else -> Color.rgb(255, 255, 255)
            }
            roadPaint.strokeWidth = when (road.type) {
                "motorway" -> 5.5f
                "trunk", "primary" -> 4.5f
                "secondary" -> 3.3f
                "tertiary" -> 2.2f
                else -> 1.35f
            }
            val path = Path()
            road.points.forEachIndexed { index, p ->
                val xy = project(p.first, p.second, width.toFloat(), height.toFloat())
                if (index == 0) path.moveTo(xy.first, xy.second) else path.lineTo(xy.first, xy.second)
            }
            canvas.drawPath(path, roadPaint)
            if (road.name.isNotBlank() && road.type in major && road.points.size > 5 && scale < 2.2f) {
                val mid = road.points[road.points.size / 2]
                val xy = project(mid.first, mid.second, width.toFloat(), height.toFloat())
                labelPaint.textSize = 17f
                canvas.drawText(road.name, xy.first + 3f, xy.second - 3f, labelPaint)
            }
        }
        if (history.size > 1) {
            val path = Path()
            history.forEachIndexed { i, p ->
                val xy = project(p.first, p.second, width.toFloat(), height.toFloat())
                if (i == 0) path.moveTo(xy.first, xy.second) else path.lineTo(xy.first, xy.second)
            }
            canvas.drawPath(path, routePaint)
            val last = project(history.last().first, history.last().second, width.toFloat(), height.toFloat())
            canvas.drawCircle(last.first, last.second, 9f, dotPaint)
        } else if (history.size == 1) {
            val xy = project(history[0].first, history[0].second, width.toFloat(), height.toFloat())
            canvas.drawCircle(xy.first, xy.second, 9f, dotPaint)
        }
        canvas.restoreToCount(save)
        basePaint.color = Color.rgb(40, 55, 65)
        basePaint.textSize = 25f
        canvas.drawText("Cotia • ${roads.size} trechos de vias", 18f, height - 24f, basePaint)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        scaleDetector.onTouchEvent(event)
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN -> { lastX = event.x; lastY = event.y; dragging = true; return true }
            MotionEvent.ACTION_MOVE -> if (dragging && !scaleDetector.isInProgress) {
                offsetX += event.x - lastX
                offsetY += event.y - lastY
                lastX = event.x; lastY = event.y
                invalidate()
                return true
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> { dragging = false; performClick(); return true }
        }
        return true
    }

    override fun performClick(): Boolean { super.performClick(); return true }
}
