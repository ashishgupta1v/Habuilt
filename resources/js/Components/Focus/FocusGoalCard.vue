<script setup>
import { computed, onUnmounted, ref, useId, watch } from 'vue';
import gsap from 'gsap';
import { Calendar, Check, ChevronDown, Flag, Target } from 'lucide-vue-next';
import { prefersReducedMotion } from '@/lib/calmMotion';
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
const scrubDotRef = ref(null);
const activeScrubIndex = ref(-1);
let quickX = null;
let quickY = null;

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
  width: 380,
  height: 152,
  padding: 20,
}));

const activeScrubPoint = computed(() => {
  const pts = pace.value?.actualPoints || [];
  if (!pts.length) return null;
  if (activeScrubIndex.value >= 0 && activeScrubIndex.value < pts.length) return pts[activeScrubIndex.value];
  return pts[pts.length - 1];
});

const scrubReadout = computed(() => {
  const pt = activeScrubPoint.value;
  if (!pt) return '';
  const unit = props.goal?.unit ? ` ${props.goal.unit}` : '';
  return `${pt.date}: ${pt.value}${unit} (${pt.pct}%)`;
});

function moveScrubDot(index) {
  const pts = pace.value?.actualPoints || [];
  const pt = pts[index];
  if (!pt) return;
  activeScrubIndex.value = index;
  const el = scrubDotRef.value;
  if (!el) return;
  if (prefersReducedMotion()) {
    el.setAttribute('cx', String(pt.x));
    el.setAttribute('cy', String(pt.y));
    return;
  }
  if (!quickX || !quickY) {
    quickX = gsap.quickTo(el, 'attr:cx', { duration: 0.22, ease: 'power3.out' });
    quickY = gsap.quickTo(el, 'attr:cy', { duration: 0.22, ease: 'power3.out' });
  }
  quickX(pt.x);
  quickY(pt.y);
}

function handleChartKeydown(event) {
  const pts = pace.value?.actualPoints || [];
  if (pts.length <= 1) return;
  const current = activeScrubIndex.value >= 0 ? activeScrubIndex.value : pts.length - 1;
  if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
    event.preventDefault();
    moveScrubDot(Math.min(pts.length - 1, current + 1));
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
    event.preventDefault();
    moveScrubDot(Math.max(0, current - 1));
  } else if (event.key === 'Home') {
    event.preventDefault();
    moveScrubDot(0);
  } else if (event.key === 'End') {
    event.preventDefault();
    moveScrubDot(pts.length - 1);
  }
}

watch(pace, () => {
  activeScrubIndex.value = -1;
  quickX = null;
  quickY = null;
});

