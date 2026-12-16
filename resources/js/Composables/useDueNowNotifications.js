import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { Capacitor } from '@capacitor/core';
import { reminderScheduleAt } from '@/lib/followUpGates';
import { habitDueOnDate } from '@/lib/todaySummary';
import { LocalNotifications } from '@capacitor/local-notifications';

export function useDueNowNotifications({
  upNextHabitInfo,
  habits,
  currentDay,
  isCurrentMonth,
  hasCompletedDay,
  onCompleteHabit,
  habitTimeSchedule,
  adherenceRate = 0,
  streak = 0,
}) {
  const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
  const isWebSupported = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
  const isSupported = isNative || isWebSupported;

  const isStandalonePwa = typeof window !== 'undefined' && !isNative && (
    window.matchMedia?.('(display-mode: standalone)')?.matches
    || window.navigator?.standalone === true
  );
  const isIosSafariTab = typeof navigator !== 'undefined' && !isNative && !isStandalonePwa && (
    /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  );
  const deviceEnvironment = isNative ? 'android-app' : isStandalonePwa ? 'pwa' : 'browser';

  const permissionState = ref('prompt');
  const exactAlarmState = ref(isNative ? 'prompt' : 'granted');
  const notificationsEnabled = ref(
    typeof localStorage !== 'undefined'
      ? localStorage.getItem('habuilt.dueNowNotifications.enabled') !== 'false'
      : true
  );

  const activeNotifiedHabitSessionKey = ref(null);
  let channel = null;
  let heartbeatInterval = null;
  let queueDrainInterval = null;
  let handleSwMessage = null;

  // Initialize Android High-Importance Channel
  const initNotificationChannel = async () => {
    if (!isNative) return;
    try {
      await LocalNotifications.createChannel({
        id: 'habuilt_reminders',
        name: 'Habuilt Habit Reminders',
        description: 'Time-block alerts and habit action reminders',
        importance: 5, // High importance (heads-up banner, vibration, sound)
        visibility: 1, // Public on lockscreen
        vibration: true,
        sound: 'default',
      });
    } catch (e) {
      console.warn('Channel creation warning:', e);
    }
  };

  const markScheduleSaved = () => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('habuilt.schedule.saved', '1');
      }
    } catch { /* storage unavailable */ }
  };

  const canScheduleNotifications = () => (
    typeof localStorage !== 'undefined'
    && (localStorage.getItem('habuilt.schedule.saved') === '1'
      || (Array.isArray(habits?.value) && habits.value.some((habit) => Boolean(habitTimeSchedule?.[habit.id]?.start))))
  );

  const cleanHabitName = (habit) => {
    const name = String(habit?.name || 'Habit').replace(/^\d{1,2}:\d{2}\s*/, '').trim();
    return name || 'Habit';
  };

  const clockLabel = (value) => {
    const match = String(value || '').match(/(\d{1,2}:\d{2})/);
    return match ? match[1] : '';
  };

  // Title is the habit name and its start time. No clinical or household copy.
  const getNotificationCopy = (habit, sched) => {
    const name = cleanHabitName(habit);
    const time = clockLabel(sched?.start);
    return {
      title: time ? `${name} at ${time}` : name,
      body: 'Starts now.',
      time,
      actionTitle: 'Open',
    };
  };

  // Initialize Native Action Types
  const registerNativeActionTypes = async () => {
    if (!isNative) return;
    try {
      await LocalNotifications.registerActionTypes({
        types: [
          {
            id: 'HABUILT_HABIT_ACTION',
            actions: [
              {
                id: 'MARK_DONE',
                title: 'Mark done',
                foreground: false,
              },
              {
                id: 'OPEN_APP',
                title: 'Open Habuilt',
                foreground: true,
              },
            ],
          },
        ],
      });
    } catch (e) {
      console.warn('Native action registration note:', e);
    }
  };

  // Read the current permission and Android exact-alarm capability.
  const checkInitialPermission = async () => {
    if (isNative) {
      try {
        const res = await LocalNotifications.checkPermissions();
        permissionState.value = res.display;
      } catch (err) {
        console.warn('Native permission check note:', err);
      }
      try {
        if (typeof LocalNotifications.checkExactNotificationSetting === 'function') {
          const exact = await LocalNotifications.checkExactNotificationSetting();
          exactAlarmState.value = exact?.exact_alarm || 'granted';
        }
      } catch (err) {
        console.warn('Native exact alarm check note:', err);
      }
    } else if (isWebSupported) {
      permissionState.value = Notification.permission;
    }
    return { permission: permissionState.value, exactAlarm: exactAlarmState.value };
  };

  // Request Permission
  const requestPermission = async () => {
    if (!isSupported) return false;
    try {
      if (isNative) {
        const res = await LocalNotifications.requestPermissions();
        permissionState.value = res.display;
        if (res.display === 'granted') {
          notificationsEnabled.value = true;
          localStorage.setItem('habuilt.dueNowNotifications.enabled', 'true');
          markScheduleSaved();
          await initNotificationChannel();
          await registerNativeActionTypes();
          await checkInitialPermission();
          await scheduleDailyHabitAlerts(true);
          syncDueNowNotification();
          return true;
        }
      } else if (isWebSupported) {
        const perm = await Notification.requestPermission();
        permissionState.value = perm;
        if (perm === 'granted') {
          notificationsEnabled.value = true;
          localStorage.setItem('habuilt.dueNowNotifications.enabled', 'true');
          markScheduleSaved();
          await scheduleDailyHabitAlerts(true);
          syncDueNowNotification();
          return true;
        }
      }
      notificationsEnabled.value = false;
      localStorage.setItem('habuilt.dueNowNotifications.enabled', 'false');
      dismissDueNowNotification();
      return false;
    } catch (err) {
      console.warn('Notification permission error:', err);
      return false;
    }
  };

  const openExactAlarmSettings = async () => {
    if (!isNative || typeof LocalNotifications.changeExactNotificationSetting !== 'function') {
      return exactAlarmState.value;
    }
    try {
      const result = await LocalNotifications.changeExactNotificationSetting();
      exactAlarmState.value = result?.exact_alarm || exactAlarmState.value;
      if (exactAlarmState.value === 'granted' && notificationsEnabled.value && permissionState.value === 'granted') {
        await scheduleDailyHabitAlerts(true);
      }
    } catch (err) {
      console.warn('Unable to open exact alarm settings:', err);
    }
    return exactAlarmState.value;
  };

  const toggleNotifications = async () => {
    if (!isSupported) return false;
    await checkInitialPermission();
    if (permissionState.value === 'denied') return false;
    if (permissionState.value !== 'granted') return requestPermission();
    if (!notificationsEnabled.value) {
      notificationsEnabled.value = true;
      localStorage.setItem('habuilt.dueNowNotifications.enabled', 'true');
      markScheduleSaved();
      await scheduleDailyHabitAlerts(true);
      syncDueNowNotification();
      return true;
    }
    notificationsEnabled.value = false;
    localStorage.setItem('habuilt.dueNowNotifications.enabled', 'false');
    localStorage.removeItem('habuilt.last_scheduled_date');
    dismissDueNowNotification();
    pauseScheduledHabitAlerts();
    return false;
  };

  // ── Persistent Notification Registry ──
  // Guarantees that each activity notification appears AT MOST ONCE per day.
  const getTodayKey = (day) => {
    const d = day || currentDay?.value || new Date().getDate();
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  const getNotifiedRegistry = (day) => {
    if (typeof localStorage === 'undefined') return {};
    try {
      const key = `habuilt.notified_habits.${getTodayKey(day)}`;
      return JSON.parse(localStorage.getItem(key) || '{}');
    } catch {
      return {};
    }
  };

  const isHabitNotifiedToday = (habitId, day) => {
    if (!habitId) return false;
    const reg = getNotifiedRegistry(day);
    return Boolean(reg[habitId]);
  };

  const markHabitNotifiedToday = (habitId, day) => {
    if (typeof localStorage === 'undefined' || !habitId) return;
    try {
      const dateKey = getTodayKey(day);
      const storageKey = `habuilt.notified_habits.${dateKey}`;
      const reg = getNotifiedRegistry(day);
      reg[habitId] = Date.now();
      localStorage.setItem(storageKey, JSON.stringify(reg));

      // Clean up older date keys safely without index shifting
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('habuilt.notified_habits.') && k !== storageKey) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      console.warn('Error recording notification registry:', e);
    }
  };

  // Helper: hash habit ID to a stable integer for notification ID
  const hashHabitId = (str) => {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash % 900000) + 1000;
  };

  const getActiveServiceWorker = async (timeoutMs = 700) => {
    if (!isWebSupported || !navigator.serviceWorker) return null;
    if (navigator.serviceWorker.controller) {
      return { registration: null, target: navigator.serviceWorker.controller };
    }
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.active) return { registration: reg, target: reg.active };
      const ready = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve) => setTimeout(() => resolve(null), timeoutMs)),
      ]);
      if (ready) {
        return { registration: ready, target: navigator.serviceWorker.controller || ready.active };
      }
    } catch { /* SW unavailable or blocked */ }
    return null;
  };

  // Schedule upcoming habit alerts for the entire day (Runs once per day/schedule load)
  const scheduleDailyHabitAlerts = async (force = false) => {
    if (!canScheduleNotifications()) return;
    if (!notificationsEnabled.value || permissionState.value !== 'granted') return;
    if (!isCurrentMonth?.value) return;

    const day = Number(currentDay?.value || new Date().getDate());
    const dateKey = getTodayKey(day);
    const lastSchedKey = 'habuilt.last_scheduled_date';

    // If already scheduled for today and not forced, skip to avoid spamming OS alarm manager
    if (!force && typeof localStorage !== 'undefined' && localStorage.getItem(lastSchedKey) === dateKey) {
      return;
    }

    try {
      const now = new Date();
      const habitList = habits?.value || [];
      const webAlerts = [];
      const nativeAlerts = [];

      for (const dayOffset of [0, 1]) {
        const when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
        const alertDay = when.getDate();
        for (const h of habitList) {
          if (!habitDueOnDate(h, when)) continue;
          if (dayOffset === 0 && hasCompletedDay && hasCompletedDay(h, alertDay)) continue;
          if (dayOffset === 0 && isHabitNotifiedToday(h.id, alertDay)) continue;

          const sched = habitTimeSchedule?.[h.id];
          if (!sched || !sched.start) continue;

          const scheduled = reminderScheduleAt(sched.start, when);
          if (!scheduled || scheduled.triggerTimestamp <= now.getTime() + 15000) continue;
          const [eh, em] = (sched.end || '23:59').split(':').map(Number);
          const endTime = new Date(when.getFullYear(), when.getMonth(), when.getDate(), eh, em, 0);
          const copy = getNotificationCopy(h, sched);
          const alert = {
            habitId: h.id,
            habitName: cleanHabitName(h),
            title: copy.title,
            body: copy.body,
            time: copy.time,
            triggerTimestamp: scheduled.triggerTimestamp,
            expiryTimestamp: endTime.getTime(),
            day: alertDay,
            at: scheduled.at,
          };
          if (isNative) nativeAlerts.push(alert);
          else webAlerts.push(alert);
        }
      }

      if (isNative) {
        if (force) {
          try {
            const pending = await LocalNotifications.getPending();
            if (pending?.notifications?.length) {
              await LocalNotifications.cancel({
                notifications: pending.notifications.map(({ id }) => ({ id })),
              });
            }
          } catch { /* ignore stale pending cancel */ }
        }
        if (nativeAlerts.length > 0) {
          try {
            const useExact = exactAlarmState.value === 'granted';
            await LocalNotifications.schedule({
              notifications: nativeAlerts.map((alert) => ({
                id: hashHabitId(`${alert.habitId}-${alert.day}`),
                title: alert.title,
                body: alert.body,
                channelId: 'habuilt_reminders',
                actionTypeId: 'HABUILT_HABIT_ACTION',
                extra: { habitId: alert.habitId, day: alert.day },
                schedule: { at: alert.at, allowWhileIdle: true },
                foreground: true,
                isExactNotification: useExact,
                sound: 'default',
                smallIcon: 'ic_stat_habuilt',
                iconColor: '#D9F27A',
              })),
            });
          } catch (err) {
            console.warn('Native reminder schedule warning:', err);
          }
        }
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(lastSchedKey, dateKey);
        }
        return;
      }

      if (webAlerts.length > 0) {
        try {
          const sw = await getActiveServiceWorker();
          if (!notificationsEnabled.value || !sw) return;
          sw.target?.postMessage({
            type: 'SCHEDULE_HABIT_ALERTS',
            payload: webAlerts,
          });
          if (sw.registration?.periodicSync) {
            await sw.registration.periodicSync.register('habuilt-habit-reminder', { minInterval: 60 * 60 * 1000 });
          }
        } catch { /* the service worker arms whatever it already stored */ }
      }

      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(lastSchedKey, dateKey);
      }
    } catch (e) {
      console.warn('Error scheduling daily habit alerts:', e);
    }
  };

  // Sync Immediate Due Now Notification (when user has app open or task transitions to due)
  const syncDueNowNotification = async () => {
    if (!canScheduleNotifications()) return;
    if (!isSupported || !notificationsEnabled.value || permissionState.value !== 'granted') return;
    if (!isCurrentMonth?.value) {
      dismissDueNowNotification();
      return;
    }

    // Attempt daily schedule once per day
    scheduleDailyHabitAlerts();

    const info = upNextHabitInfo?.value;
    if (!info || info.status !== 'due' || !info.habit) {
      dismissDueNowNotification();
      return;
    }

    const habit = info.habit;
    const day = Number(currentDay?.value || new Date().getDate());

    // If already completed today, dismiss immediately and do not notify
    if (hasCompletedDay && hasCompletedDay(habit, day)) {
      dismissDueNowNotification(habit.id);
      return;
    }

    // STRICT CHECK: If this habit has ALREADY been notified today, DO NOT send again!
    if (isHabitNotifiedToday(habit.id, day)) {
      return;
    }

    const notifId = hashHabitId(habit.id);
    const sched = habitTimeSchedule?.[habit.id];
    const copy = getNotificationCopy(habit, sched);
    const startAt = reminderScheduleAt(sched?.start, new Date());

    // 1. Native Android Local Notification at the saved start (or immediate if already inside window).
    if (isNative && startAt) {
      try {
        const triggerAt = startAt.triggerTimestamp > Date.now() ? startAt.at : new Date(Date.now() + 300);
        await LocalNotifications.cancel({ notifications: [{ id: notifId }] });
        await LocalNotifications.schedule({
          notifications: [
            {
              id: notifId,
              title: copy.title,
              body: copy.body,
              channelId: 'habuilt_reminders',
              actionTypeId: 'HABUILT_HABIT_ACTION',
              extra: {
                habitId: habit.id,
                day: day,
              },
              schedule: { at: triggerAt, allowWhileIdle: true },
              foreground: true,
              isExactNotification: exactAlarmState.value === 'granted',
              sound: 'default',
              smallIcon: 'ic_stat_habuilt',
              iconColor: '#D9F27A',
            },
          ],
        });
        markHabitNotifiedToday(habit.id, day);
      } catch (e) {
        console.warn('Native local notification dispatch warning:', e);
      }
    }
    // 2. Web / Service Worker fallback
    else if (isWebSupported) {
      try {
        const sw = await getActiveServiceWorker();
        if (sw?.target) {
          sw.target.postMessage({
            type: 'SHOW_DUE_NOW_NOTIFICATION',
            payload: {
              habitId: habit.id,
              habitName: cleanHabitName(habit),
              title: copy.title,
              time: copy.time,
              timeLabel: copy.time,
              day: day,
              customBody: copy.body,
            },
          });
          markHabitNotifiedToday(habit.id, day);
        }
      } catch { /* SW may still be installing */ }
    }
  };

  // Dismiss Notification
  const dismissDueNowNotification = async (habitId = null) => {
    if (isNative) {
      try {
        const targetId = habitId ? hashHabitId(habitId) : null;
        if (targetId) {
          await LocalNotifications.cancel({ notifications: [{ id: targetId }] });
        }
      } catch { /* cancel fallback */ }
    }
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'DISMISS_DUE_NOW_NOTIFICATION',
        payload: { habitId },
      });
      if (habitId) {
        navigator.serviceWorker.controller.postMessage({
          type: 'CANCEL_SCHEDULED_ALERT',
          payload: { habitId },
        });
      }
    }
  };

  const pauseScheduledHabitAlerts = async () => {
    try {
      if (isNative) {
        const pending = await LocalNotifications.getPending();
        if (notificationsEnabled.value) return;
        await LocalNotifications.cancel({ notifications: pending.notifications.map(({ id }) => ({ id })) });
      } else if (isWebSupported) {
        const registration = await navigator.serviceWorker.ready;
        if (notificationsEnabled.value) return;
        const target = navigator.serviceWorker.controller || registration.active;
        target?.postMessage({ type: 'SCHEDULE_HABIT_ALERTS', payload: [] });
      }
    } catch (e) {
      console.warn('Unable to pause scheduled habit reminders:', e);
    }
  };

  // Drain queued background completions
  const drainQueuedCompletions = async () => {
    if (typeof caches === 'undefined') return;
    try {
      const cache = await caches.open('habuilt-action-queue');
      const response = await cache.match('/queued-completions');
      if (response) {
        const queue = await response.json();
        if (Array.isArray(queue) && queue.length > 0) {
          for (const item of queue) {
            if (item.habitId && item.day && onCompleteHabit) {
              onCompleteHabit(item.habitId, Number(item.day));
            }
          }
          await cache.delete('/queued-completions');
        }
      }
    } catch { /* ignore */ }
  };

  const handleVisibilityOrFocus = async () => {
    if (document.hidden) return;
    await checkInitialPermission();
    drainQueuedCompletions();
    syncDueNowNotification();
  };

  // Setup communication channels and listeners
  onMounted(async () => {
    if (typeof window === 'undefined') return;

    await initNotificationChannel();
    await checkInitialPermission();
    await registerNativeActionTypes();
    drainQueuedCompletions();

    // Native Action Listener (Android Tray [Mark Done])
    if (isNative) {
      try {
        LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
          const habitId = action.notification.extra?.habitId;
          const day = action.notification.extra?.day || new Date().getDate();
          if (action.actionId === 'MARK_DONE' && habitId && onCompleteHabit) {
            markHabitNotifiedToday(habitId, Number(day));
            onCompleteHabit(habitId, Number(day));
            dismissDueNowNotification(habitId);
          }
        });
      } catch (e) {
        console.warn('Local notification action listener error:', e);
      }
    }

    // Web BroadcastChannel & ServiceWorker message listener
    if ('BroadcastChannel' in window) {
      try {
        channel = new BroadcastChannel('habuilt-channel');
        channel.onmessage = (event) => {
          if (event.data?.type === 'HABIT_COMPLETED_VIA_NOTIFICATION') {
            const { habitId, day } = event.data;
            if (habitId && day && onCompleteHabit) {
              markHabitNotifiedToday(habitId, Number(day));
              onCompleteHabit(habitId, Number(day));
              dismissDueNowNotification(habitId);
            }
          }
        };
      } catch { /* channel fallback */ }
    }

    handleSwMessage = (event) => {
      if (event.data?.type === 'HABIT_COMPLETED_VIA_NOTIFICATION') {
        const { habitId, day } = event.data;
        if (habitId && day && onCompleteHabit) {
          markHabitNotifiedToday(habitId, Number(day));
          onCompleteHabit(habitId, Number(day));
          dismissDueNowNotification(habitId);
        }
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('online', drainQueuedCompletions);

    syncDueNowNotification();
    heartbeatInterval = setInterval(() => {
      drainQueuedCompletions();
      syncDueNowNotification();
    }, 30000);
  });

  onUnmounted(() => {
    if (channel) channel.close();
    if (heartbeatInterval) clearInterval(heartbeatInterval);
    if (queueDrainInterval) clearInterval(queueDrainInterval);
    if (typeof window !== 'undefined') {
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('online', drainQueuedCompletions);
    }
    if ('serviceWorker' in navigator && typeof handleSwMessage === 'function') {
      navigator.serviceWorker.removeEventListener('message', handleSwMessage);
    }
  });

  watch(
    () => [upNextHabitInfo?.value, habits?.value],
    () => {
      syncDueNowNotification();
    },
    { deep: true }
  );

  // Send Test Notification (Android native + Web/PWA ready)
  const sendTestNotification = async () => {
    if (!isSupported) return false;
    if (permissionState.value !== 'granted') {
      const granted = await requestPermission();
      if (!granted) return false;
    }
    const title = 'Habuilt test reminder';
    const body = 'Device alerts are working for your saved habit start times.';

    if (isNative) {
      try {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: 99999,
              title,
              body,
              channelId: 'habuilt_reminders',
              actionTypeId: 'HABUILT_HABIT_ACTION',
              extra: {
                habitId: 'test-habit',
                day: new Date().getDate(),
              },
              schedule: { at: new Date(Date.now() + 500), allowWhileIdle: true },
              foreground: true,
              isExactNotification: exactAlarmState.value === 'granted',
              sound: 'default',
              smallIcon: 'ic_stat_habuilt',
              iconColor: '#D9F27A',
            },
          ],
        });
        return true;
      } catch (e) {
        console.warn('Native test notification error:', e);
      }
    } else if (isWebSupported) {
      try {
        const sw = await getActiveServiceWorker();
        if (sw?.target) {
          sw.target.postMessage({
            type: 'SHOW_DUE_NOW_NOTIFICATION',
            payload: {
              habitId: 'test-habit',
              habitName: 'Habuilt test reminder',
              title,
              points: 2,
              timeLabel: '',
              day: new Date().getDate(),
              customBody: body,
            },
          });
          return true;
        }
        if (typeof sw?.registration?.showNotification === 'function') {
          await sw.registration.showNotification(title, {
            body,
            icon: '/icons/icon-192x192.png',
            badge: '/icons/badge-monochrome-96.png',
            tag: 'habuilt-test-reminder',
          });
          return true;
        }
      } catch (e) {
        console.warn('SW test notification fallback:', e);
      }
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, {
          body,
          icon: '/icons/icon-192x192.png',
          badge: '/icons/badge-monochrome-96.png',
        });
        return true;
      }
    }
    return false;
  };

  const armSavedSchedule = async ({ prompt = false } = {}) => {
    const habitList = habits?.value || [];
    const hasTime = habitList.some((habit) => habitTimeSchedule?.[habit.id]?.start);
    if (!hasTime) return false;
    const alreadySaved = typeof localStorage !== 'undefined' && localStorage.getItem('habuilt.schedule.saved') === '1';
    markScheduleSaved();
    if (!notificationsEnabled.value) return false;
    if (permissionState.value !== 'granted') {
      const shouldAsk = prompt || !alreadySaved;
      const alreadyAsked = localStorage.getItem('habuilt.notifications.asked') === '1';
      if (!shouldAsk || (alreadyAsked && permissionState.value === 'denied')) return false;
      try { localStorage.setItem('habuilt.notifications.asked', '1'); } catch { /* storage unavailable */ }
      const granted = await requestPermission();
      if (!granted) return false;
    }
    await scheduleDailyHabitAlerts(true);
    return true;
  };

  return {
    isSupported,
    isNative,
    isStandalonePwa,
    isIosSafariTab,
    deviceEnvironment,
    permissionState,
    exactAlarmState,
    notificationsEnabled,
    requestPermission,
    recheckPermission: checkInitialPermission,
    openExactAlarmSettings,
    armSavedSchedule,
    toggleNotifications,
    sendTestNotification,
    syncDueNowNotification,
    dismissDueNowNotification,
    drainQueuedCompletions,
  };
}
