<script setup>
import { computed, ref, useId } from 'vue';
import { Calendar, Check, ChevronDown, Flag, Target } from 'lucide-vue-next';
import {
  FOCUS_OPTIMIZING_QUESTIONS,
  buildPaceChartGeometry,
  filterActiveMilestones,
  isFocusStalled,
} from '@/lib/focusPace';

const props = defineProps({
  goal: { type: Object, default: null },
  readings: { type: Array, default: () => [] },
  history: { type: Array, default: () => [] },
  habits: { type: Array, default: () => [] },
  todayDate: { type: String, default: '' },
  linkedConsistencyPct: { type: Number, default: 0 },
  saving: Boolean,
  errorMessage: { type: String, default: '' },
  readonly: Boolean,
});

const emit = defineEmits([
  'create-goal',
  'add-reading',
  'toggle-milestone',
  'archive-goal',
  'open-calendar-sync',
]);

const titleId = useId();
const readingInputId = useId();

const activeHabits = computed(() => (
  (Array.isArray(props.habits) ? props.habits : []).filter((h) => h && h.id && h.archived !== true)
));

const linkedHabitNames = computed(() => {
  const ids = new Set((props.goal?.linked_habit_ids || []).map((id) => String(id)));
  return activeHabits.value.filter((h) => ids.has(String(h.id))).map((h) => h.name);
});

const pace = computed(() => buildPaceChartGeometry({
  goal: props.goal,
  readings: props.readings,
  today: props.todayDate,
}));

const activeMilestones = computed(() => filterActiveMilestones(props.goal?.milestones || [], props.todayDate));
const stalled = computed(() => isFocusStalled({
  goal: props.goal,
  readings: props.readings,
  linkedConsistencyPct: props.linkedConsistencyPct,
  today: props.todayDate,
}));

const lastReadingDate = computed(() => {
  const list = Array.isArray(props.readings) ? props.readings : [];
  if (!list.length) return props.goal?.started_on || '';
  return String(list[list.length - 1]?.recorded_on || '');
});

const newReadingValue = ref('');
const submitReading = () => {
  if (props.saving || newReadingValue.value === '' || !Number.isFinite(Number(newReadingValue.value))) return;
  emit('add-reading', {
    value: Number(newReadingValue.value),
    recorded_on: props.todayDate || new Date().toISOString().slice(0, 10),
  });
  newReadingValue.value = '';
};

// Builder state (used when no active goal exists and not readonly)
const kind = ref('numeric');
const title = ref('');
const fromValue = ref(0);
const toValue = ref(10);
const unit = ref('');
const targetDate = ref((() => {
  const d = new Date();
  d.setDate(d.getDate() + 56);
  return d.toISOString().slice(0, 10);
})());
const rampUp = ref(true);
const selectedHabitIds = ref([]);
const milestoneText = ref('');
const milestonesDraft = ref([]);

const qMostDifference = ref('');
const qCanMeasure = ref('');
const qWeeklyHabit = ref('');

const toggleLinkedHabit = (id) => {
  const key = String(id);
  if (selectedHabitIds.value.includes(key)) {
    selectedHabitIds.value = selectedHabitIds.value.filter((entry) => entry !== key);
    return;
  }
  if (selectedHabitIds.value.length >= 2) return;
  selectedHabitIds.value = [...selectedHabitIds.value, key];
};

const addMilestoneDraft = () => {
  const label = milestoneText.value.trim().slice(0, 120);
  if (!label || milestonesDraft.value.length >= 6) return;
  const weeksOut = (milestonesDraft.value.length + 1) * 2;
  const d = new Date();
  d.setDate(d.getDate() + weeksOut * 7);
  milestonesDraft.value = [
    ...milestonesDraft.value,
    { id: `ms-${Date.now()}-${milestonesDraft.value.length}`, label, due_date: d.toISOString().slice(0, 10), done: false },
  ];
  milestoneText.value = '';
};

const removeMilestoneDraft = (id) => {
  milestonesDraft.value = milestonesDraft.value.filter((m) => m.id !== id);
};

const submitNewGoal = () => {
  if (props.saving || !title.value.trim()) return;
  const startedOn = props.todayDate || new Date().toISOString().slice(0, 10);
  const payload = {
    title: title.value.trim().slice(0, 120),
    kind: kind.value,
    started_on: startedOn,
    target_date: targetDate.value,
    ramp_up: rampUp.value,
    linked_habit_ids: [...selectedHabitIds.value],
  };
  if (kind.value === 'numeric') {
    payload.from_value = Number(fromValue.value);
    payload.to_value = Number(toValue.value);
    payload.current_value = Number(fromValue.value);
    payload.unit = unit.value.trim().slice(0, 32);
  } else {
    payload.milestones = milestonesDraft.value.map((m) => ({
      id: m.id,
      label: m.label,
      due_date: m.due_date || null,
      done: false,
    }));
  }
  emit('create-goal', payload);
};