onUnmounted(() => {
  quickX = null;
  quickY = null;
});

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
        <Target :size="17" class="fg-head__icon" aria-hidden="true" />
        <h3 :id="titleId">{{ goal ? goal.title : 'Main focus (optional)' }}</h3>
      </div>
      <span v-if="goal && pace" class="fg-status" :class="`fg-status--${pace.status}`">
        {{ pace.statusLabel }}
      </span>
      <span v-else-if="goal" class="fg-status fg-status--on_pace">Active</span>
    </div>

    <template v-if="goal">
      <p class="fg-meta mono-num">
        <span>{{ goal.started_on }} to {{ goal.target_date }}</span>
        <span v-if="goal.kind === 'numeric'">{{ goal.current_value ?? goal.from_value }} / {{ goal.to_value }} {{ goal.unit || '' }}</span>
        <span v-if="lastReadingDate">Updated {{ lastReadingDate }}</span>
      </p>

      <div v-if="pace" class="fg-chart-wrap" aria-label="Main focus progress versus expected pace">
        <svg
          :viewBox="`0 0 ${pace.width} ${pace.height}`"
          class="fg-chart"
          role="img"
          tabindex="0"
          :aria-label="`${pace.statusLabel}: ${pace.actualPercent}% actual versus ${pace.expectedPercent}% expected`"
          @keydown="handleChartKeydown"
          @mouseleave="activeScrubIndex = -1; moveScrubDot((pace.actualPoints?.length || 1) - 1)"
        >
          <!-- Horizontal hairline gridlines -->
          <g v-for="gl in pace.gridLines" :key="gl.label">
            <line :x1="pace.padding" :y1="gl.y" :x2="pace.width - pace.padding" :y2="gl.y" class="fg-chart__grid" />
          </g>

          <!-- Shaded 3-week ramp-up area -->
          <path v-if="pace.rampAreaPath" :d="pace.rampAreaPath" class="fg-chart__ramp" />

          <!-- Expected pace & actual paths -->
          <path :d="pace.pacePath" class="fg-chart__pace" fill="none" stroke-width="1.75" stroke-dasharray="5 4" />
          <path :d="pace.actualPath" class="fg-chart__actual" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />

          <!-- Today vertical guide -->
          <line :x1="pace.todayX" :y1="pace.padding - 4" :x2="pace.todayX" :y2="pace.height - pace.padding" class="fg-chart__today" stroke-width="1" />
          <text :x="pace.todayX" :y="pace.padding - 8" text-anchor="middle" class="fg-chart__tag">Today</text>

          <!-- Direct start & target date labels -->
          <text :x="pace.padding" :y="pace.height - 5" text-anchor="start" class="fg-chart__tag">{{ pace.startedOn }}</text>
          <text :x="pace.width - pace.padding" :y="pace.height - 5" text-anchor="end" class="fg-chart__tag">{{ pace.targetDate }}</text>

          <!-- Milestone diamonds -->
          <rect
            v-for="ms in pace.milestonePoints"
            :key="`ms-d-${ms.id}`"
            :x="ms.x - 4"
            :y="ms.y - 4"
            width="8"
            height="8"
            :transform="`rotate(45 ${ms.x} ${ms.y})`"
            class="fg-chart__milestone"
            :class="{ 'is-done': ms.done, 'is-overdue': ms.overdue }"
          />

          <!-- Hit targets for pointer scrubber -->
          <circle
            v-for="(pt, idx) in pace.actualPoints"
            :key="`pt-hit-${pt.date}-${idx}`"
            :cx="pt.x"
            :cy="pt.y"
            r="12"
            fill="transparent"
            class="fg-chart__hit"
            @mouseenter="moveScrubDot(idx)"
            @click="moveScrubDot(idx)"
          />

          <!-- Animated quickTo scrubber dot -->
          <circle
            ref="scrubDotRef"
            :cx="pace.lastActualX"
            :cy="pace.lastActualY"
            r="5"
            class="fg-chart__dot"
          />
        </svg>
        <div class="fg-chart__legend">
          <span>Dashed: expected ({{ pace.expectedPercent }}%)</span>
          <span class="fg-chart__readout mono-num" aria-live="polite">{{ scrubReadout }}</span>
          <span>Solid: actual ({{ pace.actualPercent }}%)</span>
        </div>
      </div>

      <p v-if="linkedHabitNames.length" class="fg-linked">
        Linked habits: <strong>{{ linkedHabitNames.join(', ') }}</strong>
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
        <p class="fg-hint">Block your focus window on your calendar before the week fills up.</p>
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
            <input v-model="targetDate" type="date" class="fg-input mono-num" required />
          </label>
          <label class="fg-check">
            <span class="fg-check__box">
              <input v-model="rampUp" type="checkbox" />
              <Check v-if="rampUp" :size="13" class="fg-check__tick" aria-hidden="true" />
            </span>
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
  gap: 0.9rem;
  padding: clamp(1.1rem, 2.8vw, 1.5rem);
  border: 1px solid var(--hairline);
  border-radius: var(--radius-card);
  background: var(--surface-1);
  color: var(--ink-1);
}

.fg-card--readonly {
  padding: 0.9rem 0 0;
  border: 0;
  border-top: 1px solid var(--hairline);
  border-radius: 0;
  background: transparent;
}

.fg-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.fg-head__title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.fg-head__icon {
  color: var(--accent-olive);
  flex-shrink: 0;
}

.fg-head__title h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.0625rem;
  font-weight: 650;
  letter-spacing: -0.02em;
  color: var(--ink-1);
}

.fg-status {
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 650;
  background: var(--surface-2);
  color: var(--ink-1);
  border: 1px solid var(--hairline);
}

.fg-status--ahead,
.fg-status--achieved {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
  color: var(--accent-ink);
}

.fg-status--behind {
  border-color: var(--danger-border);
  background: var(--danger-light);
  color: var(--ink-1);
}

.fg-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin: 0;
  font-family: var(--font-mono);
  font-size: 0.8rem;
  color: var(--ink-3);
}

.fg-linked,
.fg-hint,
.fg-graduation {
  margin: 0;
  font-size: 0.84rem;
  color: var(--ink-2);
  line-height: 1.45;
}

.fg-chart-wrap {
  display: grid;
  gap: 6px;
}

.fg-chart {
  width: 100%;
  height: auto;
  border-top: 1px solid var(--hairline);
  border-bottom: 1px solid var(--hairline);
  background: transparent;
}

