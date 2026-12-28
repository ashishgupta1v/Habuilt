<script setup>
defineProps({
  kept: Boolean,
});
</script>

<template>
  <span class="check-in-indicator" :class="{ 'check-in-indicator--kept': kept }" aria-hidden="true">
    <svg
      v-if="kept"
      class="check-in-indicator__tick"
      viewBox="0 0 20 20"
      fill="none"
      width="16"
      height="16"
    >
      <path
        d="M4.5 10.5L8.2 14.2L15.5 6.3"
        stroke="currentColor"
        stroke-width="2.4"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    <slot v-else />
  </span>
</template>

<style scoped>
.check-in-indicator {
  --ci-tint: var(--row-accent, var(--semantic-success));
  display: grid;
  flex: none;
  box-sizing: border-box;
  width: 1.625rem;
  height: 1.625rem;
  place-items: center;
  border: 1.5px solid var(--hairline-strong);
  border-radius: 0.5rem;
  color: var(--ink-1);
  background: var(--surface-1);
  transition: background-color 150ms ease-out, border-color 150ms ease-out, transform 160ms var(--spring-smooth);
}

.check-in-indicator--kept {
  border-color: color-mix(in srgb, var(--accent-olive) 48%, var(--accent));
  background: var(--accent);
  color: var(--accent-ink);
  animation: check-in-pop 260ms cubic-bezier(0.16, 1, 0.3, 1);
}

.check-in-indicator__tick path {
  stroke-dasharray: 22;
  stroke-dashoffset: 0;
  animation: check-in-draw 240ms cubic-bezier(0.16, 1, 0.3, 1) backwards;
}

@keyframes check-in-pop {
  0% {
    transform: scale(0.84);
  }
  58% {
    transform: scale(1.08);
  }
  100% {
    transform: scale(1);
  }
}

@keyframes check-in-draw {
  from {
    stroke-dashoffset: 22;
  }
  to {
    stroke-dashoffset: 0;
  }
}

@media (prefers-reduced-motion: reduce) {
  .check-in-indicator,
  .check-in-indicator--kept,
  .check-in-indicator__tick path {
    transition: none;
    animation: none;
  }
}
</style>
