package com.habuilt.app.widget

import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * Mirrors resources/js/lib/habitSchedule.js so the Android home-screen widgets and
 * local reminder alarms respect archived habits, recurring weekdays, pausedUntil,
 * and skippedDates consistently with the web app.
 */
object HabitScheduleFilter {

    data class HabitSchedule(val startMins: Int, val endMins: Int, val label: String)

    data class TodaySelection(
        val hasHabits: Boolean,
        val scheduledCount: Int,
        val keptCount: Int,
        val allDone: Boolean,
        val isDueNow: Boolean,
        val targetHabitId: String,
        val targetHabitName: String,
        val targetTimeLabel: String,
        val targetPoints: Int,
        val targetInstruction: String,
        val nextTransitionMinutes: Int,
    )

    fun dateKey(cal: Calendar): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { timeZone = cal.timeZone }.format(cal.time)

    fun isIsoDate(value: String): Boolean =
        Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(value)

    fun weeklyTarget(habit: JSONObject): Int? {
        val type = habit.optString("scheduleType", habit.optString("schedule", "")).trim()
        if (type != "weekly") return null
        val target = habit.optInt("weeklyTarget", 3)
        return target.coerceIn(1, 6)
    }

    fun isActiveOnDate(habit: JSONObject, cal: Calendar): Boolean {
        if (habit.optBoolean("archived", false)) return false

        val todayKey = dateKey(cal)
        val startsOn = habit.optString("startsOn", "").trim()
        if (isIsoDate(startsOn) && todayKey < startsOn) {
            return false
        }
        val endsOn = habit.optString("endsOn", "").trim()
        if (isIsoDate(endsOn) && todayKey > endsOn) {
            return false
        }
        val pausedUntil = habit.optString("pausedUntil", "").trim()
        if (isIsoDate(pausedUntil) && todayKey < pausedUntil) {
            return false
        }

        val skipped = habit.optJSONArray("skippedDates")
        if (skipped != null) {
            for (i in 0 until skipped.length()) {
                if (skipped.optString(i, "").trim() == todayKey) {
                    return false
                }
            }
        }
        return true
    }

    fun weekStart(habit: JSONObject): String =
        if (habit.optString("weekStart", "mon").trim().lowercase(Locale.US) == "sun") "sun" else "mon"

    fun isScheduledOnDate(habit: JSONObject, cal: Calendar): Boolean {
        if (!isActiveOnDate(habit, cal)) return false

        val target = weeklyTarget(habit)
        if (target != null) {
            val startDay = weekStart(habit)
            val completedInWeek = completedDatesInWeek(habit, cal, startDay)
            val todayKey = dateKey(cal)
            if (completedInWeek.contains(todayKey)) return true
            val activeDays = activeDaysInWeek(habit, cal, startDay)
            val effectiveTarget = minOf(target, activeDays.coerceAtLeast(if (completedInWeek.isNotEmpty()) minOf(target, completedInWeek.size) else 0))
            return effectiveTarget > 0 && completedInWeek.size < effectiveTarget
        }

        val jsDow = cal.get(Calendar.DAY_OF_WEEK) - 1 // Sunday=0..Saturday=6
        return isScheduledForDow(habit, jsDow)
    }

    private fun weekCalendarDays(cal: Calendar, weekStartDay: String = "mon"): List<Calendar> {
        val base = cal.clone() as Calendar
        val dow = base.get(Calendar.DAY_OF_WEEK) // Sun=1..Sat=7
        val diffFromStart = if (weekStartDay == "sun") {
            dow - Calendar.SUNDAY
        } else {
            if (dow == Calendar.SUNDAY) 6 else dow - Calendar.MONDAY
        }
        base.add(Calendar.DAY_OF_MONTH, -diffFromStart)
        return (0 until 7).map { offset ->
            (base.clone() as Calendar).apply { add(Calendar.DAY_OF_MONTH, offset) }
        }
    }

    private fun activeDaysInWeek(habit: JSONObject, cal: Calendar, weekStartDay: String = "mon"): Int =
        weekCalendarDays(cal, weekStartDay).count { isActiveOnDate(habit, it) }