.fg-chart__grid {
  stroke: var(--hairline);
  stroke-width: 1;
}

.fg-chart__ramp {
  fill: color-mix(in srgb, var(--accent-olive) 14%, transparent);
}

.fg-chart__pace {
  stroke: var(--ink-3);
}

.fg-chart__actual {
  stroke: var(--accent-olive);
}

.fg-chart__today {
  stroke: var(--hairline-strong);
  stroke-dasharray: 2 3;
}

.fg-chart__tag {
  fill: var(--ink-3);
  font-family: var(--font-mono);
  font-size: 9.5px;
  font-weight: 500;
}

.fg-chart__milestone {
  fill: var(--surface-1);
  stroke: var(--accent-olive);
  stroke-width: 1.5;
}

.fg-chart__milestone.is-done {
  fill: var(--accent-lime);
  stroke: var(--accent-ink);
}

.fg-chart__milestone.is-overdue {
  stroke: var(--danger);
}

.fg-chart__hit {
  cursor: pointer;
}

.fg-chart__dot {
  fill: var(--accent-lime);
  stroke: var(--accent-ink);
  stroke-width: 2;
  pointer-events: none;
}

.fg-chart__legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
  font-size: 0.78rem;
  color: var(--ink-3);
}

.fg-chart__readout {
  font-family: var(--font-mono);
  color: var(--ink-1);
  font-weight: 600;
}

.fg-builder,
.fg-ms-builder,
.fg-helper-grid,
.fg-reading-form {
  display: grid;
  gap: 10px;
}

.fg-field {
  display: grid;
  gap: 6px;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-1);
}

.fg-input {
  width: 100%;
  box-sizing: border-box;
  min-height: 44px;
  padding: 8px 12px;
  border: 1px solid var(--hairline-strong);
  border-radius: var(--radius-row);
  background: var(--canvas);
  color: var(--ink-1);
  font: inherit;
}

.fg-input.mono-num {
  font-family: var(--font-mono);
}

.fg-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.fg-grid-2 {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: end;
  gap: 10px;
}

.fg-reading-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
}

.fg-check {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  font-size: 0.85rem;
  color: var(--ink-1);
  cursor: pointer;
}

.fg-check__box {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex-shrink: 0;
}

.fg-check__box input[type='checkbox'] {
  appearance: none;
  width: 20px;
  height: 20px;
  margin: 0;
  border: 1.5px solid var(--hairline-strong);
  border-radius: 6px;
  background: var(--canvas);
  cursor: pointer;
}

.fg-check__box input[type='checkbox']:checked {
  background: var(--accent-lime);
  border-color: var(--accent-olive-border);
}

.fg-check__tick {
  position: absolute;
  color: var(--accent-ink);
  pointer-events: none;
}

.fg-seg,
.fg-chips,
.fg-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.fg-chip,
.fg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--hairline-strong);
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--ink-1);
  font: inherit;
  font-size: 0.84rem;
  font-weight: 600;
  cursor: pointer;
}

.fg-chip.is-active,
.fg-btn--primary {
  border-color: var(--accent-olive-border);
  background: var(--accent-lime);
  color: var(--accent-ink);
  font-weight: 650;
}

.fg-btn:disabled,
.fg-chip:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.fg-disclosure {
  border-top: 1px solid var(--hairline);
  padding-top: 4px;
}

.fg-disclosure summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  cursor: pointer;
  font-weight: 600;
  font-size: 0.88rem;
  color: var(--ink-1);
}

.fg-questions {
  margin: 8px 0 0;
  padding-left: 1.25rem;
  display: grid;
  gap: 6px;
  font-size: 0.84rem;
  color: var(--ink-2);
}

.fg-subhead {
  margin: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-3);
}

.fg-ms-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.fg-ms-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 0;
  border-top: 1px solid var(--hairline);
}

.fg-ms-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid var(--hairline-strong);
  border-radius: var(--radius-row);
  background: var(--surface-2);
  color: var(--ink-1);
  font: inherit;
  cursor: pointer;
}

.fg-ms-due {
  font-family: var(--font-mono);
  font-size: 0.78rem;
  color: var(--ink-3);
}

.fg-ms-due.is-overdue {
  color: var(--danger);
  font-weight: 600;
}

.fg-error {
  margin: 0;
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--danger);
}

.fg-card :is(button, input, summary, .fg-chart):focus-visible {
  outline: 2px solid var(--ink-1);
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
