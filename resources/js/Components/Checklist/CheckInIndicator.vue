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
  --ci-tint: var(--row-accent, var(--semantic-success));
  --ci-surface: color-mix(in srgb, var(--ci-tint) 8%, var(--surface-card));
  --ci-border: color-mix(in srgb, var(--ci-tint) 52%, var(--text-primary));
  --ci-ink: var(--text-primary);
  --ci-kept-surface: color-mix(in srgb, var(--accent) 82%, var(--ci-tint));
  --ci-kept-border: color-mix(in srgb, var(--ci-tint) 42%, var(--text-primary));
  display: grid;
  flex: none;
  box-sizing: border-box;
  width: 1.7rem;
  height: 1.7rem;
  place-items: center;
  border: 1.75px solid var(--ci-border);
  border-radius: 0.52rem;
  color: var(--ci-ink);
  background: var(--ci-surface);
  transition: background-color 150ms ease-out, border-color 150ms ease-out, transform 150ms var(--spring-smooth);
}

.check-in-indicator--kept {
  border-color: var(--ci-kept-border);
  background: var(--ci-kept-surface);
  animation: check-in-pop 280ms cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes check-in-pop {
  0% {
    transform: scale(0.78);
  }
  55% {
    transform: scale(1.12);
  }
  100% {
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .check-in-indicator {
    transition: none;
  }

  .check-in-indicator--kept {
    animation: none;
  }
}
</style>
