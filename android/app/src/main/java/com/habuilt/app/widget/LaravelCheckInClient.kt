package com.habuilt.app.widget

import android.content.Context
import android.content.SharedPreferences
import android.net.Network
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Widget completions use the same Laravel check-in route as the website.
 * The signed-in user's id comes from the Bearer token on the server.
 * A failed request stays in a local queue and is sent to Laravel later.
 */
object LaravelCheckInClient {
    private const val TAG = "HabuiltLaravelCheckIn"
    const val APP_ORIGIN = "https://habuilt.com"
    const val PREFS = "habuilt_widget_prefs"
    const val TOKEN_KEY = "session_access_token"
    const val SESSION_NOTICE_KEY = "widget_session_notice"
    const val QUEUE_KEY = "pending_laravel_check_ins"
    const val DEAD_LETTER_KEY = "laravel_check_in_dead_letters"
    const val LAST_SUCCESS_KEY = "laravel_check_in_last_success"
    const val MAX_ATTEMPTS = 5

    fun localDate(date: Date = Date()): String = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(date)

    fun syncCompletion(
        context: Context,
        owner: String,
        habitId: String,
        habitName: String,
        date: String,
        points: Int,
        onComplete: (() -> Unit)? = null,
    ) {
        Thread {
            try {
                val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                val item = JSONObject().apply {
                    put("user_id", owner)
                    put("habit_id", habitId)
                    put("habit_name", habitName)
                    put("month_key", date.take(7))
                    put("day", date.takeLast(2).toInt())
                    put("completed_on", date)
                    put("points", points)
                    put("source", "android_widget")
                }
                enqueue(prefs, item)
                refreshWidgets(context)
                flushAfterWidgetUpdate(context)
            } catch (e: Exception) {
                Log.w(TAG, "Widget completion stayed on device: ${e.message}")
            } finally {
                onComplete?.invoke()
            }
        }.start()
    }

    fun flushAfterWidgetUpdate(context: Context) {
        if (flush(context)) WidgetCheckInJob.schedule(context)
    }

    @Synchronized
    fun flush(context: Context, network: Network? = null): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val userId = prefs.getString("user_id", "") ?: ""
        if (!isRetryableAccountId(userId)) {
            refreshWidgets(context)
            return false
        }

        val token = WidgetSessionStore.readToken(context)
        val originalQueue = prefs.getString(QUEUE_KEY, "[]")
        val queue = readQueue(prefs)
        if (token.isBlank() || queue.length() == 0) {
            return false
        }

