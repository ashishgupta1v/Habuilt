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
  --ci-surface: color-mix(in srgb, var(--surface-card) 72%, var(--page-bg));
  --ci-border: color-mix(in srgb, var(--text-primary) 34%, var(--page-bg));
  --ci-ink: var(--text-primary);
  --ci-kept-surface: var(--accent);
  --ci-kept-border: color-mix(in srgb, var(--text-primary) 30%, var(--accent));
  display: grid;
  flex: none;
  box-sizing: border-box;
  width: 1.65rem;
  height: 1.65rem;
  place-items: center;
  border: 1.5px solid var(--ci-border);
  border-radius: 0.48rem;
  color: var(--ci-ink);
  background: var(--ci-surface);
  transition: background-color 140ms ease-out, border-color 140ms ease-out, transform 140ms ease-out;
}

.check-in-indicator--kept {
  border-color: var(--ci-kept-border);
  background: var(--ci-kept-surface);
}

@media (prefers-reduced-motion: reduce) {
  .check-in-indicator {
    transition: none;
  }
}
</style>
