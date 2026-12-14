import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';

export function useAccountEditSave({ userId, write, applyLocal, storageKey, normalize, equals, isSnapshot, messages }) {
  const record = shallowRef(null);
  const saving = ref(false);
  let retryTimer;
  let retryCount = 0;
  let disposed = false;

  const keyFor = owner => `${storageKey}.${owner}`;
  function read(owner) {
    try {
      const saved = JSON.parse(localStorage.getItem(keyFor(owner)) || 'null');
      return saved?.id && saved.owner === owner && isSnapshot(saved.base) && isSnapshot(saved.next) ? saved : null;
    } catch {
      return null;
    }
  }

  function store(next) {
    try {
      localStorage.setItem(keyFor(next.owner), JSON.stringify(next));
      return true;
    } catch {
      return false;
    }
  }

  function discard() {
    const current = record.value;
    if (!current || saving.value) return;
    clearTimeout(retryTimer);
    retryCount = 0;
    record.value = null;
    try {
      if (read(current.owner)?.id === current.id) localStorage.removeItem(keyFor(current.owner));
    } catch { /* Storage can be unavailable. */ }
  }

  function schedule() {
    clearTimeout(retryTimer);
    if (disposed || !navigator.onLine) return;
    const delay = Math.min(30000, 1000 * (2 ** Math.min(retryCount++, 5)));
    retryTimer = setTimeout(flush, delay);
  }

  async function flush() {
    const current = record.value;
    if (disposed || saving.value || !current || current.status !== 'queued' || current.owner !== userId()) return;
    if (!navigator.onLine) return;
    saving.value = true;
    let status;
    try {
      status = await write(current);
    } catch {
      status = 'queued';
    } finally {
      saving.value = false;
    }
    if (disposed || current !== record.value || current.owner !== userId()) return;
    const stored = read(current.owner);
    if (!stored && current.durable) {
      record.value = null;
      return;
    }
    if (stored && stored.id !== current.id) {
      record.value = { ...stored, durable: true };
      if (stored.status === 'queued') schedule();
      return;
    }
    if (status === 'saved') {
      discard();
      return;
    }
    const next = { ...current, status };
    const durable = store(next);
    record.value = { ...next, durable };
    if (status === 'queued') schedule();
  }

  async function submit({ base, next, habitId, recovering }) {
    const owner = userId();
    if (disposed || saving.value || !owner) return false;
    if (owner === 'guest') {
      applyLocal(next);
      return true;
    }
    const stored = read(owner);
    const existing = stored ? { ...stored, durable: true } : record.value;
    if (existing && (!recovering || existing.id !== record.value?.id || existing.status === 'queued')) {
      record.value = existing;
      return false;
    }
    if (equals(base, next)) {
      if (recovering) discard();
      return true;
    }
    const entry = {
      id: crypto.randomUUID?.() || `edit-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      owner,
      base: normalize(base),
      next: normalize(next),
      habitId,
      status: 'queued',
    };
    const durable = store(entry);
    record.value = { ...entry, durable };
    retryCount = 0;
    await flush();
    return true;
  }

  const message = computed(() => {
    const current = record.value;
    if (!current) return '';
    if (current.status === 'conflict') return messages.conflict;
    if (current.status === 'failed') return messages.failed;
    return current.durable ? messages.queued : messages.temporary;
  });

  function syncFromOtherTab(event) {
    if (saving.value || event.key !== keyFor(userId())) return;
    const saved = read(userId());
    if (!saved && !record.value?.durable) return;
    record.value = saved ? { ...saved, durable: true } : null;
    void flush();
  }

  onMounted(() => {
    record.value = read(userId());
    if (record.value) record.value = { ...record.value, durable: true };
    window.addEventListener('online', flush);
    window.addEventListener('storage', syncFromOtherTab);
    void flush();
  });
  onBeforeUnmount(() => {
    disposed = true;
    window.removeEventListener('online', flush);
    window.removeEventListener('storage', syncFromOtherTab);
    clearTimeout(retryTimer);
  });

  return { record, saving, message, submit, discard };
}
