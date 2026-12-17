package com.habuilt.app.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import com.habuilt.app.MainActivity
import com.habuilt.app.R
import org.json.JSONArray
import org.json.JSONObject
import java.util.Calendar

/**
 * Compact 2x1 / 4x1 Today Progress widget displaying kept/scheduled count,
 * the next due habit, and a 1-tap Keep action.
 */
class HabuiltCompactWidget : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        for (appWidgetId in appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId)
        }
    }

    override fun onReceive(context: Context, intent: Intent?) {
        super.onReceive(context, intent)
        val action = intent?.action ?: return
        when (action) {
            HabuiltDueNowWidget.ACTION_SCHEDULE_TICK,
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_TIMEZONE_CHANGED,
            AppWidgetManager.ACTION_APPWIDGET_UPDATE -> updateAllWidgets(context)
        }
    }

    companion object {
        private const val TAG = "HabuiltCompactWidget"

        fun updateAllWidgets(context: Context) {
            try {
                val appWidgetManager = AppWidgetManager.getInstance(context)
                val componentName = ComponentName(context, HabuiltCompactWidget::class.java)
                val appWidgetIds = appWidgetManager.getAppWidgetIds(componentName)
                for (id in appWidgetIds) {
                    updateAppWidget(context, appWidgetManager, id)
                }
                if (appWidgetIds.isNotEmpty()) HabuiltDueNowWidget.scheduleNextAlarm(context, 15)
            } catch (e: Exception) {
                Log.e(TAG, "Error updating compact widgets: ${e.message}", e)
            }
        }

        fun updateAppWidget(context: Context, appWidgetManager: AppWidgetManager, appWidgetId: Int) {
            try {
                val views = RemoteViews(context.packageName, R.layout.widget_compact_layout)
                val prefs = context.getSharedPreferences(LaravelCheckInClient.PREFS, Context.MODE_PRIVATE)
                val rawHabits = prefs.getString("habits_json", null)
                val rawSchedule = prefs.getString("schedule_json", null)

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
                val snapshotDate = prefs.getString("snapshot_date", "") ?: ""
                val selection = HabitScheduleFilter.selectToday(habitsArr, scheduleObj, cal, snapshotDate)

                val progressLabel = when {
                    !selection.hasHabits -> "Sync needed"
                    selection.scheduledCount == 0 -> "Rest day"
                    else -> "${selection.keptCount}/${selection.scheduledCount} kept"
                }
                views.setTextViewText(R.id.tv_compact_progress, progressLabel)
                views.setTextViewText(R.id.tv_compact_habit_name, selection.targetHabitName)
                views.setTextViewText(R.id.tv_compact_time, selection.targetTimeLabel)

                val needsSessionNotice = prefs.getString(LaravelCheckInClient.SESSION_NOTICE_KEY, "") == "Open Habuilt"
                if (needsSessionNotice) {
                    views.setTextViewText(R.id.tv_compact_time, "Open Habuilt to refresh session")
                }

                val owner = prefs.getString("user_id", "") ?: ""
                val waiting = LaravelCheckInClient.hasPendingCheckIn(prefs, owner, selection.targetHabitId, LaravelCheckInClient.localDate())
                val needsRefresh = snapshotDate.isBlank() || owner.isBlank() ||
                    (!LaravelCheckInClient.isRetryableAccountId(owner) && snapshotDate.take(7) != LaravelCheckInClient.localDate().take(7))
                val canComplete = !waiting && !needsRefresh && selection.hasHabits && !selection.allDone && selection.scheduledCount > 0 && selection.targetHabitId.isNotBlank()
                if (waiting && !needsSessionNotice) views.setTextViewText(R.id.tv_compact_time, "Waiting to sync")
                if (needsRefresh && selection.hasHabits) views.setTextViewText(R.id.tv_compact_time, "Open Habuilt to refresh your list")
                if (canComplete) {
                    views.setViewVisibility(R.id.btn_compact_keep, View.VISIBLE)
                    val markIntent = Intent(context, HabitActionReceiver::class.java).apply {
                        action = HabuiltDueNowWidget.ACTION_MARK_DONE
                        putExtra("habit_id", selection.targetHabitId)
                        putExtra("habit_name", selection.targetHabitName)
                        putExtra("completed_on", LaravelCheckInClient.localDate(cal.time))
                        putExtra("user_id", prefs.getString("user_id", ""))
                        putExtra("points", selection.targetPoints)
                    }
                    val markPending = PendingIntent.getBroadcast(
                        context,
                        appWidgetId + 2000,
                        markIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                    views.setOnClickPendingIntent(R.id.btn_compact_keep, markPending)
                } else {
                    views.setViewVisibility(R.id.btn_compact_keep, View.GONE)
                }

                val openIntent = Intent(context, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                }
                val openPending = PendingIntent.getActivity(
                    context,
                    appWidgetId + 3000,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                views.setOnClickPendingIntent(R.id.widget_compact_root, openPending)

                appWidgetManager.updateAppWidget(appWidgetId, views)
            } catch (e: Exception) {
                Log.e(TAG, "Error rendering compact widget $appWidgetId: ${e.message}", e)
            }
        }
    }
}
