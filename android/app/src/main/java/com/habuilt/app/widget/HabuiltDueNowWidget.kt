package com.habuilt.app.widget

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import com.habuilt.app.MainActivity
import com.habuilt.app.R
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

class HabuiltDueNowWidget : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
        scheduleNextAlarm(context, 15)
    }

    override fun onReceive(context: Context, intent: Intent?) {
        super.onReceive(context, intent)
        val action = intent?.action ?: return
        when (action) {
            ACTION_SCHEDULE_TICK,
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            AppWidgetManager.ACTION_APPWIDGET_UPDATE -> {
                updateAllWidgets(context)
                HabitReminderScheduler.scheduleNext(context)
            }
        }
    }

    companion object {
        const val ACTION_MARK_DONE = "com.habuilt.app.ACTION_MARK_DONE"
        const val ACTION_SCHEDULE_TICK = "com.habuilt.app.ACTION_SCHEDULE_TICK"
        private const val TAG = "HabuiltDueNowWidget"

        fun scheduleNextAlarm(context: Context, delayMinutes: Int) {
            try {
                val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
                val intent = Intent(context, HabuiltDueNowWidget::class.java).apply {
                    action = ACTION_SCHEDULE_TICK
                }
                val pendingIntent = PendingIntent.getBroadcast(
                    context,
                    999,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )

                val clampedMins = delayMinutes.coerceIn(1, 15)
                val triggerTime = System.currentTimeMillis() + (clampedMins * 60 * 1000L)

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    if (alarmManager.canScheduleExactAlarms()) {
                        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
                    } else {
                        alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
                    }
                } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
                } else {
                    alarmManager.set(AlarmManager.RTC_WAKEUP, triggerTime, pendingIntent)
                }
            } catch (e: Exception) {
                Log.w(TAG, "scheduleNextAlarm warning: ${e.message}")
            }
        }

        fun updateAllWidgets(context: Context) {
            try {
                val appWidgetManager = AppWidgetManager.getInstance(context)
                val componentName = ComponentName(context, HabuiltDueNowWidget::class.java)
                val appWidgetIds = appWidgetManager.getAppWidgetIds(componentName)
                for (id in appWidgetIds) {
                    updateAppWidget(context, appWidgetManager, id)
                }
                HabuiltCompactWidget.updateAllWidgets(context)
            } catch (e: Exception) {
                Log.e(TAG, "Error updating all widgets: ${e.message}", e)
            }
        }

        fun updateAppWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int) {
            try {
                val views = RemoteViews(context.packageName, R.layout.widget_due_now_layout)
                val prefs = context.getSharedPreferences(LaravelCheckInClient.PREFS, Context.MODE_PRIVATE)

                val rawHabits = prefs.getString("habits_json", null)
                val rawSchedule = prefs.getString("schedule_json", null)
                val streak = prefs.getInt("streak", 0)
                val snapshotDate = prefs.getString("snapshot_date", "") ?: ""
                val todayPoints = if (snapshotDate == LaravelCheckInClient.localDate()) prefs.getInt("today_points", 0) else 0
                views.setTextViewText(R.id.tv_widget_brand, "Habuilt")
                views.setTextViewText(R.id.tv_widget_streak, "${streak}d streak")
                views.setTextViewText(R.id.tv_widget_today_pts, "$todayPoints pts")
                views.setViewVisibility(R.id.tv_widget_adherence, View.GONE)

                val habitsArr = if (!rawHabits.isNullOrEmpty()) {
                    try { JSONArray(rawHabits) } catch (_: Exception) { JSONArray() }
                } else {
                    JSONArray()
                }
                val scheduleObj = if (!rawSchedule.isNullOrEmpty()) {
                    try { JSONObject(rawSchedule) } catch (_: Exception) { JSONObject() }
                } else {
                    JSONObject()
                }

                val cal = Calendar.getInstance()
                val selection = HabitScheduleFilter.selectToday(habitsArr, scheduleObj, cal, snapshotDate)

                val statusLabel = when {
                    !selection.hasHabits -> "Sync needed"
                    selection.scheduledCount == 0 -> "Rest day"
                    selection.allDone -> "All kept"
                    selection.isDueNow -> "Due now"
                    else -> "${selection.keptCount}/${selection.scheduledCount} kept"
                }
                views.setTextViewText(R.id.tv_widget_status_pill, statusLabel)
                views.setTextViewText(R.id.tv_widget_habit_name, selection.targetHabitName)
                views.setTextViewText(R.id.tv_widget_schedule, selection.targetTimeLabel)
                views.setTextViewText(R.id.tv_widget_guidance, selection.targetInstruction)

                val owner = prefs.getString("user_id", "") ?: ""
                val waiting = LaravelCheckInClient.hasPendingCheckIn(prefs, owner, selection.targetHabitId, LaravelCheckInClient.localDate())
                val needsRefresh = snapshotDate.isBlank() || owner.isBlank() ||
                    (!LaravelCheckInClient.isRetryableAccountId(owner) && snapshotDate.take(7) != LaravelCheckInClient.localDate().take(7))
                val canComplete = !waiting && !needsRefresh && selection.hasHabits && !selection.allDone && selection.scheduledCount > 0 && selection.targetHabitId.isNotBlank()
                if (waiting) {
                    views.setTextViewText(R.id.tv_widget_status_pill, "Waiting to sync")
                    views.setTextViewText(R.id.tv_widget_guidance, "Your check-in will sync automatically.")
                }
                if (needsRefresh && selection.hasHabits) views.setTextViewText(R.id.tv_widget_guidance, "Open Habuilt to refresh your list")
                if (canComplete) {
                    views.setViewVisibility(R.id.tv_widget_points, View.VISIBLE)
                    views.setViewVisibility(R.id.btn_widget_mark_done, View.VISIBLE)
                    val ptsUnit = if (selection.targetPoints == 1) "pt" else "pts"
                    views.setTextViewText(R.id.tv_widget_points, "+${selection.targetPoints} $ptsUnit")

                    val markIntent = Intent(context, HabitActionReceiver::class.java).apply {
                        action = ACTION_MARK_DONE
                        putExtra("habit_id", selection.targetHabitId)
                        putExtra("habit_name", selection.targetHabitName)
                        putExtra("completed_on", LaravelCheckInClient.localDate(cal.time))
                        putExtra("user_id", prefs.getString("user_id", ""))
                        putExtra("points", selection.targetPoints)
                    }
                    val markPending = PendingIntent.getBroadcast(
                        context,
                        appWidgetId,
                        markIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                    views.setOnClickPendingIntent(R.id.btn_widget_mark_done, markPending)
                } else {
                    views.setViewVisibility(R.id.tv_widget_points, View.GONE)
                    views.setViewVisibility(R.id.btn_widget_mark_done, View.GONE)
                }

                val openIntent = Intent(context, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                }
                val openPending = PendingIntent.getActivity(
                    context,
                    appWidgetId + 1000,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                views.setOnClickPendingIntent(R.id.btn_widget_open_app, openPending)
                views.setOnClickPendingIntent(R.id.widget_root, openPending)

                try {
                    val deadLetters = JSONArray(prefs.getString(LaravelCheckInClient.DEAD_LETTER_KEY, "[]") ?: "[]")
                    if ((0 until deadLetters.length()).any { deadLetters.optJSONObject(it)?.optString("user_id") == owner }) {
                        views.setTextViewText(
                            R.id.tv_widget_guidance,
                            "A check-in stopped retrying. Open Habuilt to review it."
                        )
                    }
                } catch (_: Exception) {
                    // A bad local queue must not blank the widget.
                }
                if (prefs.getString(LaravelCheckInClient.SESSION_NOTICE_KEY, "") == "Open Habuilt") {
                    views.setTextViewText(R.id.tv_widget_guidance, "Open Habuilt to sign in again")
                }

                appWidgetManager.updateAppWidget(appWidgetId, views)

                scheduleNextAlarm(context, selection.nextTransitionMinutes)
                HabitReminderScheduler.scheduleNext(context)
            } catch (e: Exception) {
                Log.e(TAG, "Critical error updating widget $appWidgetId: ${e.message}", e)
            }
        }
    }
}
