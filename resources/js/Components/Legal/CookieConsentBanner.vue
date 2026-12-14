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
  } catch {
    choice.value = null;
  }
}
</script>

<template>
  <section v-if="visible" id="cookie-consent-banner" class="privacy-preferences" aria-labelledby="privacy-preferences-title">
    <div>
      <h2 id="privacy-preferences-title">Privacy preferences</h2>
      <p>Habuilt uses browser storage for sign-in and offline check-ins. You can also choose to send error reports.</p>
      <a v-if="!editable" href="/privacy#cookie-consent-banner">Privacy details</a>
    </div>
    <div class="privacy-preferences__controls">
      <div class="privacy-preferences__actions" role="group" aria-label="Error reporting preference">
        <button type="button" :aria-pressed="choice === 'essential'" @click="saveChoice('essential')">Essential only</button>
        <button type="button" :aria-pressed="choice === 'diagnostics'" @click="saveChoice('diagnostics')">Allow error reports</button>
      </div>
      <p v-if="choice" role="status">{{ choice === 'diagnostics' ? 'Error reporting is on for this browser.' : 'Error reporting is off for this browser.' }}</p>
    </div>
  </section>
</template>

<style scoped>
.privacy-preferences {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 24px;
  margin-block: 0 24px;
  padding: 14px 16px;
  border: 1px solid #dce1d3;
  border-radius: 14px;
  background: #fff;
  color: #24291d;
}
.privacy-preferences h2 { margin: 0; font-size: 1rem; }
.privacy-preferences p { margin: 4px 0 0; font-size: 0.875rem; color: #414b3d; }
.privacy-preferences a { display: inline-flex; min-height: 44px; align-items: center; color: inherit; text-decoration: underline; }
.privacy-preferences__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.privacy-preferences button {
  min-height: 44px;
  padding: 8px 14px;
  align-self: stretch;
  border: 1px solid #657056;
  border-radius: 10px;
  background: #fff;
  color: inherit;
  font: inherit;
  font-size: 0.875rem;
  font-weight: 650;
}
.privacy-preferences button:hover { background: #f7f8f2; }
.privacy-preferences button[aria-pressed='true'] { background: #d9f27a; }
.privacy-preferences :is(button, a):focus-visible { outline: 2px solid #435a1e; outline-offset: 2px; }
</style>