    private fun completedDatesInWeek(habit: JSONObject, cal: Calendar, weekStartDay: String = "mon"): Set<String> {
        val weekKeys = weekCalendarDays(cal, weekStartDay).map { dateKey(it) }.toSet()
        val weekArr = habit.optJSONArray("weekCompletedDates")
        val done = mutableSetOf<String>()
        if (weekArr != null) {
            for (i in 0 until weekArr.length()) {
                val key = weekArr.optString(i, "").trim()
                if (key in weekKeys) done.add(key)
            }
            return done
        }
        val monthPrefix = dateKey(cal).take(7)
        val completed = habit.optJSONArray("completed_days") ?: return done
        for (i in 0 until completed.length()) {
            val day = completed.optInt(i, -1)
            if (day in 1..31) {
                val key = String.format(Locale.US, "%s-%02d", monthPrefix, day)
                if (key in weekKeys) done.add(key)
            }
        }
        return done
    }

    fun isScheduledForDow(habit: JSONObject, dow: Int): Boolean {
        val daysOfWeek = habit.optJSONArray("daysOfWeek")
        if (daysOfWeek != null && daysOfWeek.length() > 0) {
            return listContainsDow(daysOfWeek, dow)
        }
        return when (habit.optString("scheduleType", "daily")) {
            "weekdays" -> dow in 1..5
            "weekends" -> dow == 0 || dow == 6
            "custom" -> {
                val customDays = habit.optJSONArray("customDays") ?: return true
                listContainsDow(customDays, dow)
            }
            else -> true
        }
    }

    private fun listContainsDow(values: JSONArray, dow: Int): Boolean {
        for (i in 0 until values.length()) {
            val n = values.optInt(i, -1)
            if (n == dow || (dow == 0 && n == 7)) return true
        }
        return false
    }

    fun isCompletedOnDay(habit: JSONObject, day: Int): Boolean {
        val completed = habit.optJSONArray("completed_days") ?: return false
        for (i in 0 until completed.length()) {
            if (completed.optInt(i, -1) == day) return true
        }
        return false
    }

    fun isCompletedOnDate(habit: JSONObject, cal: Calendar, snapshotDate: String): Boolean =
        snapshotDate.take(7) == dateKey(cal).take(7) && isCompletedOnDay(habit, cal.get(Calendar.DAY_OF_MONTH))

    fun hasPendingCheckIn(rows: JSONArray, owner: String, habitId: String, date: String): Boolean {
        if (owner.isBlank() || habitId.isBlank()) return false
        return (0 until rows.length()).any { index ->
            val row = rows.optJSONObject(index)
            row != null && row.optString("user_id") == owner && row.optString("habit_id").equals(habitId, ignoreCase = true)
                && row.optString("completed_on") == date
        }
    }

    fun cleanHabitName(rawName: String): String {
        val stripped = rawName.replace(Regex("^\\d{1,2}:\\d{2}\\s*"), "").trim()
        return stripped.ifBlank { rawName.trim().ifBlank { "Habit" } }
    }

    fun parseMinutes(timeStr: String?): Int? {
        if (timeStr.isNullOrBlank()) return null
        try {
            val clean = timeStr.trim()
            val parts = clean.split(":")
            if (parts.size >= 2) {
                val h = parts[0].trim().toIntOrNull() ?: return null
                val mClean = parts[1].trim().take(2).toIntOrNull() ?: return null
                val upper = clean.uppercase(Locale.US)
                val isPm = upper.contains("PM") && h < 12
                val isAm = upper.contains("AM") && h == 12
                val finalH = if (isPm) h + 12 else if (isAm) 0 else h
                if (finalH !in 0..23 || mClean !in 0..59) return null
                return finalH * 60 + mClean
            }
        } catch (_: Exception) {
            return null
        }
        return null
    }

    fun formatTimeRange(startMins: Int, endMins: Int): String =
        String.format(Locale.US, "%02d:%02d - %02d:%02d", startMins / 60, startMins % 60, endMins / 60, endMins % 60)

