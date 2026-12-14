<script setup>
import { ref, computed } from 'vue';
import { Copy, MessageSquare } from 'lucide-vue-next';

const props = defineProps({
  weeklyReview: { type: Object, required: true },
  saveMessage: { type: String, default: '' },
  saveError: Boolean,
  saveDisabled: Boolean,
  title: { type: String, default: '' },
  shareText: { type: String, default: '' },
  completedSlots: { type: Number, default: 0 },
  missedSlots: { type: Number, default: 0 },
  streakDays: { type: Number, default: 0 },
});

const emit = defineEmits([
  'save-review',
  'toast',
]);

const copiedDebrief = ref(false);

const reviewTitle = computed(() => (props.title && props.title.trim()) || 'This week');

const totalSlots = computed(() => props.completedSlots + props.missedSlots);

const reviewSummaryText = () => {
  if (props.shareText && props.shareText.trim()) return props.shareText.trim();
  return `${reviewTitle.value}\nCompleted: ${props.completedSlots}\nMissed: ${props.missedSlots}\nStreak: ${props.streakDays} days`;
};

const shareDebriefToWhatsApp = () => {
  const text = reviewSummaryText();
  const url = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  emit('toast', 'Opening WhatsApp with your week summary...');
};

const copyWhatsAppDebrief = async () => {
  const text = reviewSummaryText();
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else if (typeof document !== 'undefined') {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    copiedDebrief.value = true;
    setTimeout(() => { copiedDebrief.value = false; }, 2500);
    emit('toast', 'Week summary copied.');
  } catch (err) {
    emit('toast', 'Failed to copy to clipboard.');
  }
};
</script>

<template>
  <div class="week-review">
    <section class="week-summary" aria-labelledby="week-summary-title">
      <div class="week-review__title">
        <h2 id="week-summary-title">{{ reviewTitle }}</h2>
        <span v-if="streakDays > 0">{{ streakDays }} day streak</span>
      </div>
      <template v-if="totalSlots > 0">
        <div
          class="week-summary__bar"
          role="img"
          :aria-label="completedSlots + ' kept and ' + missedSlots + ' missed out of ' + totalSlots + ' scheduled habits'"
        >
          <span v-if="completedSlots" class="week-summary__kept" :style="{ flexGrow: completedSlots }"></span>
          <span v-if="missedSlots" class="week-summary__missed" :style="{ flexGrow: missedSlots }"></span>
        </div>
        <dl class="week-summary__counts">
          <div><dt>Kept</dt><dd>{{ completedSlots }}</dd></div>
          <div><dt>Missed</dt><dd>{{ missedSlots }}</dd></div>
        </dl>
      </template>
      <p v-else class="week-review__muted">No scheduled habits to review yet.</p>
    </section>

    <section class="week-review__section" aria-labelledby="week-notes-title">
      <h2 id="week-notes-title">Private notes</h2>
      <p class="week-review__muted">Use what you noticed to plan next week.</p>
      <div class="week-review__notes">
        <label><span>What went well?</span><textarea v-model="weeklyReview.reflections.wins" rows="3" :readonly="saveDisabled"></textarea></label>
        <label><span>What got in the way?</span><textarea v-model="weeklyReview.reflections.misses" rows="3" :readonly="saveDisabled"></textarea></label>
        <label><span>How did the week feel?</span><textarea v-model="weeklyReview.reflections.healthCheck" rows="3" :readonly="saveDisabled"></textarea></label>
        <label><span>What will you try next week?</span><textarea v-model="weeklyReview.reflections.nextWeekFocus" rows="3" :readonly="saveDisabled"></textarea></label>
      </div>
      <details v-if="weeklyReview.checks?.length" class="week-review__disclosure">
        <summary>Reflection checklist</summary>
        <ul class="week-review__checklist">
          <li v-for="(check, index) in weeklyReview.checks" :key="index">
            <label><input v-model="check.done" type="checkbox" :disabled="saveDisabled"> {{ check.text }}</label>
          </li>
        </ul>
      </details>
      <div class="week-review__actions">
        <button type="button" class="week-review__button week-review__button--primary" :disabled="saveDisabled" @click="emit('save-review')">Save notes</button>
        <span v-if="saveMessage" :role="saveError ? 'alert' : 'status'" class="week-review__muted">{{ saveMessage }}</span>
      </div>
    </section>

    <details class="week-review__disclosure">
      <summary>Share weekly summary</summary>
      <p class="week-review__share-text">{{ reviewSummaryText() }}</p>
      <div class="week-review__actions">
        <button type="button" id="sunday-copy-whatsapp-btn" class="week-review__button" @click="copyWhatsAppDebrief">
          <Copy :size="16" aria-hidden="true" /> {{ copiedDebrief ? 'Copied' : 'Copy summary' }}
        </button>
        <button type="button" id="sunday-share-whatsapp-btn" class="week-review__button" @click="shareDebriefToWhatsApp">
          <MessageSquare :size="16" aria-hidden="true" /> Share to WhatsApp
        </button>
      </div>
    </details>
  </div>