const canSubmitNew = computed(() => {
  if (!title.value.trim() || !targetDate.value) return false;
  if (kind.value === 'numeric') return Number.isFinite(Number(fromValue.value)) && Number.isFinite(Number(toValue.value)) && Number(fromValue.value) !== Number(toValue.value);
  return milestonesDraft.value.length >= 1;
});
</script>

<template>
  <section class="fg-card" :class="{ 'fg-card--readonly': readonly }" :aria-labelledby="titleId">
    <div class="fg-head">
      <div class="fg-head__title">
        <Target :size="17" aria-hidden="true" />
        <h3 :id="titleId">{{ goal ? goal.title : 'Main focus (optional)' }}</h3>
      </div>
      <span v-if="goal && pace" class="fg-status" :class="`fg-status--${pace.status}`">
        {{ pace.statusLabel }}
      </span>
      <span v-else-if="goal" class="fg-status fg-status--on_pace">Active</span>
    </div>

    <template v-if="goal">
      <p class="fg-meta mono-num">
        {{ goal.started_on }} → {{ goal.target_date }}
        <template v-if="goal.kind === 'numeric'">
          · {{ goal.current_value ?? goal.from_value }} / {{ goal.to_value }} {{ goal.unit || '' }}
        </template>
        <template v-if="lastReadingDate"> · Updated {{ lastReadingDate }}</template>
      </p>

      <div v-if="pace" class="fg-chart-wrap" aria-label="Main focus progress versus expected pace">
        <svg :viewBox="`0 0 ${pace.width} ${pace.height}`" class="fg-chart" role="img" :aria-label="`${pace.statusLabel}: ${pace.actualPercent}% actual versus ${pace.expectedPercent}% expected`">
          <path :d="pace.pacePath" class="fg-chart__pace" fill="none" stroke-width="2" stroke-dasharray="5 4" />
          <path :d="pace.actualPath" class="fg-chart__actual" fill="none" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
          <line :x1="pace.todayX" y1="8" :x2="pace.todayX" :y2="pace.height - 8" class="fg-chart__today" stroke-width="1" />
          <circle :cx="pace.lastActualX" :cy="pace.lastActualY" r="4.5" class="fg-chart__dot" />
        </svg>
        <div class="fg-chart__legend">
          <span>Dashed: expected pace ({{ pace.expectedPercent }}%)</span>
          <span>Solid: actual ({{ pace.actualPercent }}%)</span>
        </div>
      </div>

      <p v-if="linkedHabitNames.length" class="fg-linked">
        Linked habits: <strong>{{ linkedHabitNames.join(' · ') }}</strong>
      </p>

      <div v-if="goal.kind === 'milestone' && activeMilestones.length" class="fg-milestones">
        <p class="fg-subhead">Upcoming milestones</p>
        <ul class="fg-ms-list">
          <li v-for="ms in activeMilestones" :key="ms.id" class="fg-ms-row">
            <button
              v-if="!readonly"
              type="button"
              class="fg-ms-toggle"
              :disabled="saving"
              @click="emit('toggle-milestone', ms.id)"
            >
              <Flag :size="14" aria-hidden="true" />
              <span>{{ ms.label }}</span>
            </button>
            <span v-else class="fg-ms-label">{{ ms.label }}</span>
            <span v-if="ms.due_date" class="fg-ms-due mono-num" :class="{ 'is-overdue': ms.overdue }">
              {{ ms.due_date }}{{ ms.overdue ? ' (overdue)' : '' }}
            </span>
          </li>
        </ul>
      </div>

      <details v-if="stalled" class="fg-disclosure">
        <summary>
          <span>Focus looks flat — 5 optimizing questions</span>
          <ChevronDown :size="16" aria-hidden="true" />
        </summary>
        <ol class="fg-questions">
          <li v-for="q in FOCUS_OPTIMIZING_QUESTIONS" :key="q">{{ q }}</li>
        </ol>
      </details>

      <template v-if="!readonly">
        <form v-if="goal.kind === 'numeric'" class="fg-reading-form" @submit.prevent="submitReading">
          <label :for="readingInputId">Update current number</label>
          <div class="fg-reading-row">
            <input
              :id="readingInputId"
              v-model="newReadingValue"
              type="number"
              step="any"
              class="fg-input mono-num"
              :placeholder="String(goal.current_value ?? goal.from_value ?? '')"
              :disabled="saving"
            />
            <button type="submit" class="fg-btn fg-btn--primary" :disabled="saving || newReadingValue === ''">
              Save number
            </button>
          </div>
        </form>

        <div class="fg-actions">
          <button type="button" class="fg-btn fg-btn--primary" :disabled="saving" @click="emit('archive-goal', 'achieved')">
            <Check :size="15" aria-hidden="true" />
            <span>Mark achieved</span>
          </button>
          <button type="button" class="fg-btn" :disabled="saving" @click="emit('archive-goal', 'paused')">
            Pause
          </button>
          <button type="button" class="fg-btn" :disabled="saving" @click="emit('archive-goal', 'archived')">
            Archive
          </button>
          <button type="button" class="fg-btn" @click="emit('open-calendar-sync')">
            <Calendar :size="15" aria-hidden="true" />
            <span>Block weekly hour</span>
          </button>
        </div>
        <p class="fg-hint">Black &amp; Gray calendar tip: block your focus window before the week fills up.</p>
      </template>

      <p v-if="pace?.status === 'achieved' && !readonly" class="fg-graduation">
        You reached your target number. Mark achieved when you’re ready to celebrate and clear the slot for what’s next.
      </p>
    </template>

    <template v-else-if="!readonly">
      <p class="fg-meta">Pick strictly one Main focus at a time and connect 1–2 existing habits that move it.</p>

      <details class="fg-disclosure">
        <summary>
          <span>Need help choosing? (3 quick questions)</span>
          <ChevronDown :size="16" aria-hidden="true" />
        </summary>
        <div class="fg-helper-grid">
          <label>
            <span>What single change matters most right now?</span>
            <input v-model="qMostDifference" type="text" class="fg-input" placeholder="e.g. Finish thesis draft" />
          </label>
          <label>
            <span>How will you know it moved?</span>
            <input v-model="qCanMeasure" type="text" class="fg-input" placeholder="e.g. Chapters 1 to 4 written" />
          </label>
          <label>
            <span>Which 1–2 weekly habits drive it?</span>
            <input v-model="qWeeklyHabit" type="text" class="fg-input" placeholder="e.g. Morning writing block" />
          </label>
        </div>
      </details>

      <form class="fg-builder" @submit.prevent="submitNewGoal">
        <div class="fg-seg" role="group" aria-label="Main focus mode">
          <button type="button" class="fg-chip" :class="{ 'is-active': kind === 'numeric' }" :aria-pressed="kind === 'numeric'" @click="kind = 'numeric'">
            From X to Y by When
          </button>
          <button type="button" class="fg-chip" :class="{ 'is-active': kind === 'milestone' }" :aria-pressed="kind === 'milestone'" @click="kind = 'milestone'">
            Milestones
          </button>
        </div>

        <label class="fg-field">
          <span>Focus title</span>
          <input v-model="title" type="text" maxlength="120" class="fg-input" placeholder="e.g. Build steady running base" required />
        </label>

        <div v-if="kind === 'numeric'" class="fg-grid-3">
          <label class="fg-field">
            <span>From</span>
            <input v-model.number="fromValue" type="number" step="any" class="fg-input mono-num" />
          </label>
          <label class="fg-field">
            <span>To</span>
            <input v-model.number="toValue" type="number" step="any" class="fg-input mono-num" />
          </label>
          <label class="fg-field">
            <span>Unit</span>
            <input v-model="unit" type="text" maxlength="32" class="fg-input" placeholder="km, pages" />
          </label>
        </div>

        <div v-else class="fg-ms-builder">
          <div class="fg-reading-row">
            <input v-model="milestoneText" type="text" maxlength="120" class="fg-input" placeholder="Add milestone (2–6 weeks apart)" @keydown.enter.prevent="addMilestoneDraft" />
            <button type="button" class="fg-btn" :disabled="!milestoneText.trim() || milestonesDraft.length >= 6" @click="addMilestoneDraft">Add</button>
          </div>
          <ul v-if="milestonesDraft.length" class="fg-ms-list">
            <li v-for="ms in milestonesDraft" :key="ms.id" class="fg-ms-row">
              <span>{{ ms.label }}</span>
              <button type="button" class="fg-btn" @click="removeMilestoneDraft(ms.id)">Remove</button>
            </li>
          </ul>
        </div>

        <div class="fg-grid-2">
          <label class="fg-field">
            <span>Target date</span>
            <input v-model="targetDate" type="date" class="fg-input" required />
          </label>
          <label class="fg-check">
            <input v-model="rampUp" type="checkbox" />
            <span>3-week gentle ramp-up pace</span>
          </label>
        </div>

        <div v-if="activeHabits.length" class="fg-field">
          <span>Link up to 2 habits (optional)</span>
          <div class="fg-chips" role="group" aria-label="Link habits to main focus">
            <button
              v-for="h in activeHabits"
              :key="`fg-h-${h.id}`"
              type="button"
              class="fg-chip"
              :class="{ 'is-active': selectedHabitIds.includes(String(h.id)) }"
              :aria-pressed="selectedHabitIds.includes(String(h.id))"
              :disabled="!selectedHabitIds.includes(String(h.id)) && selectedHabitIds.length >= 2"
              @click="toggleLinkedHabit(h.id)"
            >
              {{ h.name }}
            </button>
          </div>
        </div>

        <button type="submit" class="fg-btn fg-btn--primary" :disabled="saving || !canSubmitNew">
          {{ saving ? 'Saving…' : 'Set Main focus' }}
        </button>
      </form>
    </template>

    <p v-if="errorMessage" class="fg-error" role="alert">{{ errorMessage }}</p>

    <details v-if="!readonly && history.length" class="fg-disclosure">
      <summary>
        <span>Past focuses ({{ history.length }})</span>
        <ChevronDown :size="16" aria-hidden="true" />
      </summary>
      <ul class="fg-ms-list">
        <li v-for="item in history" :key="item.id" class="fg-ms-row">
          <span>{{ item.title }}</span>
          <span class="fg-ms-due mono-num">{{ item.status }}</span>
        </li>
      </ul>
    </details>
  </section>
