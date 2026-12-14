<script setup>
import { computed, nextTick, ref, watch } from 'vue';
import { ArrowRight, Bell, ChevronDown, Clock3, Plus } from 'lucide-vue-next';
import CheckInIndicator from './CheckInIndicator.vue';

const props = defineProps({
  checklist: { type: Object, required: true },
  date: { type: Date, required: true },
  dateKey: { type: String, required: true },
  loading: Boolean,
  nextIsDue: Boolean,
  reminder: { type: String, default: '' },
  partnerStatus: { type: String, default: '' },
  partnerDate: { type: String, default: '' },
  habitStart: { type: Function, required: true },
});

const emit = defineEmits(['toggle', 'add', 'schedule']);
const surface = ref(null);
const keptOpen = ref(false);
const householdOpen = ref(false);
const dateLabel = computed(() => new Intl.DateTimeFormat(undefined, {
  weekday: 'long', month: 'short', day: 'numeric',
}).format(props.date));
const partnerDateLabel = computed(() => props.partnerDate
  ? new Date(`${props.partnerDate}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: 'medium', timeZone: 'UTC' })
  : '');

const total = computed(() => props.checklist.remaining.length + props.checklist.kept.length);
const groups = computed(() => [
  { id: 'remaining', rows: props.checklist.remaining },
  { id: 'kept', rows: props.checklist.kept },
].filter(({ rows }) => rows.length > 0));

const statusLabel = {
  saving: 'Saving',
  queued: 'Waiting to sync',
  failed: 'Couldn’t save · tap to retry',
};

const isWaiting = (status) => status === 'saving' || status === 'queued';

function displayHabitName(habit) {
  const time = props.habitStart(habit);
  return time && habit.name?.startsWith(`${time} `)
    ? habit.name.slice(time.length).trimStart()
    : habit.name;
}

watch(() => props.dateKey, () => { keptOpen.value = false; });

watch(groups, async () => {
  const before = typeof document !== 'undefined' && document.activeElement;
  if (!before?.matches('[data-today-check-in]:focus-visible') || !surface.value?.contains(before)) return;
  await nextTick();
  if (before.isConnected && before.getClientRects().length > 0) return;
  surface.value?.querySelector('[data-today-open-check-in], [data-today-kept-toggle]')?.focus();
});
</script>

<template>
  <section ref="surface" class="today-plan" data-calm-panel aria-labelledby="today-plan-title">
    <header class="today-plan__header">
      <div>
        <h1 id="today-plan-title">Today</h1>
        <time :datetime="dateKey">{{ dateLabel }}</time>
      </div>
      <div v-if="total && !loading" class="today-plan__progress">
        <span role="status">{{ checklist.kept.length }} of {{ total }} kept</span>
        <progress :max="total" :value="checklist.kept.length" aria-label="Habits kept today" />
      </div>
    </header>

    <p v-if="loading" class="today-plan__notice" role="status">Loading today’s list…</p>
    <div v-else-if="checklist.state === 'empty' || checklist.state === 'rest'" class="today-plan__notice">
      <h2>{{ checklist.state === 'empty' ? 'Start with one habit' : 'Nothing scheduled today' }}</h2>
      <p v-if="checklist.state === 'empty'">Pick something you’d like to do regularly.</p>
      <button v-if="checklist.state === 'empty'" type="button" class="today-plan__primary" @click="emit('add')">
        <Plus :size="18" aria-hidden="true" /> Add a habit
      </button>
      <button v-else type="button" class="today-plan__link" @click="emit('schedule')">
        View your habits <ArrowRight :size="16" aria-hidden="true" />
      </button>
    </div>

    <template v-else>
      <p v-if="checklist.state === 'complete'" class="today-plan__complete">All habits kept today.</p>
      <div v-for="group in groups" :key="group.id" class="today-plan__group">
        <button
          v-if="group.id === 'kept'"
          type="button"
          class="today-plan__kept-toggle"
          data-today-kept-toggle
          :aria-expanded="keptOpen"
          aria-controls="today-kept-list"
          @click="keptOpen = !keptOpen"
        >
          Kept today <span>{{ checklist.kept.length }}</span>
          <ChevronDown :size="17" aria-hidden="true" />
        </button>
        <ul
          v-show="group.id !== 'kept' || keptOpen"
          :id="group.id === 'kept' ? 'today-kept-list' : undefined"
          :aria-label="group.id === 'kept' ? 'Kept habits' : 'Habits remaining today'"
          class="today-plan__list"
        >
          <li v-for="{ habit, status } in group.rows" :key="habit.id">
            <button
              type="button"
              class="today-plan__habit"
              :class="{ 'is-next': checklist.nextHabitId === habit.id }"
              :aria-pressed="status === 'kept'"
              :aria-disabled="isWaiting(status) ? 'true' : undefined"
              :data-today-open-check-in="!isWaiting(status) && group.id === 'remaining' ? '' : undefined"
              data-today-check-in
              @click="!isWaiting(status) && emit('toggle', habit)"
            >
              <CheckInIndicator :kept="status === 'kept'">
                <Clock3 v-if="isWaiting(status)" :size="15" />
              </CheckInIndicator>
              <span class="today-plan__habit-copy">
                <span class="today-plan__habit-name">{{ displayHabitName(habit) }}</span>
                <span v-if="statusLabel[status]" class="today-plan__habit-note">{{ statusLabel[status] }}</span>
                <span v-else-if="habitStart(habit)" class="today-plan__habit-note">{{ habitStart(habit) }}</span>
              </span>
              <span v-if="checklist.nextHabitId === habit.id" class="today-plan__next">
                {{ nextIsDue ? 'Due now' : 'Up next' }}
              </span>
            </button>
          </li>
        </ul>
      </div>
    </template>

    <footer v-if="!loading && (reminder || partnerStatus)" class="today-plan__details">
      <p v-if="reminder" class="today-plan__reminder">
        <Bell :size="16" aria-hidden="true" /> {{ reminder }}
      </p>
      <details
        v-if="partnerStatus"
        class="today-plan__household"
        @toggle="householdOpen = $event.currentTarget.open"
      >
        <summary class="today-plan__link today-plan__partner-toggle">
          <span>Partner · {{ partnerStatus }}</span>
          <ChevronDown :size="16" aria-hidden="true" />
        </summary>
        <p v-if="householdOpen && partnerDate" class="today-plan__partner-date">
          Partner’s local day · <time :datetime="partnerDate">{{ partnerDateLabel }}</time>
        </p>
        <slot v-if="householdOpen" name="partner" />
      </details>
    </footer>
  </section>
</template>

<style scoped>
.today-plan {
  --today-text: #0c110d;
  --today-muted: #50594b;
  --today-line: #dadecf;
  --today-lime: #d9f27a;
  width: min(100%, 46rem);
  margin: clamp(1.5rem, 4vw, 3.5rem) auto 0;
  color: var(--today-text);
}

.today-plan__header {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  justify-content: space-between;
  column-gap: 2rem;
  row-gap: 0.9rem;
  margin-bottom: 1.75rem;
}

.today-plan h1 {
  margin: 0 0 0.3rem;
  font-family: Urbanist, Inter, sans-serif;
  font-size: clamp(2.75rem, 7vw, 4.25rem);
  font-weight: 800;
  line-height: 1;
  letter-spacing: -0.035em;
}

.today-plan time,
.today-plan__habit-note,
.today-plan__notice p {
  color: var(--today-muted);
}

.today-plan__progress {
  display: grid;
  gap: 0.45rem;
  min-width: min(9rem, 100%);
  font-size: 0.875rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.today-plan__progress progress {
  appearance: none;
  width: 100%;
  height: 0.4rem;
  overflow: hidden;
  border: 0;
  border-radius: 99px;
  background: #e3e7d9;
  color: #658126;
}

.today-plan__progress progress::-webkit-progress-bar {
  border-radius: inherit;
  background: #e3e7d9;
}

.today-plan__progress progress::-webkit-progress-value {
  border-radius: inherit;
  background: #658126;
  transition: width 180ms ease-out;
}

.today-plan__progress progress::-moz-progress-bar {
  border-radius: inherit;
  background: #658126;
}

.today-plan__group + .today-plan__group { margin-top: 1rem; }
.today-plan__list { display: grid; gap: 0.45rem; margin: 0; padding: 0; list-style: none; }
.today-plan__habit,
.today-plan__kept-toggle,
.today-plan__primary,
.today-plan__link {
  min-height: 44px;
  color: inherit;
  font: inherit;
  cursor: pointer;
}

.today-plan__habit {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 0.9rem;
  padding: 0.8rem 0.9rem;
  border: 1px solid var(--today-line);
  border-radius: 0.8rem;
  background: #fff;
  text-align: left;
}

.today-plan__habit.is-next { border-color: #b8c989; background: #eef4dc; }
.today-plan__habit:hover:not([aria-disabled='true']) { border-color: #7d9156; }
.today-plan__habit[aria-disabled='true'] { cursor: default; }

.today-plan__habit-copy { display: grid; flex: 1 1 auto; min-width: 0; gap: 0.15rem; }
.today-plan__habit-name { font-weight: 650; overflow-wrap: anywhere; }
.today-plan__habit-note, .today-plan__next { font-size: 0.8125rem; }
.today-plan__next { flex: 0 0 auto; color: #364620; font-weight: 700; }

.today-plan__kept-toggle,
.today-plan__link {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.35rem 0;
  border: 0;
  background: none;
  color: #354427;
  font-weight: 650;
  text-align: left;
}

.today-plan__kept-toggle { margin-bottom: 0.25rem; }
.today-plan__kept-toggle[aria-expanded='true'] svg { transform: rotate(180deg); }
.today-plan__kept-toggle span { color: var(--today-muted); font-variant-numeric: tabular-nums; }
.today-plan__link:hover, .today-plan__kept-toggle:hover { text-decoration: underline; text-underline-offset: 0.18em; }

.today-plan__notice, .today-plan__complete {
  padding: 1.15rem 0;
  border-block: 1px solid var(--today-line);
}

.today-plan__notice h2 { margin: 0 0 0.4rem; font: 750 1.35rem Urbanist, Inter, sans-serif; }
.today-plan__notice p, .today-plan__complete { margin: 0; }
.today-plan__primary {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 1rem;
  padding: 0.5rem 0.9rem;
  border: 1px solid #b4cc59;
  border-radius: 0.6rem;
  background: var(--today-lime);
  font-weight: 750;
}
.today-plan__primary:hover { background: #cfe66e; }
.today-plan__details { display: grid; margin-top: 1.35rem; border-top: 1px solid var(--today-line); }
.today-plan__reminder {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  padding-block: 0.35rem;
  color: var(--today-muted);
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}
.today-plan__partner-toggle { display: flex; justify-content: space-between; }
.today-plan__partner-toggle span { overflow-wrap: anywhere; }
.today-plan__details svg { flex: none; }
.today-plan__household summary::-webkit-details-marker { display: none; }
.today-plan__household[open] summary svg { transform: rotate(180deg); }
.today-plan__partner-date { margin: 0 0 .75rem; color: var(--today-muted); }
.today-plan button:focus-visible,
.today-plan summary:focus-visible { outline: 2px solid #435a1e; outline-offset: 3px; }

@media (max-width: 420px) {
  .today-plan__progress { flex: 1 0 100%; }
  .today-plan__habit { gap: 0.65rem; padding-inline: 0.7rem; }
}

@media (prefers-reduced-motion: reduce) {
  .today-plan__progress progress::-webkit-progress-value { transition: none; }
}
</style>
