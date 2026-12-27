import { ref, reactive, watch, onMounted, onUnmounted } from 'vue';
import { Capacitor } from '@capacitor/core';
import { habitDueOnDate } from '@/lib/todaySummary';
import { callLocalApi } from '@/lib/apiClient';
import { isRetryableAccountId } from '@/lib/syncQueuePolicy';
import { scheduleDateKey } from '@/lib/habitSchedule';
import {
  normalizeReminderPreferences,
  effectiveHabitOffsetMinutes,
  isTimestampInQuietHours,
  scheduleAlertWithOffset,
  formatReminderCopy,
  urlBase64ToUint8Array,
  detectBrowserDeviceLabel,
} from '@/lib/reminderPreferences';
import { LocalNotifications } from '@capacitor/local-notifications';

export async function clearReminderSession(ownerId, removeServer = true) {
  if (!ownerId || typeof navigator === 'undefined') return;
  try {
    if (Capacitor.isNativePlatform()) {
      const pending = await LocalNotifications.getPending();
      await LocalNotifications.cancel({ notifications: pending.notifications.map(({ id }) => ({ id })) });
      await LocalNotifications.removeAllDeliveredNotifications();
      return;
    }
    const registration = await navigator.serviceWorker?.getRegistration();
    if (!registration) return;
    registration.active?.postMessage({ type: 'CLEAR_REMINDER_OWNER', ownerId });
    const subscription = await registration.pushManager?.getSubscription();
    if (subscription) {
      const requests = [subscription.unsubscribe()];
      if (removeServer && isRetryableAccountId(ownerId)) {
        const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(2000) : undefined;
        requests.push(callLocalApi('/api/push/subscriptions', 'DELETE', { endpoint: subscription.endpoint }, { returnError: true, expectedUserId: ownerId, signal }));
      }
      await Promise.allSettled(requests);
    }
    for (const notification of await registration.getNotifications()) notification.close();
  } catch { /* Account sign-out still clears the session if notifications are unavailable. */ }
}