    fun getScheduleForHabit(habit: JSONObject, scheduleObj: JSONObject): HabitSchedule? {
        if (habit.has("isTimed") && !habit.optBoolean("isTimed", true)) return null
        val id = habit.optString("id")

        if (id.isNotEmpty() && scheduleObj.has(id)) {
            val sched = scheduleObj.optJSONObject(id)
            if (sched != null) {
                val sStr = sched.optString("start")
                val eStr = sched.optString("end")
                val sM = parseMinutes(sStr)
                val eM = parseMinutes(eStr)
                if (sM != null && eM != null) {
                    return HabitSchedule(sM, eM, "$sStr - $eStr")
                }
            }
        }

        val directStart = habit.optString("startTime", "")
        val directEnd = habit.optString("endTime", "")
        val dsM = parseMinutes(directStart)
        val deM = parseMinutes(directEnd)
        if (dsM != null) {
            val endMins = deM ?: ((dsM + 30) % 1440)
            val endLabel = if (directEnd.isNotBlank()) directEnd else String.format(Locale.US, "%02d:%02d", endMins / 60, endMins % 60)
            return HabitSchedule(dsM, endMins, "$directStart - $endLabel")
        }

        val name = habit.optString("name", "")
        val rangeMatch = Regex("(\\d{1,2}:\\d{2})\\s*(?:to|–|-)\\s*(\\d{1,2}:\\d{2})", RegexOption.IGNORE_CASE).find(name)
        if (rangeMatch != null) {
            val sStr = rangeMatch.groupValues[1]
            val eStr = rangeMatch.groupValues[2]
            val sM = parseMinutes(sStr)
            val eM = parseMinutes(eStr)
            if (sM != null && eM != null) {
                return HabitSchedule(sM, eM, "$sStr - $eStr")
            }
        }

        val timeMatch = Regex("^(\\d{1,2}:\\d{2})").find(name.trim())
        if (timeMatch != null) {
            val startStr = timeMatch.groupValues[1]
            val sM = parseMinutes(startStr)
            if (sM != null) {
                var durationMins = 30
                val minMatch = Regex("\\((\\d+)\\s*(?:min|m\\b)", RegexOption.IGNORE_CASE).find(name)
                val hrMatch = Regex("\\((\\d+(?:\\.\\d+)?)\\s*h", RegexOption.IGNORE_CASE).find(name)
                if (minMatch != null) {
                    durationMins = minMatch.groupValues[1].toIntOrNull() ?: 30
                } else if (hrMatch != null) {
                    val hours = hrMatch.groupValues[1].toDoubleOrNull() ?: 0.5
                    durationMins = (hours * 60.0).toInt()
                }
                val eM = (sM + durationMins) % 1440
                return HabitSchedule(sM, eM, formatTimeRange(sM, eM))
            }
        }

        return null
    }

    fun formatTargetSummary(habit: JSONObject): String {
        val mode = habit.optString("trackingMode", "binary").trim().lowercase(Locale.US)
        if (mode != "count" && mode != "duration") return ""
        val target = habit.optDouble("targetValue", Double.NaN)
        if (target.isNaN() || target.isInfinite() || target <= 0.0) return ""
        val unitRaw = habit.optString("unit", "").trim().take(32)
        val unit = unitRaw.ifEmpty { if (mode == "duration") "min" else "times" }
        val formatted = if (kotlin.math.abs(target - kotlin.math.round(target)) < 1e-6) {
            target.toLong().toString()
        } else {
            val rounded = kotlin.math.round(target * 100.0) / 100.0
            rounded.toString()
        }
        return "$formatted $unit"
    }

    fun selectToday(habitsArr: JSONArray, scheduleObj: JSONObject, cal: Calendar, snapshotDate: String = dateKey(cal)): TodaySelection {
        if (habitsArr.length() == 0) {
            return TodaySelection(
                hasHabits = false,
                scheduledCount = 0,
                keptCount = 0,
                allDone = false,
                isDueNow = false,
                targetHabitId = "",
                targetHabitName = "Open Habuilt to load your list",
                targetTimeLabel = "Sync on next open",
                targetPoints = 0,
                targetInstruction = "Your scheduled habits will appear here.",
                nextTransitionMinutes = 15,
            )
        }

        val currentMinutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)

