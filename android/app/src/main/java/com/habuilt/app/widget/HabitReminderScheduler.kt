package com.habuilt.app.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject

/**
 * Schedules one local notification at the next saved habit start.
 * Tapping the notification opens the app. It does not write a check-in.
 */
object HabitReminderScheduler {
    private const val TAG = "HabitReminderScheduler"
    private const val REQUEST_CODE = 88021
    const val ACTION_HABIT_REMINDER = "com.habuilt.app.ACTION_HABIT_REMINDER"

    fun scheduleNext(context: Context) {
        try {
            val prefs = context.getSharedPreferences(LaravelCheckInClient.PREFS, Context.MODE_PRIVATE)
            if (!prefs.getBoolean("reminders_enabled", true)) {
                cancel(context)
                return
            }
            val habits = JSONArray(prefs.getString("habits_json", "[]") ?: "[]")
            val schedule = JSONObject(prefs.getString("schedule_json", "{}") ?: "{}")
            val reminderPrefs = runCatching { JSONObject(prefs.getString("reminder_preferences_json", "{}") ?: "{}") }.getOrNull()
            val next = HabitScheduleFilter.nextStart(
                habits,
                schedule,
                snapshotDate = prefs.getString("snapshot_date", "") ?: "",
                reminderPrefs = reminderPrefs,
            ) ?: run {
                cancel(context)
                return
            }

            val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
            val intent = Intent(context, HabitReminderReceiver::class.java).apply {
                action = ACTION_HABIT_REMINDER
                putExtra("habit_name", next.name)
                putExtra("habit_time", next.time)
                putExtra("lead_minutes", next.leadMinutes)
            }
            val pending = PendingIntent.getBroadcast(
                context,
                REQUEST_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.atMillis, pending)
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.atMillis, pending)
            } else {
                alarmManager.set(AlarmManager.RTC_WAKEUP, next.atMillis, pending)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Could not schedule the next habit reminder")
        }
    }

    private fun cancel(context: Context) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val intent = Intent(context, HabitReminderReceiver::class.java).apply {
            action = ACTION_HABIT_REMINDER
        }
        val pending = PendingIntent.getBroadcast(
            context,
            REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        alarmManager.cancel(pending)
    }

}
