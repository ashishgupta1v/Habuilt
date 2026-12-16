<script setup>
import { onMounted, ref, watch } from 'vue';
import { Check, Heart, Moon, Sun, Sunrise, UserRound } from 'lucide-vue-next';
import { callLocalApi } from '@/lib/apiClient';

const props = defineProps({
  partnerStatus: { type: String, default: null },
  suggestedDayType: { type: String, default: 'home' },
});

const dayTypes = [
  { id: 'home', label: 'Home' },
  { id: 'office', label: 'Office' },
  { id: 'half-day', label: 'Half-day' },
  { id: 'holiday', label: 'Holiday' },
];

const anchors = [
  { key: 'morning-start', label: 'Morning start', tone: 'amber', icon: Sunrise },
  { key: 'midday-pause', label: 'Midday pause', tone: 'sky', icon: Sun },
  { key: 'evening-check', label: 'Evening check', tone: 'violet', icon: Moon },
];

const loading = ref(true);
const unavailable = ref(false);
const ready = ref(false);
const day = ref(null);
const selectedType = ref('home');
const selectedAnchors = ref([]);

const todayKey = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

const localDayLabel = () => new Date().toLocaleDateString(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});

const normalizeType = (value) => {
  if (value === 'half-day' || value === 'holiday' || value === 'home') return value;
  if (String(value || '').startsWith('office')) return 'office';
  return 'home';
};

const statusLabel = (status) => (status === 'kept' ? 'Kept' : status === 'not_yet' ? 'Not yet' : 'Status unavailable');

const dayTypeLabel = (value) => {
  const found = dayTypes.find((item) => item.id === normalizeType(value));
  return found ? found.label : 'No day type yet';
};

const statusTone = (status) => (status === 'kept' ? 'kept' : status === 'not_yet' ? 'open' : 'muted');

const loadDay = async () => {
  loading.value = true;
  const data = await callLocalApi(`/api/household-day?date=${todayKey()}`, 'GET', null, { returnError: true });
  loading.value = false;
  if (!data || data.status === 403 || data.error || !data.you) {
    unavailable.value = true;
    day.value = null;
    return;
  }
  unavailable.value = false;
  day.value = data;
  ready.value = false;
  selectedType.value = normalizeType(data.you.day_type || props.suggestedDayType);
  selectedAnchors.value = (data.your_anchors || []).map((anchor) => anchor.key);
  ready.value = true;
};

const saveDay = async () => {
  const data = await callLocalApi('/api/household-day', 'POST', {
    date: todayKey(),
    day_type: selectedType.value,
    anchors: selectedAnchors.value,
  }, { returnError: true });
  if (data?.you) {
    unavailable.value = false;
    day.value = data;
  }
};

const toggleAnchor = (key) => {
  const next = new Set(selectedAnchors.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  selectedAnchors.value = [...next];
  saveDay();
};

watch(selectedType, (value, previous) => {
  if (ready.value && previous && value !== previous && day.value) saveDay();
});

onMounted(loadDay);
</script>

<template>
  <section id="household-day" class="household-day" aria-labelledby="household-day-title">
    <div class="household-day__head">
      <span class="household-day__badge" aria-hidden="true">
        <Heart :size="16" />
      </span>
      <div class="household-day__title-wrap">
        <h2 id="household-day-title" class="household-day__title">Shared day</h2>
        <p class="household-day__sub">{{ localDayLabel() }} (your local day) — status for the two of you. Habit details stay private.</p>
      </div>
    </div>

    <p v-if="loading" class="household-day__note">Loading today’s shared day…</p>
    <p v-else-if="unavailable" class="household-day__note">A shared day appears once a pairing is accepted in Account &gt; Partner.</p>

    <template v-else-if="day">
      <div class="household-day__grid">
        <article class="household-day__person household-day__person--you">
          <div class="household-day__person-top">
            <span class="household-day__person-label">
              <UserRound :size="14" aria-hidden="true" />
              <span>You</span>
            </span>
            <span v-if="day.you.day_type" class="household-day__type-pill">{{ dayTypeLabel(day.you.day_type) }}</span>
          </div>
          <strong class="household-day__status" :class="`household-day__status--${statusTone(day.you.status)}`">
            {{ statusLabel(day.you.status) }}
          </strong>
        </article>

        <article class="household-day__person household-day__person--partner">
          <div class="household-day__person-top">
            <span class="household-day__person-label">
              <Heart :size="14" aria-hidden="true" />
              <span>Partner</span>
            </span>
          </div>
          <strong class="household-day__status" :class="`household-day__status--${statusTone(partnerStatus)}`">
            {{ statusLabel(partnerStatus) }}
          </strong>
        </article>
      </div>

      <div class="household-day__controls">
        <label class="household-day__label" for="household-day-type">Your day type</label>
        <select id="household-day-type" v-model="selectedType" class="household-day__select">
          <option v-for="option in dayTypes" :key="option.id" :value="option.id">{{ option.label }}</option>
        </select>

        <div class="household-day__anchors" role="group" aria-label="Shared day anchors">
          <button
            v-for="anchor in anchors"
            :key="anchor.key"
            type="button"
            class="household-day__anchor"
            :class="[
              `household-day__anchor--${anchor.tone}`,
              { 'is-on': selectedAnchors.includes(anchor.key) },
            ]"
            :aria-pressed="selectedAnchors.includes(anchor.key)"
            @click="toggleAnchor(anchor.key)"
          >
            <component :is="anchor.icon" :size="15" class="household-day__anchor-icon" aria-hidden="true" />
            <span>{{ anchor.label }}</span>
            <Check v-if="selectedAnchors.includes(anchor.key)" :size="14" aria-hidden="true" />
          </button>
        </div>

        <p class="household-day__note">Your day type and selected anchors are private.</p>
      </div>
    </template>
  </section>