        val remaining = JSONArray()
        val deadLetters = readArray(prefs, DEAD_LETTER_KEY)
        var succeeded = false
        var retry = false
        for (index in 0 until queue.length()) {
            val row = queue.optJSONObject(index) ?: continue
            val owner = row.optString("user_id")
            if (owner.isBlank()) {
                deadLetters.put(row)
                continue
            }
            if (owner != userId || Thread.currentThread().isInterrupted
                || WidgetSessionStore.readToken(context) != token
            ) {
                remaining.put(row)
                continue
            }
            val status = postCheckIn(context, token, row, network)
            if (status in 200..299) {
                android.os.Handler(android.os.Looper.getMainLooper()).post {
                    HabitActionReceiver.markDisplayedDay(context, owner, row.optString("completed_on"), row.optString("habit_id"), row.optInt("points", 1))
                }
                succeeded = true
                continue
            }
            if (status == 400 || status == 422) {
                deadLetters.put(row)
                continue
            }
            if (status == 401 || status == 403) {
                remaining.put(row)
                continue
            }
            val attempts = row.optInt("attempts", 0) + 1
            row.put("attempts", attempts)
            if (attempts >= MAX_ATTEMPTS) {
                row.put("dead_at", SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).format(Date()))
                deadLetters.put(row)
            } else {
                remaining.put(row)
                retry = true
            }
        }
        val editor = prefs.edit()
            .putString(QUEUE_KEY, remaining.toString())
            .putString(DEAD_LETTER_KEY, deadLetters.toString())
        if (succeeded) {
            editor.putString(LAST_SUCCESS_KEY, SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssXXX", Locale.US).format(Date()))
        }
        synchronized(prefs) {
            if (prefs.getString(QUEUE_KEY, "[]") != originalQueue) return false
            editor.apply()
        }
        refreshWidgets(context)
        return retry
    }

    private fun refreshWidgets(context: Context) {
        android.os.Handler(android.os.Looper.getMainLooper()).post {
            HabuiltDueNowWidget.updateAllWidgets(context)
        }
    }

    fun isRetryableAccountId(userId: String): Boolean {
        val value = userId.trim().lowercase(Locale.US)
        if (value.isEmpty() || value == "guest" || value.startsWith("guest")) return false
        if (value == "anonymous" || value == "null" || value == "undefined") return false
        return true
    }

    fun clearSession(context: Context, wipeDisplay: Boolean) {
        WidgetSessionStore.clearToken(context)
        WidgetCheckInJob.cancel(context)
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val editor = prefs.edit()
            .remove(TOKEN_KEY)
            .remove(SESSION_NOTICE_KEY)
            .remove("supabase_access_token")
            .remove("user_id")
            .remove("habits_json")
            .remove("schedule_json")
            .remove("snapshot_date")
            .putInt("today_points", 0)
            .putInt("streak", 0)
            .putBoolean("reminders_enabled", false)
        if (wipeDisplay) {
            editor
                .remove(QUEUE_KEY)
                .remove(DEAD_LETTER_KEY)
                .remove(LAST_SUCCESS_KEY)
        }
        synchronized(prefs) { editor.apply() }
        HabuiltDueNowWidget.updateAllWidgets(context)
        HabitReminderScheduler.scheduleNext(context)
    }

    @Synchronized
    private fun enqueue(prefs: SharedPreferences, item: JSONObject) {
        val owner = item.optString("user_id")
        val queue = readQueue(prefs)
        val habitId = item.optString("habit_id")
        val day = item.optInt("day")
        val monthKey = item.optString("month_key")
        for (index in 0 until queue.length()) {
            val existing = queue.optJSONObject(index) ?: continue
            if (existing.optString("user_id") == owner && existing.optString("habit_id") == habitId
                && existing.optInt("day") == day
                && existing.optString("month_key") == monthKey
            ) {
                return
            }
        }
        if (!item.has("attempts")) item.put("attempts", 0)
        queue.put(item)
        synchronized(prefs) {
            if (prefs.getString("user_id", "") == owner) {
                prefs.edit().putString(QUEUE_KEY, queue.toString()).apply()
            }
        }
    }

    private fun readQueue(prefs: SharedPreferences): JSONArray = readArray(prefs, QUEUE_KEY)

    fun hasPendingCheckIn(prefs: SharedPreferences, owner: String, habitId: String, date: String): Boolean =
        HabitScheduleFilter.hasPendingCheckIn(readQueue(prefs), owner, habitId, date)

    private fun readArray(prefs: SharedPreferences, key: String): JSONArray {
        val raw = prefs.getString(key, "[]") ?: "[]"
        return try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
    }

    private fun postCheckIn(context: Context, token: String, item: JSONObject, network: Network?): Int {
        var connection: HttpURLConnection? = null
        return try {
            val url = URL("$APP_ORIGIN/api/habits/check-ins")
            connection = ((network?.openConnection(url) ?: url.openConnection()) as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10000
                readTimeout = 10000
                doOutput = true
                setRequestProperty("Accept", "application/json")
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Authorization", "Bearer $token")
            }
            val payload = JSONObject().apply {
                put("user_id", item.getString("user_id"))
                put("habit_id", item.optString("habit_id"))
                put("habit_name", item.optString("habit_name"))
                put("month_key", item.optString("month_key"))
                put("day", item.optInt("day"))
                put("completed_on", item.optString("completed_on"))
                put("points", item.optInt("points", 1))
                put("source", "android_widget")
            }
            OutputStreamWriter(connection.outputStream).use { writer ->
                writer.write(payload.toString())
            }
            val code = connection.responseCode
            if (code == 401) {
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .putString(SESSION_NOTICE_KEY, "Open Habuilt")
                    .apply()
            }
            if (code in 200..299) {
                val body = connection.inputStream.bufferedReader().use { it.readText() }
                val receipt = JSONObject(body)
                if (receipt.has("points")) item.put("points", receipt.getInt("points"))
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit()
                    .remove(SESSION_NOTICE_KEY)
                    .apply()
            }
            code
        } catch (e: Exception) {
            Log.w(TAG, "Laravel check-in was not reachable")
            0
        } finally {
            connection?.disconnect()
        }
    }
}