export function useDueNowNotifications({
  upNextHabitInfo,
  habits,
  currentDay,
  isCurrentMonth,
  hasCompletedDay,
  onCompleteHabit,
  onRemoteCompletion,
  habitTimeSchedule,
  reminderPreferences,
  userId,
  onPreferencesLoaded,
}) {
  const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
  const isWebSupported = typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
  const isWebPushSupported = typeof window !== 'undefined'
    && !isNative
    && isWebSupported
    && 'PushManager' in window;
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
  const webPushState = reactive({
    serverConfigured: false,
    supported: isWebPushSupported,
    subscribed: false,
    subscriptionCount: 0,
    busy: false,
    error: '',
  });
  let cachedVapidPublicKey = '';
  let nativeActionListener = null;

  const activeNotifiedHabitSessionKey = ref(null);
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

  const currentReminderPrefs = () => normalizeReminderPreferences(reminderPreferences?.value);
  const currentAccountId = () => (userId && 'value' in userId ? String(userId.value || '') : String(userId || ''));
  const isSignedInAccount = () => isRetryableAccountId(currentAccountId());

  const getNotificationCopy = (habit, sched, { leadMinutes = 0, snoozed = false } = {}) => {
    const name = cleanHabitName(habit);
    const time = clockLabel(sched?.start);
    const prefs = currentReminderPrefs();
    const formatted = formatReminderCopy({
      habitName: name,
      startTime: time,
      leadMinutes,
      snoozed,
      hideHabitNames: prefs.hideHabitNames,
    });
    return {
      title: formatted.title,
      body: formatted.body,
      visibleName: formatted.visibleName,
      time,
      actionTitle: 'Open',
    };
  };

  const getActiveWebPushSubscription = async () => {
    if (!isWebPushSupported) return null;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration?.pushManager) return null;
      return await registration.pushManager.getSubscription();
    } catch {
      return null;
    }
  };

  const postPushSubscription = async (subJson) => {
    if (!subJson?.endpoint || !isSignedInAccount()) return null;
    const owner = currentAccountId();
    return await callLocalApi('/api/push/subscriptions', 'POST', {
      endpoint: subJson.endpoint,
      keys: subJson.keys || {},
      contentEncoding: 'aes128gcm',
      device_label: detectBrowserDeviceLabel(),
    }, { returnError: true, expectedUserId: owner });
  };

  const syncWebPushConfig = async () => {
    if (isNative || !isSignedInAccount()) {
      webPushState.serverConfigured = false;
      webPushState.subscribed = false;
      webPushState.subscriptionCount = 0;
      return null;
    }
    try {
      const sub = await getActiveWebPushSubscription();
      const endpointQuery = sub?.endpoint ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : '';
      const owner = currentAccountId();
      const cfg = await callLocalApi(`/api/push/config${endpointQuery}`, 'GET', null, { returnError: true, expectedUserId: owner });
      if (owner !== currentAccountId()) return null;
      if (!cfg || cfg.error || cfg.offline || cfg.status >= 400) return null;
      webPushState.serverConfigured = Boolean(cfg.enabled);
      cachedVapidPublicKey = String(cfg.vapidPublicKey || '');
      webPushState.subscriptionCount = Number(cfg.subscriptionCount || 0);
      let subscribed = Boolean(sub && cfg.currentEndpointRegistered);
      if (sub && cfg.currentEndpointNeedsBinding && cfg.enabled) {
        const result = await postPushSubscription(sub.toJSON());
        if (owner !== currentAccountId()) return null;
        subscribed = result?.success === true;
        if (subscribed) webPushState.subscriptionCount = Number(result.subscriptionCount || 1);
      }
      const changed = webPushState.subscribed !== subscribed;
      webPushState.subscribed = subscribed;
      if (cfg.preferences && typeof onPreferencesLoaded === 'function') {
        onPreferencesLoaded(cfg.preferences);
      }
      if (changed) await scheduleDailyHabitAlerts(true);
      return cfg;
    } catch {
      return null;
    }
  };

  const subscribeWebPush = async () => {
    if (isNative || !isWebPushSupported || !isSignedInAccount()) return false;
    if (permissionState.value !== 'granted') return false;
    webPushState.busy = true;
    webPushState.error = '';
    try {
      if (!cachedVapidPublicKey) {
        await syncWebPushConfig();
      }
      if (!cachedVapidPublicKey) {
        webPushState.error = 'Web Push keys are not configured on the server.';
        return false;
      }
      const registration = await navigator.serviceWorker.ready;
      if (!registration?.pushManager) return false;
      if (!(await setWorkerOwner(registration.active))) return false;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(cachedVapidPublicKey),
        });
      }
      const res = await postPushSubscription(subscription.toJSON());
      if (res?.success) {
        webPushState.subscribed = true;
        webPushState.subscriptionCount = Number(res.subscriptionCount || 1);
        await scheduleDailyHabitAlerts(true);
        return true;
      }
      webPushState.error = res?.error || 'Could not register Web Push subscription.';
      return false;
    } catch {
      webPushState.error = 'Browser blocked or cancelled push registration.';
      return false;
    } finally {
      webPushState.busy = false;
    }
  };

  const unsubscribeWebPush = async () => {
    if (isNative || !isWebPushSupported) {
      webPushState.subscribed = false;
      return true;
    }
    webPushState.busy = true;
    webPushState.error = '';
    try {
      const subscription = await getActiveWebPushSubscription();
      const endpoint = subscription?.endpoint || '';
      if (isSignedInAccount() && endpoint) {
        const res = await callLocalApi('/api/push/subscriptions', 'DELETE', { endpoint }, { returnError: true, expectedUserId: currentAccountId() });
        if (res?.success) {
          webPushState.subscriptionCount = Number(res.subscriptionCount || 0);
          webPushState.subscribed = false;
        }
      }
      if (subscription) {
        const removed = await subscription.unsubscribe().catch(() => false);
        if (!removed && webPushState.subscribed) {
          webPushState.error = 'Could not pause background reminders. Try again.';
          return false;
        }
      }
      webPushState.subscribed = false;
      await scheduleDailyHabitAlerts(true);
      return true;
    } finally {
      webPushState.busy = false;
    }
  };

  const toggleWebPush = async () => {
    if (webPushState.subscribed) {
      return !(await unsubscribeWebPush());
    }
    if (permissionState.value !== 'granted') {
      const granted = await requestPermission();
      if (!granted) return false;
    }
    return await subscribeWebPush();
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
    if (!isNative && webPushState.subscribed) {
      await unsubscribeWebPush();
    }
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
      const key = `habuilt.notified_habits.${currentAccountId()}.${getTodayKey(day)}`;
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
      const storageKey = `habuilt.notified_habits.${currentAccountId()}.${dateKey}`;
      const reg = getNotifiedRegistry(day);
      reg[habitId] = Date.now();
      localStorage.setItem(storageKey, JSON.stringify(reg));

      // Clean up older date keys safely without index shifting
      const keysToRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(`habuilt.notified_habits.${currentAccountId()}.`) && k !== storageKey) {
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

  const setWorkerOwner = async (target, ownerId = currentAccountId()) => {
    if (!target || !ownerId || document.hidden) return false;
    return await new Promise(resolve => {
      const channel = new MessageChannel();
      const timer = setTimeout(() => { channel.port1.close(); resolve(false); }, 700);
      channel.port1.onmessage = event => {
        clearTimeout(timer);
        channel.port1.close();
        resolve(event.data?.success === true);
      };
      target.postMessage({ type: 'SET_REMINDER_OWNER', ownerId }, [channel.port2]);
    });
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

      const prefs = currentReminderPrefs();
      for (const dayOffset of [0, 1]) {
        const when = new Date(now.getFullYear(), now.getMonth(), now.getDate() + dayOffset);
        const alertDay = when.getDate();
        for (const h of habitList) {
          if (!habitDueOnDate(h, when)) continue;
          if (dayOffset === 0 && hasCompletedDay && hasCompletedDay(h, alertDay)) continue;
          if (dayOffset === 0 && isHabitNotifiedToday(h.id, alertDay)) continue;

          const offsetMins = effectiveHabitOffsetMinutes(h, prefs);
          if (offsetMins === null) continue;

          const sched = habitTimeSchedule?.[h.id];
          if (!sched || !sched.start) continue;

          const scheduled = scheduleAlertWithOffset(sched.start, when, offsetMins);
          if (!scheduled || scheduled.triggerTimestamp <= now.getTime() + 15000) continue;
          if (isTimestampInQuietHours(scheduled.triggerTimestamp, prefs)) continue;

          const [eh, em] = (sched.end || '23:59').split(':').map(Number);
          const endTime = new Date(when.getFullYear(), when.getMonth(), when.getDate(), eh, em, 0);
          const copy = getNotificationCopy(h, sched, { leadMinutes: scheduled.leadMinutes });
          const alert = {
            habitId: h.id,
            ownerId: currentAccountId(),
            completedOn: scheduleDateKey(when),
            habitName: copy.visibleName,
            title: copy.title,
            body: copy.body,
            time: copy.time,
            triggerTimestamp: scheduled.triggerTimestamp,
            expiryTimestamp: endTime.getTime(),
            day: alertDay,
            at: scheduled.at,
          };
          if (isNative) nativeAlerts.push(alert);
          else if (!webPushState.subscribed) webAlerts.push(alert);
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
                extra: { habitId: alert.habitId, day: alert.day, ownerId: alert.ownerId, completedOn: alert.completedOn },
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

      if (isWebSupported) {
        try {
          const sw = await getActiveServiceWorker();
          if (!notificationsEnabled.value || !sw || !(await setWorkerOwner(sw.target))) return;
          sw.target?.postMessage({
            type: 'SCHEDULE_HABIT_ALERTS',
            ownerId: currentAccountId(),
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

    const prefs = currentReminderPrefs();
    const offsetMins = effectiveHabitOffsetMinutes(habit, prefs);
    if (offsetMins === null || isTimestampInQuietHours(Date.now(), prefs)) {
      return;
    }

    const notifId = hashHabitId(habit.id);
    const sched = habitTimeSchedule?.[habit.id];
    const startAt = scheduleAlertWithOffset(sched?.start, new Date(), offsetMins);
    if (startAt && isTimestampInQuietHours(startAt.triggerTimestamp, prefs)) {
      return;
    }
    const copy = getNotificationCopy(habit, sched, { leadMinutes: 0 });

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
                ownerId: currentAccountId(),
                completedOn: scheduleDateKey(new Date()),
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
    // 2. Web / Service Worker fallback (when background Web Push isn't handling this browser)
    else if (isWebSupported && !webPushState.subscribed) {
      try {
        const sw = await getActiveServiceWorker();
        if (sw?.target && await setWorkerOwner(sw.target)) {
          sw.target.postMessage({
            type: 'SHOW_DUE_NOW_NOTIFICATION',
            payload: {
              habitId: habit.id,
              ownerId: currentAccountId(),
              completedOn: scheduleDateKey(new Date()),
              habitName: copy.visibleName,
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
        target?.postMessage({ type: 'SCHEDULE_HABIT_ALERTS', ownerId: currentAccountId(), payload: [] });
      }
    } catch (e) {
      console.warn('Unable to pause scheduled habit reminders:', e);
    }
  };

  // Drain queued background completions
  let drainingCompletions = false;
  const drainQueuedCompletions = async () => {
    if (typeof caches === 'undefined') return;
    if (drainingCompletions || !isCurrentMonth?.value) return;
    drainingCompletions = true;
    try {
      const cache = await caches.open('habuilt-action-queue');
      const response = await cache.match('/queued-completions');
      if (response) {
        const queue = await response.json();
        if (Array.isArray(queue) && queue.length > 0) {
          const owner = currentAccountId();
          const today = scheduleDateKey(new Date());
          const remaining = [];
          for (const item of queue) {
            if (!item?.ownerId || !/^\d{4}-\d{2}-\d{2}$/.test(item.completedOn || '')) continue;
            if (item.ownerId !== owner || item.completedOn.slice(0, 7) !== today.slice(0, 7) || item.completedOn > today
                || !habits?.value?.some(h => String(h.id) === String(item.habitId))) {
              remaining.push(item);
              continue;
            }
            await onCompleteHabit?.(item.habitId, Number(item.completedOn.slice(-2)));
          }
          if (remaining.length) await cache.put('/queued-completions', new Response(JSON.stringify(remaining)));
          else await cache.delete('/queued-completions');
        }
      }
    } catch { /* Keep the queue for the next attempt. */ }
    finally { drainingCompletions = false; }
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
        nativeActionListener = await LocalNotifications.addListener('localNotificationActionPerformed', (action) => {
          const { habitId, ownerId, completedOn } = action.notification.extra || {};
          const day = Number(completedOn?.slice(-2));
          if (action.actionId === 'MARK_DONE' && habitId && onCompleteHabit && ownerId === currentAccountId()
              && completedOn === scheduleDateKey(new Date()) && isCurrentMonth?.value) {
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
    handleSwMessage = async (event) => {
      if (event.data?.ownerId !== currentAccountId()) return;
      if (event.data.type === 'HABIT_CHECKIN_QUEUED') {
        await drainQueuedCompletions();
      } else if (event.data.type === 'PUSH_CHECKIN_SAVED') {
        await onRemoteCompletion?.();
      } else if (event.data.type === 'PUSH_SUBSCRIPTION_CHANGED' && event.data.subscription) {
        await postPushSubscription(event.data.subscription);
        await syncWebPushConfig();
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
      const worker = await getActiveServiceWorker();
      if (worker?.target) await setWorkerOwner(worker.target);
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
    nativeActionListener?.remove();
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
    const body = 'This is a test of notifications on this device.';

    if (isNative) {
      try {
        await LocalNotifications.schedule({
          notifications: [
            {
              id: 99999,
              title,
              body,
              channelId: 'habuilt_reminders',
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
      if (webPushState.subscribed && webPushState.serverConfigured && isSignedInAccount()) {
        try {
          const sub = await getActiveWebPushSubscription();
          if (!sub?.endpoint) return false;
          const res = await callLocalApi('/api/push/test', 'POST', {
            endpoint: sub.endpoint,
          }, { returnError: true, expectedUserId: currentAccountId() });
          return Boolean(res?.success);
        } catch { return false; }
      }
      const options = {
        body,
        icon: '/icons/icon-192x192.png',
        badge: '/icons/badge-monochrome-96.png',
        tag: 'habuilt-test-reminder',
      };
      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        if (registration?.active && typeof registration.showNotification === 'function') {
          await registration.showNotification(title, options);
          return true;
        }
      } catch (e) {
        console.warn('SW test notification fallback:', e);
      }
      try {
        if (Notification.permission === 'granted') {
          new Notification(title, options);
          return true;
        }
      } catch (e) {
        console.warn('Browser test notification error:', e);
      }
    }
    return false;
  };

  const snoozeReminder = async (habitId, habitName = 'Habit', minutes = 10) => {
    if (!habitId) return false;
    const prefs = currentReminderPrefs();
    const visibleName = prefs.hideHabitNames ? 'Scheduled habit' : (String(habitName || 'Habit').trim() || 'Habit');
    if (isNative) {
      try {
        await LocalNotifications.schedule({
          notifications: [{
            id: hashHabitId(`snooze-${habitId}`),
            title: visibleName,
            body: 'Snoozed reminder.',
            channelId: 'habuilt_reminders',
            actionTypeId: 'HABUILT_HABIT_ACTION',
            extra: { habitId, day: Number(currentDay?.value || new Date().getDate()), ownerId: currentAccountId(), completedOn: scheduleDateKey(new Date()) },
            schedule: { at: new Date(Date.now() + minutes * 60000), allowWhileIdle: true },
            foreground: true,
            isExactNotification: exactAlarmState.value === 'granted',
            sound: 'default',
            smallIcon: 'ic_stat_habuilt',
            iconColor: '#D9F27A',
          }],
        });
        return true;
      } catch {
        return false;
      }
    }
    if (isSignedInAccount() && webPushState.subscribed && webPushState.serverConfigured) {
      const res = await callLocalApi('/api/push/snooze', 'POST', {
        habit_id: habitId,
        minutes,
      }, { returnError: true });
      if (res?.success) return true;
    }
    if (isWebSupported) {
      try {
        const sw = await getActiveServiceWorker();
        if (sw?.target && await setWorkerOwner(sw.target)) {
          sw.target.postMessage({
            type: 'SNOOZE_HABIT_ALERT',
            payload: {
              habitId,
              ownerId: currentAccountId(),
              completedOn: scheduleDateKey(new Date()),
              habitName: visibleName,
              title: visibleName,
              body: 'Snoozed reminder.',
              day: Number(currentDay?.value || new Date().getDate()),
              triggerTimestamp: Date.now() + minutes * 60000,
            },
          });
          return true;
        }
      } catch { /* fallback below */ }
    }
    return false;
  };

  const followUpTimers = new Map();
  const FOLLOW_UP_STORAGE_KEY = 'habuilt.followup.fired.v1';

  const readFiredFollowUps = () => {
    try {
      const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(FOLLOW_UP_STORAGE_KEY) : null;
      const list = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(list) ? list : []);
    } catch {
      return new Set();
    }
  };

  const markFollowUpFired = (key) => {
    try {
      if (typeof sessionStorage === 'undefined') return;
      const fired = readFiredFollowUps();
      fired.add(key);
      sessionStorage.setItem(FOLLOW_UP_STORAGE_KEY, JSON.stringify([...fired].slice(-200)));
    } catch { /* sessionStorage unavailable */ }
  };

  const cancelFollowUpReminder = async ({ parentId, childId, dateKey }) => {
    if (!parentId || !childId || !dateKey) return;
    const key = `${parentId}:${childId}:${dateKey}`;
    const timer = followUpTimers.get(key);
    if (timer) {
      clearTimeout(timer);
      followUpTimers.delete(key);
    }
    if (isNative) {
      try {
        await LocalNotifications.cancel({ notifications: [{ id: hashHabitId(`followup-${key}`) }] });
      } catch { /* ignore cancellation failure */ }
    }
  };

  const scheduleFollowUpReminder = async ({ parentId, childHabit, delayMinutes, dateKey }) => {
    if (!parentId || !childHabit?.id || !dateKey) return false;
    if (![0, 5, 15].includes(Number(delayMinutes))) return false;
    if (!notificationsEnabled.value || permissionState.value !== 'granted') return false;

    const childId = String(childHabit.id);
    const key = `${parentId}:${childId}:${dateKey}`;
    if (readFiredFollowUps().has(key)) return false;

    const delayMs = Number(delayMinutes) * 60000;
    const fireAt = Date.now() + delayMs;
    const prefs = currentReminderPrefs();
    if (isTimestampInQuietHours(fireAt, prefs)) return false;

    await cancelFollowUpReminder({ parentId, childId, dateKey });
    markFollowUpFired(key);

    const visibleName = prefs.hideHabitNames ? 'Scheduled habit' : cleanHabitName(childHabit);
    const title = prefs.hideHabitNames ? 'Next stacked habit' : `Up next: ${visibleName}`;
    const body = Number(delayMinutes) > 0
      ? `Follow-up reminder (${delayMinutes} min after your anchor habit).`
      : 'Ready right after your anchor habit.';
    const dayNum = Number(String(dateKey).slice(-2)) || Number(currentDay?.value || new Date().getDate());

    if (isNative) {
      try {
        await LocalNotifications.schedule({
          notifications: [{
            id: hashHabitId(`followup-${key}`),
            title,
            body,
            channelId: 'habuilt_reminders',
            actionTypeId: 'HABUILT_HABIT_ACTION',
            extra: { habitId: childId, day: dayNum, ownerId: currentAccountId(), completedOn: dateKey },
            schedule: { at: new Date(fireAt), allowWhileIdle: true },
            foreground: true,
            isExactNotification: exactAlarmState.value === 'granted',
            sound: 'default',
            smallIcon: 'ic_stat_habuilt',
            iconColor: '#D9F27A',
          }],
        });
        return true;
      } catch {
        return false;
      }
    }

    if (isWebSupported) {
      const dispatchWeb = async () => {
        followUpTimers.delete(key);
        if (!notificationsEnabled.value || permissionState.value !== 'granted') return;
        if (isTimestampInQuietHours(Date.now(), currentReminderPrefs())) return;
        const options = {
          body,
          tag: `habuilt-followup-${childId}-${dateKey}`,
          icon: '/pwa-192x192.png',
          data: { url: '/?tab=today', habitId: childId, day: dayNum, completedOn: dateKey, ownerId: currentAccountId() },
        };
        try {
          const registration = await navigator.serviceWorker?.getRegistration();
          if (registration?.active && typeof registration.showNotification === 'function') {
            await registration.showNotification(title, options);
            return;
          }
        } catch { /* fallback below */ }
        try {
          if (Notification.permission === 'granted') {
            new Notification(title, options);
          }
        } catch { /* notification blocked */ }
      };

      if (delayMs === 0) {
        await dispatchWeb();
      } else {
        const handle = setTimeout(() => { void dispatchWeb(); }, delayMs);
        followUpTimers.set(key, handle);
      }
      return true;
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
    webPushState,
    syncWebPushConfig,
    toggleWebPush,
    snoozeReminder,
    scheduleFollowUpReminder,
    cancelFollowUpReminder,
    requestPermission,
    recheckPermission: checkInitialPermission,
    openExactAlarmSettings,
    armSavedSchedule,
    scheduleDailyHabitAlerts,
    toggleNotifications,
    sendTestNotification,
    syncDueNowNotification,
    dismissDueNowNotification,
    drainQueuedCompletions,
  };
}