</template>

<style scoped>
.household-day {
  display: grid;
  gap: 12px;
  padding: 16px;
  border: 1px solid color-mix(in srgb, var(--cat-family) 24%, var(--surface-line));
  border-radius: 16px;
  background: linear-gradient(
    145deg,
    var(--surface-card),
    color-mix(in srgb, var(--cat-family) 6%, var(--surface-card))
  );
  color: var(--text-primary);
}

.household-day__head {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}

.household-day__badge {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: color-mix(in srgb, var(--cat-family) 16%, var(--surface-card));
  color: var(--cat-family-ink);
  flex-shrink: 0;
}

.household-day__title-wrap {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.household-day__title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.05rem;
  font-weight: 750;
  text-wrap: balance;
}

.household-day__sub,
.household-day__note {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.85rem;
  line-height: 1.45;
}

.household-day__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.household-day__person {
  --person-accent: var(--cat-work);
  --person-ink: var(--cat-work-ink);
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid color-mix(in srgb, var(--person-accent) 26%, var(--surface-line));
  border-radius: 12px;
  background: color-mix(in srgb, var(--person-accent) 6%, var(--surface-card));
}

.household-day__person--partner {
  --person-accent: var(--cat-family);
  --person-ink: var(--cat-family-ink);
}

.household-day__person-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}

.household-day__person-label {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--person-ink);
  font-size: 0.8rem;
  font-weight: 700;
}

.household-day__type-pill {
  padding: 4px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--person-accent) 14%, var(--surface-card));
  color: var(--person-ink);
  font-size: 0.72rem;
  font-weight: 700;
}

.household-day__status {
  display: inline-flex;
  width: fit-content;
  padding: 4px 8px;
  border-radius: 999px;
  font-size: 0.92rem;
  font-weight: 750;
}

.household-day__status--kept {
  background: color-mix(in srgb, var(--tier-full) 20%, var(--accent));
  color: var(--tier-full-ink);
}

.household-day__status--open {
  background: color-mix(in srgb, var(--phase-morning) 18%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.household-day__status--muted {
  background: var(--surface-wash);
  color: var(--text-secondary);
}

.household-day__controls {
  display: grid;
  gap: 8px;
}

.household-day__label {
  color: var(--text-primary);
  font-size: 0.84rem;
  font-weight: 650;
}

.household-day__select {
  box-sizing: border-box;
  width: 100%;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.9rem;
  cursor: pointer;
  transition: border-color 0.15s ease;
}

.household-day__select:hover {
  border-color: var(--text-primary);
}

.household-day__anchors {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.household-day__anchor {
  --anchor-accent: var(--phase-morning);
  --anchor-ink: var(--phase-morning-ink);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.12s var(--spring-smooth);
}

.household-day__anchor--sky {
  --anchor-accent: var(--phase-midday);
  --anchor-ink: var(--phase-midday-ink);
}

.household-day__anchor--violet {
  --anchor-accent: var(--phase-evening);
  --anchor-ink: var(--phase-evening-ink);
}

.household-day__anchor-icon {
  color: var(--anchor-ink);
}

.household-day__anchor:hover {
  border-color: color-mix(in srgb, var(--anchor-accent) 52%, var(--surface-line));
  background: color-mix(in srgb, var(--anchor-accent) 10%, var(--surface-card));
}

.household-day__anchor:active {
  transform: scale(0.96);
}

.household-day__anchor:disabled {
  background: var(--surface-wash);
  border-color: var(--surface-border);
  color: var(--text-secondary);
  cursor: not-allowed;
}

.household-day__anchor.is-on {
  border-color: color-mix(in srgb, var(--anchor-accent) 58%, var(--surface-line));
  background: color-mix(in srgb, var(--anchor-accent) 18%, var(--surface-card));
  color: var(--anchor-ink);
}

.household-day :is(select, button):focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

@media (max-width: 520px) {
  .household-day__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .household-day__select,
  .household-day__anchor {
    transition: none;
  }
}
</style>
