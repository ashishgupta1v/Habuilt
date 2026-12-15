<script setup>
import { ChevronDown } from 'lucide-vue-next';

defineProps({
  group: { type: Object, required: true },
  isCollapsed: Boolean,
  completedCount: { type: Number, default: 0 },
  disabled: Boolean,
});

const emit = defineEmits(['toggle-collapse', 'batch-complete-slot']);
</script>

<template>
  <div class="habit-slot">
    <button
      type="button"
      class="habit-slot__name"
      :aria-expanded="!isCollapsed"
      :aria-controls="'habit-slot-' + group.slot"
      @click="emit('toggle-collapse')"
    >
      <span class="habit-slot__copy">
        <strong>{{ group.meta.label }}</strong>
        <small class="mono-num">{{ completedCount }}/{{ group.habits.length }} kept</small>
      </span>
      <ChevronDown class="habit-slot__chevron" :size="17" aria-hidden="true" />
    </button>
    <button
      v-if="!disabled && completedCount < group.habits.length"
      type="button"
      class="habit-slot__keep"
      :aria-label="'Mark remaining habits kept in ' + group.meta.label"
      @click="emit('batch-complete-slot', group)"
    >
      Keep remaining
    </button>
  </div>
</template>

<style scoped>
.habit-slot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin-top: 18px;
  margin-bottom: 6px;
  padding-top: 12px;
  border-top: 1px solid #e4e6dc;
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
  gap: 10px;
  min-width: 0;
  min-height: 44px;
  padding: 4px 0;
  border: 0;
  background: transparent;
  color: #0c110d;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.habit-slot__copy {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
}
.habit-slot__name strong {
  font-size: 0.98rem;
  font-weight: 750;
  letter-spacing: -0.015em;
}
.habit-slot__name small {
  color: #50594b;
  font-size: 0.8rem;
  font-weight: 600;
}
.habit-slot__chevron {
  color: #50594b;
  flex-shrink: 0;
  transition: transform 0.16s ease;
}
.habit-slot__name[aria-expanded='true'] .habit-slot__chevron {
  transform: rotate(180deg);
}
.habit-slot__keep {
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid #dce1d3;
  border-radius: 999px;
  background: #ffffff;
  color: #0c110d;
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 650;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease;
}
.habit-slot__keep:hover {
  background: #eaf1d8;
  border-color: #88a43b;
}
.habit-slot button:focus-visible {
  outline: 2px solid #435a1e;
  outline-offset: 2px;
}

@media (max-width: 639px) {
  .habit-slot {
    flex-wrap: nowrap;
    gap: 8px;
  }

  .habit-slot__copy {
    gap: 2px 6px;
  }

  .habit-slot__keep {
    flex-shrink: 0;
    padding: 0 11px;
    font-size: 0.78rem;
    white-space: nowrap;
  }
}
</style>