</template>

<style scoped>
.week-review { --week-muted: #50594b; --week-line: #dadfd1; color: #0c110d; }
.week-summary { padding: clamp(1.15rem, 4vw, 2rem); border: 1px solid #d5dec3; border-radius: 18px; background: #edf2e4; }
.week-review h2 { margin: 0; font: 750 clamp(1.35rem, 4vw, 1.7rem)/1.15 var(--font-display, Urbanist, sans-serif); letter-spacing: -.025em; }
.week-review__title { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .45rem 1rem; }
.week-review__title span { color: var(--week-muted); font-size: .875rem; font-weight: 650; }
.week-summary__bar { display: flex; gap: 4px; height: 15px; margin-top: 1.3rem; }
.week-summary__bar span { flex-basis: 0; border-radius: 4px; }
.week-summary__kept { background: #607630; }
.week-summary__missed { background: #adb49f; }
.week-summary__counts { display: flex; gap: 2.4rem; margin: 1rem 0 0; }
.week-summary__counts div { display: grid; gap: .12rem; }
.week-summary__counts dt, .week-review__muted { color: var(--week-muted); font-size: .875rem; }
.week-summary__counts dd { margin: 0; font-variant-numeric: tabular-nums; font-size: 1.6rem; font-weight: 750; line-height: 1; }
.week-review__section { margin-top: 2rem; }
.week-review__muted { margin: .25rem 0 0; }
.week-review__notes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .85rem 1rem; margin-top: 1rem; }
.week-review__notes label { display: grid; gap: .4rem; font-weight: 650; font-size: .875rem; }
.week-review__notes textarea {
  box-sizing: border-box; width: 100%; min-height: 5rem; border: 1px solid var(--week-line);
  border-radius: 12px; padding: .75rem; color: inherit; background: #fff;
  font: 400 1rem/1.5 var(--font-base, Inter, sans-serif); resize: vertical;
}
.week-review__actions { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; margin-top: .85rem; }
.week-review__button {
  display: inline-flex; align-items: center; gap: .45rem; min-height: 44px; border: 1px solid var(--week-line);
  border-radius: 10px; padding: .55rem .85rem; background: #fff; color: inherit; font: inherit;
  font-size: .875rem; font-weight: 650; cursor: pointer;
}
.week-review__button--primary { background: #d9f27a; border-color: #b5cb65; }
.week-review__button:hover { border-color: #65744d; }
.week-review__disclosure { margin-top: 1.4rem; border-top: 1px solid var(--week-line); }
.week-review__disclosure + .week-review__disclosure { margin-top: 0; }
.week-review__disclosure summary { padding: .8rem 0; min-height: 44px; color: #354427; font-weight: 650; cursor: pointer; }
.week-review__share-text { white-space: pre-line; margin: 0; color: var(--week-muted); }
.week-review__checklist { list-style: none; margin: 0; padding: 0; }
.week-review__checklist label { display: flex; align-items: center; gap: .65rem; min-height: 44px; }
.week-review__checklist input { accent-color: #607630; }
.week-review :is(button, textarea, summary, input):focus-visible { outline: 2px solid #435a1e; outline-offset: 2px; }
@media (max-width: 620px) { .week-review__notes { grid-template-columns: minmax(0, 1fr); } }
</style>
