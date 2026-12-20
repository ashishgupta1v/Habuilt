package com.habuilt.app.widget

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar

class HabitScheduleFilterTest {

    private fun cal(year: Int, monthZeroBased: Int, day: Int, hour: Int = 8, minute: Int = 0): Calendar =
        Calendar.getInstance().apply {
            set(Calendar.YEAR, year)
            set(Calendar.MONTH, monthZeroBased)
            set(Calendar.DAY_OF_MONTH, day)
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }

    @Test
    fun filtersArchivedPausedSkippedAndWeekdayRules() {
        val monday = cal(2026, Calendar.DECEMBER, 7) // 2026-12-07 Monday
        val thursday = cal(2026, Calendar.DECEMBER, 10) // 2026-12-10 Thursday
        val saturday = cal(2026, Calendar.DECEMBER, 12) // 2026-12-12 Saturday

        val archived = JSONObject().put("id", "a").put("archived", true)
        val paused = JSONObject().put("id", "p").put("pausedUntil", "2026-12-10")
        val skipped = JSONObject().put("id", "s").put("skippedDates", JSONArray().put("2026-12-07"))
        val weekdaysOnly = JSONObject()
            .put("id", "w")
            .put("scheduleType", "weekdays")
            .put("daysOfWeek", JSONArray(listOf(1, 2, 3, 4, 5)))

        assertFalse(HabitScheduleFilter.isScheduledOnDate(archived, monday))
        assertFalse(HabitScheduleFilter.isScheduledOnDate(paused, monday))
        assertTrue(HabitScheduleFilter.isScheduledOnDate(paused, thursday)) // auto-resumes on 2026-12-10
        assertFalse(HabitScheduleFilter.isScheduledOnDate(skipped, monday))
        assertTrue(HabitScheduleFilter.isScheduledOnDate(skipped, thursday))
        assertTrue(HabitScheduleFilter.isScheduledOnDate(weekdaysOnly, monday))
        assertFalse(HabitScheduleFilter.isScheduledOnDate(weekdaysOnly, saturday))
    }

    @Test
    fun selectTodayCountsOnlyScheduledHabitsAndHandlesAllKeptAndRestDay() {
        val mondayMorning = cal(2026, Calendar.DECEMBER, 7, 8, 45)
        val habits = JSONArray()
            .put(
                JSONObject()
                    .put("id", "water")
                    .put("name", "Drink water")
                    .put("startTime", "07:30")
                    .put("completed_days", JSONArray().put(7))
            )
            .put(
                JSONObject()
                    .put("id", "paused-tidy")
                    .put("name", "Clear desk")
                    .put("startTime", "08:30")
                    .put("pausedUntil", "2026-12-10")
            )
            .put(
                JSONObject()
                    .put("id", "walk")
                    .put("name", "Walk outside")
                    .put("startTime", "09:30")
                    .put("points", 2)
            )

        val selection = HabitScheduleFilter.selectToday(habits, JSONObject(), mondayMorning)
        assertTrue(selection.hasHabits)
        assertEquals(2, selection.scheduledCount)
        assertEquals(1, selection.keptCount)
        assertFalse(selection.allDone)
        assertEquals("walk", selection.targetHabitId)
        assertEquals("Walk outside", selection.targetHabitName)

        // When remaining habit is kept, selection switches cleanly to All kept
        habits.getJSONObject(2).put("completed_days", JSONArray().put(7))
        val doneSelection = HabitScheduleFilter.selectToday(habits, JSONObject(), mondayMorning)
        assertTrue(doneSelection.allDone)
        assertEquals("All kept", doneSelection.targetHabitName)
        assertEquals(2, doneSelection.keptCount)
        assertEquals(2, doneSelection.scheduledCount)

        // When all habits are paused/archived for today, selection reports Rest day
        val restDayOnly = JSONArray().put(JSONObject().put("id", "paused").put("pausedUntil", "2026-12-10"))
        val restSelection = HabitScheduleFilter.selectToday(restDayOnly, JSONObject(), mondayMorning)
        assertEquals(0, restSelection.scheduledCount)
        assertEquals("Rest day", restSelection.targetHabitName)
    }

