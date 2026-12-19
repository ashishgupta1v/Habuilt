package com.habuilt.app.widget

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import org.json.JSONArray
import java.util.Calendar

class HabitActionReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action == HabuiltDueNowWidget.ACTION_MARK_DONE) {
            val habitId = intent.getStringExtra("habit_id") ?: return
            val habitName = intent.getStringExtra("habit_name") ?: "Habit"
            val date = intent.getStringExtra("completed_on")
            val owner = intent.getStringExtra("user_id")

            val prefs = context.getSharedPreferences(LaravelCheckInClient.PREFS, Context.MODE_PRIVATE)
            if (owner == null || date == null || owner != prefs.getString("user_id", "") || date != LaravelCheckInClient.localDate()) {
                HabuiltDueNowWidget.updateAllWidgets(context)
                return
            }
            val snapshotDate = prefs.getString("snapshot_date", "") ?: ""
            val habits = runCatching { JSONArray(prefs.getString("habits_json", "[]") ?: "[]") }.getOrDefault(JSONArray())
            val habit = (0 until habits.length()).mapNotNull { habits.optJSONObject(it) }.find { it.optString("id") == habitId }
            if (snapshotDate.isBlank() || habit == null || !HabitScheduleFilter.isScheduledOnDate(habit, Calendar.getInstance())
                || (!LaravelCheckInClient.isRetryableAccountId(owner) && snapshotDate.take(7) != date.take(7))) {
                HabuiltDueNowWidget.updateAllWidgets(context)
                return
            }

            // 1. Subtle Haptic Feedback on widget tap
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vibratorManager = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                    vibratorManager?.defaultVibrator?.vibrate(
                        VibrationEffect.createWaveform(longArrayOf(0, 20, 50, 30), intArrayOf(0, 180, 0, 255), -1)
                    )
                } else {
                    @Suppress("DEPRECATION")
                    val vibrator = context.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        vibrator?.vibrate(VibrationEffect.createOneShot(35, VibrationEffect.DEFAULT_AMPLITUDE))
                    } else {
                        @Suppress("DEPRECATION")
                        vibrator?.vibrate(35)
                    }
                }
            } catch (e: Exception) {
                // Vibration fallback
            }

            if (!LaravelCheckInClient.isRetryableAccountId(owner)) {
                markDisplayedDay(context, owner, date, habitId, habit.optInt("points", 1))
                HabuiltDueNowWidget.updateAllWidgets(context)
                return
            }

            val pendingResult = goAsync()
            LaravelCheckInClient.syncCompletion(context, owner, habitId, habit.optString("name", habitName), date, habit.optInt("points", 1)) {
                try {
                    pendingResult.finish()
                } catch (e: Exception) {
                    Log.e("HabuiltWidget", "Error finishing pendingResult: ${e.message}")
                }
            }
        }
    }
    companion object {
        fun markDisplayedDay(context: Context, owner: String, date: String, habitId: String, points: Int) {
            val prefs = context.getSharedPreferences(LaravelCheckInClient.PREFS, Context.MODE_PRIVATE)
            synchronized(prefs) {
                if (owner != prefs.getString("user_id", "") || date != LaravelCheckInClient.localDate()) return
                val day = date.takeLast(2).toInt()
                val rawHabits = prefs.getString("habits_json", null)
                val snapshotDate = prefs.getString("snapshot_date", "") ?: ""
                var currentPoints = if (snapshotDate == date) prefs.getInt("today_points", 0) else 0

                if (!rawHabits.isNullOrEmpty()) {
                    try {
                        val habitsArr = JSONArray(rawHabits)
                        var habitUpdated = false
                        var pointsAdded = false

                        for (i in 0 until habitsArr.length()) {
                            val h = habitsArr.getJSONObject(i)
                            if (snapshotDate.take(7) != date.take(7)) h.put("completed_days", JSONArray())
                            if (h.optString("id") == habitId) {
                                val cd = h.optJSONArray("completed_days") ?: JSONArray()
                                var alreadyDone = false
                                for (j in 0 until cd.length()) {
                                    if (cd.getInt(j) == day) {
                                        alreadyDone = true
                                        break
                                    }
                                }
                                if (!alreadyDone) {
                                    cd.put(day)
                                    h.put("completed_days", cd)
                                    habitUpdated = true
                                    pointsAdded = true
                                }
                                val weekDates = h.optJSONArray("weekCompletedDates") ?: JSONArray()
                                var weekHasDate = false
                                for (j in 0 until weekDates.length()) {
                                    if (weekDates.optString(j) == date) {
                                        weekHasDate = true
                                        break
                                    }
                                }
                                if (!weekHasDate) {
                                    weekDates.put(date)
                                    h.put("weekCompletedDates", weekDates)
                                    habitUpdated = true
                                }
                            }
                        }

                        if (habitUpdated) {
                            if (pointsAdded) currentPoints += points
                            prefs.edit()
                                .putString("habits_json", habitsArr.toString())
                                .putInt("today_points", currentPoints)
                                .putString("snapshot_date", date)
                                .apply()
                        }
                    } catch (e: Exception) {
                        Log.e("HabuiltWidget", "Failed to update local widget prefs: ${e.message}")
                    }
                }
            }
        }
    }
}
