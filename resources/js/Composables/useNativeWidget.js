import { Capacitor } from '@capacitor/core';
import { enqueueZoetiCoachEvent, flushZoetiCoachQueue } from '@/lib/zoetiCoachBridge';
import { getMemoryAccessToken, getMemoryUser } from '@/lib/browserSession';

export async function refreshNativeWidgetToken() {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) return;
  const accessToken = getMemoryAccessToken();
  const userId = getMemoryUser()?.id;
  if (!accessToken || !userId) return;
  try {
    const plugins = Capacitor.Plugins || (window.Capacitor && window.Capacitor.Plugins);
    const HabuiltWidget = plugins?.HabuiltWidget;
    if (HabuiltWidget && typeof HabuiltWidget.refreshAccessToken === 'function') {
      await HabuiltWidget.refreshAccessToken({ accessToken, userId });
    }
  } catch {
    console.warn('Native widget token refresh did not finish');
  }
}

export async function clearNativeWidgetSession({ wipeDisplay = false } = {}) {
  if (typeof window === 'undefined' || !Capacitor.isNativePlatform()) return;
  try {
    const plugins = Capacitor.Plugins || (window.Capacitor && window.Capacitor.Plugins);
    const HabuiltWidget = plugins?.HabuiltWidget;
    if (HabuiltWidget && typeof HabuiltWidget.clearWidgetSession === 'function') {
      await HabuiltWidget.clearWidgetSession({ wipeDisplay });
    }
  } catch (err) {
    console.warn('Native widget session clear warning:', err);
  }
}

export function useNativeWidget() {
  const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();

  const syncNativeWidget = async ({
    userId,
    habits,
    schedule,
    streak,
    todayPoints,
    snapshotDate,
    adherenceRate,
    complianceStatus,
    clinicalDirective,
    notificationsEnabled,
    reminderPreferences,
  }) => {
    if (!isNative) return;

    const accessToken = userId && userId !== 'guest' ? getMemoryAccessToken() : '';

    try {
      const plugins = Capacitor.Plugins || (window.Capacitor && window.Capacitor.Plugins);
      const HabuiltWidget = plugins?.HabuiltWidget;

      if (HabuiltWidget && typeof HabuiltWidget.syncWidgetData === 'function') {
        await HabuiltWidget.syncWidgetData({
          userId: userId || 'guest',
          accessToken,
          habitsJson: JSON.stringify(habits || []),
          scheduleJson: JSON.stringify(schedule || {}),
          streak: Number.isFinite(Number(streak)) ? Number(streak) : 0,
          todayPoints: Number.isFinite(Number(todayPoints)) ? Number(todayPoints) : 0,
          snapshotDate,
          adherenceRate: Number.isFinite(Number(adherenceRate)) ? Number(adherenceRate) : 0,
          complianceStatus: String(complianceStatus || 'Active Protocol'),
          clinicalDirective: String(clinicalDirective || ''),
          remindersEnabled: notificationsEnabled !== false,
          reminderPrefsJson: JSON.stringify(reminderPreferences || {}),
        });
      }
    } catch (err) {
      console.warn('Native widget sync warning:', err);
    }
  };

  const getNativeWidgetData = async () => {
    if (!isNative) return null;
    try {
      const plugins = Capacitor.Plugins || (window.Capacitor && window.Capacitor.Plugins);
      const HabuiltWidget = plugins?.HabuiltWidget;
      if (HabuiltWidget && typeof HabuiltWidget.getWidgetData === 'function') {
        return await HabuiltWidget.getWidgetData();
      }
    } catch (err) {
      console.warn('Native widget get warning:', err);
    }
    return null;
  };

  const drainNativeZoetiQueue = async () => {
    if (!isNative) return 0;
    try {
      const plugins = Capacitor.Plugins || (window.Capacitor && window.Capacitor.Plugins);
      const HabuiltWidget = plugins?.HabuiltWidget;
      if (HabuiltWidget && typeof HabuiltWidget.drainNativeZoetiQueue === 'function') {
        const res = await HabuiltWidget.drainNativeZoetiQueue();
        const raw = res?.eventsJson;
        if (raw && raw !== '[]') {
          const events = JSON.parse(raw);
          if (Array.isArray(events) && events.length > 0) {
            console.debug(`[useNativeWidget] Drained ${events.length} native ZoetiCoach events`);
            for (const payload of events) {
              enqueueZoetiCoachEvent(payload, payload.external_participant_id);
            }
            flushZoetiCoachQueue().catch(() => {});
            return events.length;
          }
        }
      }
    } catch (err) {
      console.warn('Native widget Zoeti drain warning:', err);
    }
    return 0;
  };

  return {
    isNative,
    syncNativeWidget,
    getNativeWidgetData,
    drainNativeZoetiQueue,
    clearWidgetSession: clearNativeWidgetSession,
  };
}