    @Test
    fun reminderSchedulerSkipsPausedAndSkippedDatesUntilAutoResume() {
        val monday = cal(2026, Calendar.DECEMBER, 7, 7, 0)
        val habits = JSONArray()
            .put(
                JSONObject()
                    .put("id", "paused-soon")
                    .put("name", "Early stretch")
                    .put("startTime", "08:00")
                    .put("pausedUntil", "2026-12-08")
            )
            .put(
                JSONObject()
                    .put("id", "skipped-soon")
                    .put("name", "Journal")
                    .put("startTime", "08:15")
                    .put("skippedDates", JSONArray().put("2026-12-07"))
            )
            .put(
                JSONObject()
                    .put("id", "active-later")
                    .put("name", "Deep work")
                    .put("startTime", "09:00")
            )

        val next = HabitScheduleFilter.nextStart(habits, JSONObject(), monday)
        assertNotNull(next)
        assertEquals("Deep work", next?.name)
        assertEquals("09:00", next?.time)

        val empty = HabitScheduleFilter.nextStart(
            JSONArray().put(JSONObject().put("id", "arch").put("name", "Old").put("startTime", "08:00").put("archived", true)),
            JSONObject(),
            monday,
        )
        assertNull(empty)
    }

    @Test
    fun pastMonthCheckInsDoNotBecomeKeptTodayAndReminderCanResumeAfterAWeek() {
        val now = cal(2026, Calendar.DECEMBER, 7, 7)
        val habit = JSONObject().put("id", "water").put("name", "Water")
            .put("startTime", "08:00").put("completed_days", JSONArray().put(7))
        val habits = JSONArray().put(habit)
        assertEquals(0, HabitScheduleFilter.selectToday(habits, JSONObject(), now, "2026-11-07").keptCount)
        assertEquals(1, HabitScheduleFilter.selectToday(habits, JSONObject(), now, "2026-12-07").keptCount)
        habit.put("pausedUntil", "2026-12-14")
        habit.put("skippedDates", JSONArray().put("2026-12-14"))
        val next = HabitScheduleFilter.nextStart(habits, JSONObject(), now, "2026-11-07")
        assertEquals(cal(2026, Calendar.DECEMBER, 15, 8).timeInMillis, next?.atMillis)
    }

    @Test
    fun pendingCheckInStatusMatchesOnlyCurrentOwnerHabitAndDate() {
        val pending = JSONArray().put(JSONObject().put("user_id", "owner").put("habit_id", "WALK").put("completed_on", "2026-12-07"))
        assertTrue(HabitScheduleFilter.hasPendingCheckIn(pending, "owner", "walk", "2026-12-07"))
        assertFalse(HabitScheduleFilter.hasPendingCheckIn(pending, "other", "walk", "2026-12-07"))
        assertFalse(HabitScheduleFilter.hasPendingCheckIn(pending, "owner", "walk", "2026-12-08"))
    }

    @Test
    fun nextStartRespectsLeadOffsetsQuietHoursMuteAndPrivacyMasking() {
        val monday = cal(2026, Calendar.DECEMBER, 7, 5, 30)
        val habits = JSONArray()
            .put(JSONObject().put("id", "muted").put("name", "Early quiet").put("startTime", "05:45").put("reminderMuted", true))
            .put(JSONObject().put("id", "in-quiet").put("name", "Dawn journal").put("startTime", "06:00"))
            .put(JSONObject().put("id", "walk").put("name", "Walk outside").put("startTime", "07:00").put("reminderOffsetMinutes", 10))
        val prefs = JSONObject()
            .put("leadMinutes", 5)
            .put("quietEnabled", true)
            .put("quietStart", "22:00")
            .put("quietEnd", "06:00")
            .put("hideHabitNames", true)

        val next = HabitScheduleFilter.nextStart(habits, JSONObject(), monday, "2026-12-07", prefs)
        assertNotNull(next)
        assertEquals("Scheduled habit", next?.name)
        assertEquals("07:00", next?.time)
        assertEquals(10, next?.leadMinutes)
        assertEquals(cal(2026, Calendar.DECEMBER, 7, 6, 50).timeInMillis, next?.atMillis)
    }

