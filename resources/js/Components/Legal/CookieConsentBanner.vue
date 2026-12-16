<script setup>
import { onMounted, ref } from 'vue';
import { DIAGNOSTICS_CONSENT_KEY, diagnosticsConsent } from '@/lib/diagnosticsConsent';

const props = defineProps({
  editable: { type: Boolean, default: false },
});
const visible = ref(props.editable);
const choice = ref(null);

onMounted(() => {
  choice.value = diagnosticsConsent();
  visible.value = props.editable || !choice.value;
});

function saveChoice(value) {
  try {
    localStorage.setItem(DIAGNOSTICS_CONSENT_KEY, value);
    choice.value = value;
    if (!props.editable) {
      visible.value = false;
    }
  } catch {
    choice.value = null;
  }
}
</script>

<template>
  <section
    v-if="visible"
    id="cookie-consent-banner"
    class="privacy-preferences"
    :class="{ 'privacy-preferences--compact': !editable }"
    :aria-labelledby="editable ? 'privacy-preferences-title' : undefined"
    :aria-label="!editable ? 'Privacy preferences' : undefined"
  >
    <div v-if="editable">
      <h2 id="privacy-preferences-title">Privacy preferences</h2>
      <p>Habuilt uses browser storage for sign-in and offline check-ins. You can also choose to send error reports.</p>
    </div>
    <p v-else class="privacy-preferences__summary">
      Essential storage for sign-in &amp; check-ins. Optional error reports?
      <a href="/privacy#cookie-consent-banner">Privacy</a>
    </p>

    <div class="privacy-preferences__controls">
      <div class="privacy-preferences__actions" role="group" aria-label="Error reporting preference">
        <button type="button" :aria-pressed="choice === 'essential'" @click="saveChoice('essential')">Essential only</button>
        <button type="button" :aria-pressed="choice === 'diagnostics'" @click="saveChoice('diagnostics')">Allow error reports</button>
      </div>
      <p v-if="editable && choice" role="status">{{ choice === 'diagnostics' ? 'Error reporting is on for this browser.' : 'Error reporting is off for this browser.' }}</p>
    </div>
  </section>
</template>

<style scoped>
.privacy-preferences {
  --pc-surface: color-mix(in srgb, var(--surface-card) 94%, var(--page-bg));
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
  margin-block: 0 24px;
  padding: 16px;
  border: 1px solid var(--surface-line);
  border-radius: 14px;
  background: var(--pc-surface);
  color: var(--text-primary);
}
.privacy-preferences--compact {
  gap: 8px 16px;
  margin-block: 0 12px;
  padding: 8px 16px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--surface-card) 80%, var(--page-bg));
}
.privacy-preferences h2 { margin: 0; font-size: 1rem; text-wrap: balance; }
.privacy-preferences p { margin: 4px 0 0; font-size: 0.875rem; color: var(--text-secondary); }
.privacy-preferences__summary {
  margin: 0 !important;
  flex: 1 1 280px;
  font-size: 0.82rem !important;
  line-height: 1.4;
}
.privacy-preferences--compact a {
  display: inline;
  margin-left: 8px;
  color: var(--text-primary);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.privacy-preferences__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.privacy-preferences button {
  min-height: 44px;
  padding: 8px 16px;
  align-self: stretch;
  border: 1px solid var(--surface-line);
  border-radius: 10px;
  background: var(--pc-surface);
  color: inherit;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 650;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.15s ease, transform 0.12s var(--spring-smooth);
}
.privacy-preferences--compact button {
  padding: 8px 12px;
  font-size: 0.8125rem;
  border-radius: 10px;
}
.privacy-preferences button:hover { background: var(--page-bg); }
.privacy-preferences button:active { transform: scale(0.98); }
.privacy-preferences button:disabled { background: var(--surface-wash); color: var(--text-secondary); opacity: 0.55; cursor: not-allowed; }
.privacy-preferences button[aria-pressed='true'] { background: var(--accent); border-color: var(--text-primary); }
.privacy-preferences :is(button, a):focus-visible { outline: 2px solid var(--semantic-success); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) {
  .privacy-preferences button { transition: none; transform: none; }
}
</style>