        var scheduledCount = 0
        var keptCount = 0
        var foundDue: JSONObject? = null
        var foundDueSchedule: HabitSchedule? = null
        var foundUpcoming: JSONObject? = null
        var foundUpcomingSchedule: HabitSchedule? = null
        var minUpcomingDiff = Int.MAX_VALUE
        var earliestUncompleted: JSONObject? = null
        var earliestUncompletedSchedule: HabitSchedule? = null
        var minStartMins = Int.MAX_VALUE

        for (i in 0 until habitsArr.length()) {
            val h = habitsArr.optJSONObject(i) ?: continue
            if (!isScheduledOnDate(h, cal)) continue

            scheduledCount++
            if (isCompletedOnDate(h, cal, snapshotDate)) {
                keptCount++
                continue
            }

            val sched = getScheduleForHabit(h, scheduleObj)
            if (sched != null) {
                if (sched.startMins < minStartMins) {
                    minStartMins = sched.startMins
                    earliestUncompleted = h
                    earliestUncompletedSchedule = sched
                }

                val isDue = if (sched.startMins <= sched.endMins) {
                    currentMinutes in sched.startMins..sched.endMins
                } else {
                    currentMinutes >= sched.startMins || currentMinutes <= sched.endMins
                }

                if (isDue && foundDue == null) {
                    foundDue = h
                    foundDueSchedule = sched
                } else if (sched.startMins > currentMinutes) {
                    val diff = sched.startMins - currentMinutes
                    if (diff < minUpcomingDiff) {
                        minUpcomingDiff = diff
                        foundUpcoming = h
                        foundUpcomingSchedule = sched
                    }
                }
            } else if (earliestUncompleted == null) {
                earliestUncompleted = h
            }
        }

        if (scheduledCount == 0) {
            return TodaySelection(
                hasHabits = true,
                scheduledCount = 0,
                keptCount = 0,
                allDone = false,
                isDueNow = false,
                targetHabitId = "",
                targetHabitName = "Rest day",
                targetTimeLabel = "Nothing scheduled today",
                targetPoints = 0,
                targetInstruction = "Enjoy your day off or edit your schedule in Habits.",
                nextTransitionMinutes = 15,
            )
        }

        if (keptCount == scheduledCount) {
            return TodaySelection(
                hasHabits = true,
                scheduledCount = scheduledCount,
                keptCount = keptCount,
                allDone = true,
                isDueNow = false,
                targetHabitId = "",
                targetHabitName = "All kept",
                targetTimeLabel = "$keptCount of $scheduledCount kept today",
                targetPoints = 0,
                targetInstruction = "Today's scheduled list is complete.",
                nextTransitionMinutes = 15,
            )
        }

        val chosen = foundDue ?: foundUpcoming ?: earliestUncompleted
        val chosenSchedule = foundDueSchedule ?: foundUpcomingSchedule ?: earliestUncompletedSchedule
        val nextName = cleanHabitName(chosen?.optString("name", "Habit") ?: "Habit")
        val hint = chosen?.optString("hint", "").orEmpty().trim()
        val transition = when {
            foundDue != null && foundDueSchedule != null && foundDueSchedule.endMins > currentMinutes ->
                foundDueSchedule.endMins - currentMinutes
            foundUpcoming != null && foundUpcomingSchedule != null && foundUpcomingSchedule.startMins > currentMinutes ->
                foundUpcomingSchedule.startMins - currentMinutes
            else -> 15
        }

        val baseTimeLabel = chosenSchedule?.label ?: "Anytime today"
        val targetSummary = chosen?.let { formatTargetSummary(it) }.orEmpty()
        val timeLabelWithTarget = if (targetSummary.isNotEmpty()) "$baseTimeLabel · $targetSummary" else baseTimeLabel