    @Test
    fun respectsDateBoundsAndCrossMonthWeeklyQuotas() {
        val dec03Thu = cal(2026, Calendar.DECEMBER, 3) // Thu in week 2026-11-30..2026-12-06
        val dec04Fri = cal(2026, Calendar.DECEMBER, 4)
        val dec07Mon = cal(2026, Calendar.DECEMBER, 7)

        val bounded = JSONObject()
            .put("id", "sprint")
            .put("startsOn", "2026-12-04")
            .put("endsOn", "2026-12-06")
        assertFalse(HabitScheduleFilter.isScheduledOnDate(bounded, dec03Thu))
        assertTrue(HabitScheduleFilter.isScheduledOnDate(bounded, dec04Fri))
        assertFalse(HabitScheduleFilter.isScheduledOnDate(bounded, dec07Mon))

        val weekly = JSONObject()
            .put("id", "gym")
            .put("scheduleType", "weekly")
            .put("weeklyTarget", 3)
            .put(
                "weekCompletedDates",
                JSONArray().put("2026-11-30").put("2026-12-02").put("2026-12-03")
            )
        // Kept on Thursday (still true on that day), rest on Friday, resets next Monday
        assertTrue(HabitScheduleFilter.isScheduledOnDate(weekly, dec03Thu))
        assertFalse(HabitScheduleFilter.isScheduledOnDate(weekly, dec04Fri))
        assertTrue(HabitScheduleFilter.isScheduledOnDate(weekly, dec07Mon))
    }

    @Test
    fun selectTodayIncludesQuantitativeTargetSubtitle() {
        val morning = cal(2026, Calendar.DECEMBER, 7, 8, 30)
        val habits = JSONArray()
            .put(
                JSONObject()
                    .put("id", "hydrate")
                    .put("name", "Hydrate")
                    .put("startTime", "09:00")
                    .put("endTime", "09:30")
                    .put("points", 2)
                    .put("trackingMode", "count")
                    .put("targetValue", 2000)
                    .put("unit", "ml")
            )
            .put(
                JSONObject()
                    .put("id", "read")
                    .put("name", "Read")
                    .put("startTime", "10:00")
                    .put("trackingMode", "duration")
                    .put("targetValue", 20.0)
            )
        val sel = HabitScheduleFilter.selectToday(habits, JSONObject(), morning)
        assertEquals("Hydrate", sel.targetHabitName)
        assertEquals("09:00 - 09:30 · 2000 ml", sel.targetTimeLabel)
        assertEquals(2, sel.targetPoints)
        assertEquals("20 min", HabitScheduleFilter.formatTargetSummary(habits.getJSONObject(1)))
    }

    @Test
    fun weeklyQuotaRespectsMondayVsSundayWeekStartBoundary() {
        val tueDec08 = cal(2026, Calendar.DECEMBER, 8, 9, 0)
        val completed = JSONArray().put("2026-12-06").put("2026-12-07")

        val monHabit = JSONObject()
            .put("id", "gym")
            .put("scheduleType", "weekly")
            .put("weeklyTarget", 2)
            .put("weekStart", "mon")
            .put("weekCompletedDates", completed)

        val sunHabit = JSONObject()
            .put("id", "gym")
            .put("scheduleType", "weekly")
            .put("weeklyTarget", 2)
            .put("weekStart", "sun")
            .put("weekCompletedDates", completed)

        // Tue 2026-12-08: Mon-first sees only Mon (1/2 -> still scheduled); Sun-first sees Sun+Mon (2/2 -> met!)
        assertTrue(HabitScheduleFilter.isScheduledOnDate(monHabit, tueDec08))
        assertFalse(HabitScheduleFilter.isScheduledOnDate(sunHabit, tueDec08))
    }
}
