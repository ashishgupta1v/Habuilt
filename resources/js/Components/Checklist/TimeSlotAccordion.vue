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
      <span>
        <strong>{{ group.meta.label }}</strong>
        <small>{{ completedCount }} of {{ group.habits.length }} kept</small>
      </span>
      <ChevronDown :size="18" aria-hidden="true" />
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
.habit-slot { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem .7rem; justify-content: space-between; margin-top: .8rem; padding-top: .45rem; border-top: 1px solid #dce1d3; }
.habit-slot button { min-height: 44px; border: 0; background: transparent; color: #0c110d; font: inherit; text-align: left; cursor: pointer; }
.habit-slot__name { display: flex; flex: 1; align-items: center; gap: .6rem; min-width: 0; padding: .35rem 0; }
.habit-slot__name span { display: grid; align-items: center; gap: .12rem; }
.habit-slot__name strong { font-weight: 700; }
.habit-slot__name small { color: #50594b; }
.habit-slot__name[aria-expanded='true'] svg { transform: rotate(180deg); }
.habit-slot__keep { padding: .35rem .55rem; color: #354427; font-size: .8125rem; font-weight: 650; }
.habit-slot__keep:hover { text-decoration: underline; text-underline-offset: 3px; }
.habit-slot button:focus-visible { outline: 2px solid #435a1e; outline-offset: 2px; }
</style>
