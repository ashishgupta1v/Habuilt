const TABS = new Set(['today', 'habits', 'rewards', 'review', 'focus', 'insights']);

export function normalizeHabuiltTab(value) {
  const tab = String(value || '').toLowerCase();
  if (tab === 'stats') return 'review';
  return TABS.has(tab) ? tab : null;
}

export function parseHabuiltDeepLink(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  const isWeb = url.protocol === 'https:' && ['habuilt.com', 'www.habuilt.com'].includes(url.hostname)
    && !url.username && !url.password && !url.port;
  const isCustom = ['habuilt:', 'com.habuilt.app:'].includes(url.protocol) && !url.username && !url.password && !url.port;
  if (!isWeb && !isCustom) return null;
  const path = isWeb ? url.pathname : `/${url.hostname}${url.pathname}`.replace(/\/{2,}/g, '/');
  if (path === '/auth/callback') {
    const passkey = url.searchParams.get('passkey');
    const payload = {
      code: url.searchParams.get('code'),
      error: url.searchParams.get('error_description') || url.searchParams.get('error'),
    };
    if (passkey) payload.passkey = passkey;
    return payload;
  }
  const tab = normalizeHabuiltTab(url.searchParams.get('tab'));
  return ['/', '/dashboard', '/today'].includes(path) && tab ? { tab } : null;
}

export function applyHabuiltTabLink(tab, appHistoryKey) {
  const normalized = normalizeHabuiltTab(tab);
  if (!normalized) return false;
  const url = new URL(window.location.href);
  url.searchParams.set('tab', normalized);
  const state = { ...window.history.state };
  if (appHistoryKey) state[appHistoryKey] = true;
  window.history.replaceState(state, '', `${url.pathname}${url.search}${url.hash}`);
  window.dispatchEvent(new PopStateEvent('popstate', { state }));
  return true;
}