</template>

<style scoped>
.fg-card {
  display: grid;
  gap: 0.85rem;
  padding: 1.1rem;
  border: 1px solid var(--surface-border);
  border-radius: 18px;
  background: var(--surface-card);
  color: var(--text-primary);
}

.fg-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.fg-head__title {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.fg-head__title h3 {
  margin: 0;
  font-size: 1.05rem;
}

.fg-status {
  padding: 0.2rem 0.65rem;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 700;
  background: color-mix(in srgb, var(--accent) 30%, var(--surface-card));
  color: var(--text-primary);
}

.fg-status--behind {
  background: color-mix(in srgb, var(--phase-morning) 24%, var(--surface-card));
}

.fg-meta,
.fg-linked,
.fg-hint,
.fg-graduation {
  margin: 0;
  font-size: 0.86rem;
  color: var(--text-secondary);
  line-height: 1.45;
}

.fg-chart-wrap {
  display: grid;
  gap: 0.35rem;
}

.fg-chart {
  width: 100%;
  height: auto;
  border: 1px solid var(--surface-border);
  border-radius: 12px;
  background: var(--page-bg);
}

.fg-chart__pace {
  stroke: var(--text-secondary);
}

.fg-chart__actual {
  stroke: var(--semantic-success);
}

.fg-chart__today {
  stroke: var(--surface-border);
}

.fg-chart__dot {
  fill: var(--text-primary);
}

.fg-chart__legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.fg-builder,
.fg-ms-builder,
.fg-helper-grid,
.fg-reading-form {
  display: grid;
  gap: 0.65rem;
}

.fg-field {
  display: grid;
  gap: 0.3rem;
  font-size: 0.85rem;
  font-weight: 600;
}

.fg-input {
  min-height: 2.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid var(--surface-border);
  border-radius: 12px;
  background: var(--page-bg);
  color: var(--text-primary);
  font: inherit;
}

.fg-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.55rem;
}

