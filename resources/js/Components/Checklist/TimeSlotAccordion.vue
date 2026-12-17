<script setup>
import { Briefcase, ChevronDown, Moon, Sparkles, Sunrise } from 'lucide-vue-next';

const props = defineProps({
  group: { type: Object, required: true },
  isCollapsed: Boolean,
  completedCount: { type: Number, default: 0 },
  disabled: Boolean,
  filtered: Boolean,
});

const emit = defineEmits(['toggle-collapse', 'batch-complete-slot']);

const SLOT_ICONS = {
  morning: Sunrise,
  work: Briefcase,
  midday: Briefcase,
  evening: Moon,
};

function slotIcon(slot) {
  return SLOT_ICONS[slot] || Sparkles;
}
</script>

<template>
  <div class="habit-slot" :class="`habit-slot--${group.slot}`">
    <button
      type="button"
      class="habit-slot__name"
      :aria-expanded="!isCollapsed"
      :aria-controls="'habit-slot-' + group.slot"
      @click="emit('toggle-collapse')"
    >
      <span class="habit-slot__icon" aria-hidden="true">
        <component :is="slotIcon(group.slot)" :size="15" />
      </span>
      <span class="habit-slot__copy">
        <strong>{{ group.meta.label }}</strong>
        <small v-if="group.meta.description">{{ group.meta.description }}</small>
        <small class="mono-num">{{ completedCount }}/{{ group.habits.length }} kept</small>
      </span>
      <ChevronDown class="habit-slot__chevron" :size="17" aria-hidden="true" />
    </button>
    <button
      v-if="!disabled && completedCount < group.habits.length"
      type="button"
      class="habit-slot__keep"
      :aria-label="filtered ? 'Mark matching habits kept in ' + group.meta.label : 'Mark remaining habits kept in ' + group.meta.label"
      @click="emit('batch-complete-slot', group)"
    >
      {{ filtered ? 'Keep matches' : 'Keep remaining' }}
    </button>
  </div>
</template>

<style scoped>
.habit-slot {
  --slot-accent: var(--phase-anytime);
  --slot-ink: var(--phase-anytime-ink);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-top: 20px;
  margin-bottom: 8px;
  padding-top: 12px;
  border-top: 1px solid color-mix(in srgb, var(--slot-accent) 20%, var(--surface-border));
}

.habit-slot--morning {
  --slot-accent: var(--phase-morning);
  --slot-ink: var(--phase-morning-ink);
}

.habit-slot--work,
.habit-slot--midday {
  --slot-accent: var(--phase-midday);
  --slot-ink: var(--phase-midday-ink);
}

.habit-slot--evening {
  --slot-accent: var(--phase-evening);
  --slot-ink: var(--phase-evening-ink);
}

.habit-slot:first-of-type {
  margin-top: 4px;
  padding-top: 4px;
  border-top: 0;
}

.habit-slot__name {
  display: inline-flex;
  flex: 1 1 auto;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 44px;
  padding: 4px 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: transform 0.12s var(--spring-smooth);
}

.habit-slot__name:active {
  transform: scale(0.985);
}

.habit-slot__icon {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--slot-accent) 16%, var(--surface-card));
  color: var(--slot-ink);
}

.habit-slot__copy {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
}

.habit-slot__name strong {
  font-size: 0.98rem;
  font-weight: 750;
  letter-spacing: -0.015em;
}

.habit-slot__name small {
  padding: 2px 8px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--slot-accent) 11%, var(--surface-card));
  color: var(--slot-ink);
  font-size: 0.78rem;
  font-weight: 650;
}

.habit-slot__chevron {
  color: var(--text-secondary);
  flex-shrink: 0;
  transition: transform 0.16s ease;
}

.habit-slot__name[aria-expanded='true'] .habit-slot__chevron {
  transform: rotate(180deg);
}

.habit-slot__keep {
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid color-mix(in srgb, var(--slot-accent) 32%, var(--surface-line));
  border-radius: 999px;
  background: color-mix(in srgb, var(--slot-accent) 8%, var(--surface-card));
  color: var(--slot-ink);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, transform 0.12s var(--spring-smooth);
}

.habit-slot__keep:hover {
  background: color-mix(in srgb, var(--slot-accent) 18%, var(--surface-card));
  border-color: color-mix(in srgb, var(--slot-accent) 55%, var(--surface-border));
}

.habit-slot__keep:active {
  transform: scale(0.96);
}

.habit-slot button:focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

@media (max-width: 639px) {
  .habit-slot {
    flex-wrap: nowrap;
    gap: 8px;
  }

  .habit-slot__copy {
    gap: 4px 8px;
  }

  .habit-slot__keep {
    flex-shrink: 0;
    padding: 0 12px;
    font-size: 0.78rem;
    white-space: nowrap;
  }
}

@media (prefers-reduced-motion: reduce) {
  .habit-slot__name,
  .habit-slot__chevron,
  .habit-slot__keep {
    transition: none;
  }
}
</style>
