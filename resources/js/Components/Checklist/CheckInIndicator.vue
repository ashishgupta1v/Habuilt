<script setup>
import { Check } from 'lucide-vue-next';

defineProps({
  kept: Boolean,
});
</script>

<template>
  <span class="check-in-indicator" :class="{ 'check-in-indicator--kept': kept }" aria-hidden="true">
    <Check v-if="kept" :size="17" :stroke-width="2.5" />
    <slot v-else />
  </span>
</template>

<style scoped>
.check-in-indicator {
  display: grid;
  flex: none;
  box-sizing: border-box;
  width: 1.65rem;
  height: 1.65rem;
  place-items: center;
  border: 1px solid #87927a;
  border-radius: 0.45rem;
  color: #344325;
  background: #fff;
}

.check-in-indicator--kept {
  border-color: #b4cc59;
  background: var(--accent, #d9f27a);
}
</style>