        return TodaySelection(
            hasHabits = true,
            scheduledCount = scheduledCount,
            keptCount = keptCount,
            allDone = false,
            isDueNow = foundDue != null,
            targetHabitId = chosen?.optString("id", "").orEmpty(),
            targetHabitName = nextName,
            targetTimeLabel = timeLabelWithTarget,
            targetPoints = chosen?.optInt("points", 1) ?: 1,
            targetInstruction = hint.ifBlank { "$keptCount of $scheduledCount kept today." },
            nextTransitionMinutes = transition.coerceIn(1, 15),
        )
    }

    data class NextStart(val name: String, val time: String, val atMillis: Long, val leadMinutes: Int = 0)

    fun isMinuteInQuietHours(minuteOfDay: Int, enabled: Boolean, startClock: String?, endClock: String?): Boolean {
        if (!enabled) return false
        val startMins = parseMinutes(startClock) ?: return false
        val endMins = parseMinutes(endClock) ?: return false
        if (startMins == endMins) return false
        return if (startMins < endMins) {
            minuteOfDay in startMins until endMins
        } else {
            minuteOfDay >= startMins || minuteOfDay < endMins
        }
    }

    fun effectiveLeadMinutes(habit: JSONObject, reminderPrefs: JSONObject?): Int? {
        if (habit.optBoolean("reminderMuted", false)) return null
        if (habit.has("reminderOffsetMinutes") && !habit.isNull("reminderOffsetMinutes")) {
            val offset = habit.optInt("reminderOffsetMinutes", -1)
            if (offset in listOf(0, 5, 10, 15)) return offset
        }
        val globalLead = reminderPrefs?.optInt("leadMinutes", 0) ?: 0
        return if (globalLead in listOf(0, 5, 10, 15)) globalLead else 0
    }

    fun nextStart(
        habits: JSONArray,
        schedule: JSONObject,
        now: Calendar = Calendar.getInstance(),
        snapshotDate: String = dateKey(now),
        reminderPrefs: JSONObject? = null,
    ): NextStart? {
        val today = dateKey(now)
        val quietEnabled = reminderPrefs?.optBoolean("quietEnabled", false) == true
        val quietStart = reminderPrefs?.optString("quietStart", "22:00")
        val quietEnd = reminderPrefs?.optString("quietEnd", "06:00")
        val hideHabitNames = reminderPrefs?.optBoolean("hideHabitNames", false) == true
        var best: NextStart? = null
        for (index in 0 until habits.length()) {
            val habit = habits.optJSONObject(index) ?: continue
            if (habit.optBoolean("archived", false)) continue
            val lead = effectiveLeadMinutes(habit, reminderPrefs) ?: continue
            val window = getScheduleForHabit(habit, schedule) ?: continue
            val firstDay = now.clone() as Calendar
            val pause = habit.optString("pausedUntil", "").trim()
            if (isIsoDate(pause) && pause > today) {
                val resume = runCatching {
                    SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false; timeZone = now.timeZone }.parse(pause)
                }.getOrNull() ?: continue
                firstDay.time = resume
            }
            val skipCount = habit.optJSONArray("skippedDates")?.length() ?: 0
            for (offset in 0..(7 * (skipCount + 1))) {
                val day = (firstDay.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, offset) }
                if (!isScheduledOnDate(habit, day)) continue
                if (dateKey(day) == today && isCompletedOnDate(habit, day, snapshotDate)) continue
                val at = (day.clone() as Calendar).apply {
                    set(Calendar.HOUR_OF_DAY, window.startMins / 60)
                    set(Calendar.MINUTE, window.startMins % 60)
                    set(Calendar.SECOND, 0)
                    set(Calendar.MILLISECOND, 0)
                    add(Calendar.MINUTE, -lead)
                }
                if (at.timeInMillis <= now.timeInMillis + 15000) continue
                val fireMinute = at.get(Calendar.HOUR_OF_DAY) * 60 + at.get(Calendar.MINUTE)
                if (isMinuteInQuietHours(fireMinute, quietEnabled, quietStart, quietEnd)) continue
                if (best == null || at.timeInMillis < best.atMillis) {
                    val hour = window.startMins / 60
                    val minute = window.startMins % 60
                    val time = String.format(Locale.US, "%02d:%02d", hour, minute)
                    val name = if (hideHabitNames) "Scheduled habit" else cleanHabitName(habit.optString("name", "Habit"))
                    best = NextStart(name, time, at.timeInMillis, lead)
                }
                break
            }
        }
        return best
    }
}
