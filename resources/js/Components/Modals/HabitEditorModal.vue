<script setup>
import { onMounted, ref } from 'vue';
import { ArrowDown, ArrowUp } from 'lucide-vue-next';

defineProps({
  habitsDraft: { type: Array, default: () => [] },
  saving: Boolean,
  changed: Boolean,
  recovering: Boolean,
  starterHabits: { type: Array, default: () => [] },
  showStarterOptions: Boolean,
});

const emit = defineEmits(['move-draft-habit', 'toggle-archive', 'add-starters', 'replace-with-starters', 'open-calendar-sync', 'open-routine-share', 'cancel', 'save']);
const heading = ref(null);
const confirmReplace = ref(false);
onMounted(() => heading.value?.focus());
</script>

<template>
  <section class="manage-list" aria-labelledby="manage-list-heading">
    <h1 id="manage-list-heading" ref="heading" tabindex="-1">Manage list</h1>
    <p v-if="recovering">Review your draft against the current list before saving.</p>
    <p v-else>Reorder or archive habits. Changes apply when you save.</p>

    <ul class="manage-list__rows">
      <li v-for="(habit, index) in habitsDraft" :key="habit.id" class="manage-list__row">
        <div class="manage-list__name">
          <strong>{{ habit.name }}</strong>
          <small v-if="habit.archived">Archived</small>
        </div>
        <div class="manage-list__actions">
          <button type="button" class="btn btn--ghost" :aria-label="`Move ${habit.name} up`"
            :disabled="saving || index === 0" @click="emit('move-draft-habit', index, index - 1)">
            <ArrowUp class="icon-sm" aria-hidden="true" />
          </button>
          <button type="button" class="btn btn--ghost" :aria-label="`Move ${habit.name} down`"
            :disabled="saving || index === habitsDraft.length - 1" @click="emit('move-draft-habit', index, index + 1)">
            <ArrowDown class="icon-sm" aria-hidden="true" />
          </button>
          <button type="button" class="btn btn--ghost manage-list__archive" :aria-label="`${habit.archived ? 'Restore' : 'Archive'} ${habit.name}`"
            :disabled="saving" @click="emit('toggle-archive', habit)">
            {{ habit.archived ? 'Restore' : 'Archive' }}
          </button>
        </div>
      </li>
    </ul>
    <p v-if="habitsDraft.length === 0">Your draft list is empty.</p>

    <details class="manage-list__starters" :open="showStarterOptions || undefined">
      <summary>Starter habits</summary>
      <div class="manage-list__actions">
        <button type="button" class="btn btn--secondary" :disabled="saving || !starterHabits.length" @click="emit('add-starters')">
          Add starter habits
        </button>
        <button v-if="habitsDraft.length && !confirmReplace" type="button" class="btn btn--ghost" :disabled="saving" @click="confirmReplace = true">
          Replace list
        </button>
      </div>
      <details v-if="starterHabits.length && !confirmReplace" class="manage-list__individual">
        <summary>Choose individual starter habits</summary>
        <ul class="manage-list__rows">
          <li v-for="habit in starterHabits" :key="habit.id">
            <button type="button" class="btn btn--ghost" :disabled="saving" @click="emit('add-starters', habit.id)">
              Add {{ habit.name }}
            </button>
          </li>
        </ul>
      </details>
      <div v-if="confirmReplace">
        <p>Saving this replacement removes your current habits from the list. Past check-ins and earned points stay in your account.</p>
        <div class="manage-list__actions">
          <button type="button" class="btn btn--secondary" :disabled="saving" @click="confirmReplace = false">Keep list</button>
          <button type="button" class="btn btn--secondary" :disabled="saving"
            @click="emit('replace-with-starters'); confirmReplace = false">Replace draft with starters</button>
        </div>
      </div>
    </details>

    <footer class="manage-list__actions manage-list__footer">
      <button type="button" class="btn btn--secondary" :disabled="saving" @click="emit('open-calendar-sync')">Calendar (.ics)</button>
      <button type="button" class="btn btn--secondary" :disabled="saving" @click="emit('open-routine-share')">Share &amp; print</button>
      <button type="button" class="btn btn--secondary" :disabled="saving" @click="emit('cancel')">Cancel</button>
      <button type="button" class="btn btn--primary-action" :disabled="saving || confirmReplace || (!changed && !recovering)" @click="emit('save')">
        {{ saving ? 'Saving…' : 'Save list' }}
      </button>
    </footer>
  </section>
</template>

<style scoped>
.manage-list { display: grid; gap: 12px; max-width: 46rem; margin: 0 auto; }
.manage-list h1 {
  margin: 0;
  font: 800 clamp(1.85rem, 6vw, 2.65rem)/1.1 var(--font-display, Urbanist, sans-serif);
  letter-spacing: -.035em;
}
.manage-list p { margin: 0; }
.manage-list p { color: #50594b; }
.manage-list__rows { padding: 0; margin: 0; list-style: none; }
.manage-list__row { display: flex; align-items: center; gap: 4px 12px; padding: 6px 0; border-bottom: 1px solid #e0e4d7; }
.manage-list__name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.manage-list__name small { display: block; color: #50594b; }
.manage-list__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.manage-list__actions .btn { min-width: 44px; min-height: 44px; margin: 0; }
.manage-list__row .manage-list__actions { flex: none; gap: 2px; }
.manage-list__actions .manage-list__archive { min-width: 72px; padding-inline: 8px; }
.manage-list__starters summary { display: list-item; align-content: center; min-height: 44px; cursor: pointer; }
.manage-list__starters p { margin-block: 8px; }
.manage-list__individual button { min-height: 44px; text-align: left; }
.manage-list__footer {
  position: sticky;
  z-index: 1;
  bottom: 0;
  justify-content: flex-end;
  padding-block: 8px;
  border-top: 1px solid #e0e4d7;
  background: #f6f7ef;
}
.manage-list :is(button, summary) { scroll-margin-block-end: 70px; }
@media (max-width: 767px) {
  .manage-list__footer { bottom: calc(var(--calm-tab-offset) - 5px); }
  .manage-list :is(button, summary) { scroll-margin-block-end: calc(65px + var(--calm-tab-offset)); }
}
</style>