.fg-grid-2 {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 0.65rem;
}

.fg-reading-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.5rem;
}

.fg-check {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2.75rem;
  font-size: 0.85rem;
}

.fg-seg,
.fg-chips,
.fg-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.fg-chip,
.fg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.35rem;
  min-height: 2.75rem;
  padding: 0.45rem 0.85rem;
  border: 1px solid var(--surface-border);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.fg-chip.is-active,
.fg-btn--primary {
  border-color: color-mix(in srgb, var(--semantic-success) 42%, var(--surface-border));
  background: var(--accent);
  color: var(--accent-ink);
}

.fg-disclosure {
  border-top: 1px solid var(--surface-border);
  padding-top: 0.55rem;
}

.fg-disclosure summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 2.75rem;
  cursor: pointer;
  font-weight: 600;
  font-size: 0.88rem;
}

.fg-questions {
  margin: 0.45rem 0 0;
  padding-left: 1.25rem;
  display: grid;
  gap: 0.35rem;
  font-size: 0.85rem;
  color: var(--text-secondary);
}

.fg-subhead {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--text-secondary);
}

.fg-ms-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  gap: 0.45rem;
}

.fg-ms-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}

.fg-ms-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 2.75rem;
  padding: 0.3rem 0.7rem;
  border: 1px solid var(--surface-border);
  border-radius: 12px;
  background: var(--page-bg);
  color: var(--text-primary);
  font: inherit;
  cursor: pointer;
}

.fg-ms-due {
  font-size: 0.8rem;
  color: var(--text-secondary);
}

.fg-ms-due.is-overdue {
  color: var(--text-primary);
  font-weight: 600;
}

.fg-error {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--text-primary);
}

.fg-card :is(button, input, summary):focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

@media (max-width: 600px) {
  .fg-grid-3,
  .fg-grid-2 {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .fg-chip,
  .fg-btn,
  .fg-ms-toggle {
    transition: none;
  }
}
</style>
