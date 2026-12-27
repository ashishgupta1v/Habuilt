<script setup>
import { computed, defineAsyncComponent, ref } from 'vue';
import {
  ArrowLeft,
  Download,
  HelpCircle,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-vue-next';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import { HELP_FAQ_ITEMS, filterHelpFaq } from '@/lib/changelog';

const AppInstallModal = defineAsyncComponent(() => import('@/Components/Modals/AppInstallModal.vue'));

const previewStatus = ref('kept'); // 'kept' | 'not_yet'
const faqQuery = ref('');
const installModalOpen = ref(false);
const installPlatform = ref('');
const installTrigger = ref(null);
const installToast = ref('');

const hiddenFields = [
  'Habit names & schedules',
  'Private notes & reflections',
  'Points, rewards & redemptions',
  'Past days & history',
];

const filteredFaq = computed(() => filterHelpFaq(HELP_FAQ_ITEMS, faqQuery.value));

const scrollToSection = (id) => {
  const el = document.getElementById(id);
  if (!el) return;
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  el.querySelector('h2')?.focus({ preventScroll: true });
};

const openInstall = (platform, event) => {
  installPlatform.value = platform;
  installTrigger.value = event?.currentTarget || null;
  installModalOpen.value = true;
};

const handleToast = (msg) => {
  installToast.value = msg;
  setTimeout(() => { installToast.value = ''; }, 3000);
};
</script>

<template>
  <div class="util-root">
    <header class="util-header">
      <div class="util-header__inner">
        <a href="/" class="util-brand">
          <HabuiltLogo size="sm" :with-text="true" :show-badge="false" />
        </a>
        <nav class="util-nav" aria-label="Help navigation">
          <a href="/changelog" class="util-link">What’s new</a>
          <a href="/privacy" class="util-link">Privacy</a>
          <a href="/auth" class="util-back">
            <ArrowLeft :size="15" aria-hidden="true" />
            <span>Back to app</span>
          </a>
        </nav>
      </div>
    </header>

    <main class="util-main">
      <div class="util-hero">
        <p class="util-eyebrow"><HelpCircle :size="15" aria-hidden="true" /> Help center</p>
        <h1>Simple answers for daily check-ins</h1>
        <p class="util-lead">
          Everything here works offline too — from setting up your first habit to checking what a connected partner can see.
        </p>
        <div class="util-anchors" role="group" aria-label="Jump to section">
          <button type="button" class="util-chip" @click="scrollToSection('first-check-in')">Before your first check-in</button>
          <button type="button" class="util-chip" @click="scrollToSection('partner-privacy')">Partner privacy</button>
          <button type="button" class="util-chip" @click="scrollToSection('install')">Install on your device</button>
          <button type="button" class="util-chip" @click="scrollToSection('faq')">FAQ</button>
        </div>
      </div>

      <!-- 1. Before your first check-in -->
      <section id="first-check-in" class="util-card">
        <h2 tabindex="-1">Before your first check-in</h2>
        <p class="util-muted">Start small. One habit kept calmly beats an oversized list.</p>
        <ol class="util-steps">
          <li>
            <span class="util-step-num" aria-hidden="true">1</span>
            <div>
              <strong>Add one habit you can finish today</strong>
              <p>Give it a plain name and an optional start time — or pick a starter card if you prefer a ready-made list.</p>
            </div>
          </li>
          <li>
            <span class="util-step-num" aria-hidden="true">2</span>
            <div>
              <strong>Mark it kept on Today</strong>
              <p>Your check-in saves immediately and syncs automatically even if your connection briefly drops.</p>
            </div>
          </li>
          <li>
            <span class="util-step-num" aria-hidden="true">3</span>
            <div>
              <strong>Adjust once a week in Review</strong>
              <p>Use Review to see what helped, pause a habit for a quiet week, or turn on gentle reminders when you want them.</p>
            </div>
          </li>
        </ol>
        <div class="util-row">
          <a href="/auth" class="util-btn util-btn--primary">Open Habuilt</a>
          <a href="/changelog" class="util-btn">
            <Sparkles :size="15" aria-hidden="true" />
            <span>See what’s new</span>
          </a>
        </div>
      </section>

      <!-- 2. Interactive Partner-view privacy explainer -->
      <section id="partner-privacy" class="util-card">
        <div class="util-section-head">
          <div>
            <h2 tabindex="-1">What a connected partner sees</h2>
            <p class="util-muted">Pairing is optional and always stays limited to today’s two-state status.</p>
          </div>
          <div class="util-toggle" role="group" aria-label="Preview partner state">
            <button
              type="button"
              class="util-toggle__btn"
              :class="{ 'is-active': previewStatus === 'kept' }"
              :aria-pressed="previewStatus === 'kept'"
              @click="previewStatus = 'kept'"
            >
              Kept
            </button>
            <button
              type="button"
              class="util-toggle__btn"
              :class="{ 'is-active': previewStatus === 'not_yet' }"
              :aria-pressed="previewStatus === 'not_yet'"
              @click="previewStatus = 'not_yet'"
            >
              Not yet
            </button>
          </div>
        </div>

        <div class="util-privacy-grid">
          <div class="util-preview-box" data-help-partner-preview>
            <span class="util-preview-label">Visible to your partner</span>
            <div class="util-preview-row">
              <span>Today (your local day)</span>
              <strong class="util-status-pill" :class="previewStatus === 'kept' ? 'is-kept' : 'is-open'">
                {{ previewStatus === 'kept' ? 'Kept' : 'Not yet' }}
              </strong>
            </div>
            <p class="util-small">
              {{ previewStatus === 'kept'
                ? 'Your partner sees only that you kept a habit today — never which habit or how many.'
                : 'Your partner sees only Not yet. They can send one neutral check-in message per day.' }}
            </p>
          </div>

          <div class="util-hidden-box">
            <span class="util-preview-label">
              <ShieldCheck :size="15" aria-hidden="true" />
              Always private on your account
            </span>
            <ul class="util-hidden-list">
              <li v-for="item in hiddenFields" :key="item">{{ item }}</li>
            </ul>
            <a href="/privacy" class="util-inline-link">Read the full privacy policy</a>
          </div>
        </div>
      </section>

      <!-- 3. Device-specific install cards -->
      <section id="install" class="util-card">
        <h2 tabindex="-1">Install on your device</h2>
        <p class="util-muted">Pick the device you check in from most often.</p>
        <div class="util-install-grid">
          <article class="util-install-card">
            <Smartphone :size="18" aria-hidden="true" />
            <h3>Android</h3>
            <p>Install the signed Android app for fast check-ins, OS reminders, and the home screen widget.</p>
            <div class="util-install-actions">
              <a href="/downloads/habuilt.apk" class="util-btn util-btn--primary" download>
                <Download :size="15" aria-hidden="true" />
                <span>Download Android app</span>
              </a>
              <button type="button" class="util-btn" @click="openInstall('android', $event)">View guide &amp; QR</button>
            </div>
          </article>

          <article class="util-install-card">
            <Smartphone :size="18" aria-hidden="true" />
            <h3>iPhone &amp; iPad</h3>
            <p>Open Habuilt in Safari, tap Share, then choose Add to Home Screen for full-screen access and reminders.</p>
            <button type="button" class="util-btn" @click="openInstall('ios', $event)">View iPhone steps</button>
          </article>

          <article class="util-install-card">
            <Sparkles :size="18" aria-hidden="true" />
            <h3>Desktop browser</h3>
            <p>Use Habuilt in any modern browser, or install it as a calm standalone window from the address bar.</p>
            <button type="button" class="util-btn" @click="openInstall('desktop', $event)">View desktop steps</button>
          </article>
        </div>
      </section>

      <!-- 4. Searchable FAQ -->
      <section id="faq" class="util-card">
        <div class="util-section-head">
          <div>
            <h2 tabindex="-1">Frequently asked questions</h2>
            <p class="util-muted">Quick plain-language answers on syncing, reminders, backups, and security.</p>
          </div>
        </div>

        <label class="util-search" for="help-faq-search">
          <Search :size="16" aria-hidden="true" />
          <input
            id="help-faq-search"
            v-model="faqQuery"
            type="search"
            placeholder="Search help (for example: offline, reminders, partner)"
          />
        </label>
        <p class="util-result-count" role="status" aria-live="polite">
          {{ filteredFaq.length }} {{ filteredFaq.length === 1 ? 'answer' : 'answers' }} shown
        </p>

        <div v-if="filteredFaq.length" class="util-faq-list">
          <details v-for="item in filteredFaq" :key="item.id" class="util-faq-item">
            <summary>
              <span class="util-faq-topic">{{ item.topic }}</span>
              <strong>{{ item.question }}</strong>
            </summary>
            <p>{{ item.answer }}</p>
          </details>
        </div>
        <div v-else class="util-empty">
          <p>No help answers matched “{{ faqQuery }}”.</p>
          <button type="button" class="util-btn" @click="faqQuery = ''">Clear search</button>
        </div>
      </section>
    </main>

    <footer class="util-footer">
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
      <a href="/disclaimer">Disclaimer</a>
      <a href="/changelog">What’s new</a>
    </footer>

    <p v-if="installToast" class="util-toast" role="status">{{ installToast }}</p>

    <AppInstallModal
      v-if="installModalOpen"
      :is-open="installModalOpen"
      :initial-platform="installPlatform"
      :focus-return-target="installTrigger"
      :can-install-pwa="false"
      @close="installModalOpen = false"
      @toast="handleToast"
    />
  </div>
</template>

<style scoped>
.util-root {
  min-height: 100dvh;
  background: var(--page-bg);
  color: var(--text-primary);
  font-family: Inter, system-ui, sans-serif;
}

.util-header {
  border-bottom: 1px solid var(--surface-line);
  background: var(--surface-card);
}

.util-header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.75rem;
  width: min(1040px, calc(100% - 2rem));
  margin-inline: auto;
  padding: 0.85rem 0;
}

.util-brand {
  text-decoration: none;
  color: inherit;
}

.util-nav {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.65rem;
}

.util-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 0.5rem;
  color: var(--text-secondary);
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none;
}

.util-link:hover {
  color: var(--text-primary);
  text-decoration: underline;
}

.util-back,
.util-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  min-height: 44px;
  padding: 0 0.95rem;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.88rem;
  font-weight: 650;
  text-decoration: none;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.util-btn--primary {
  background: var(--accent);
  border-color: color-mix(in srgb, var(--text-primary) 24%, var(--accent));
}

.util-main {
  display: grid;
  gap: 1.25rem;
  width: min(1040px, calc(100% - 2rem));
  margin-inline: auto;
  padding: 2rem 0 2.5rem;
}

.util-hero {
  display: grid;
  gap: 0.65rem;
}

.util-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.85rem;
  font-weight: 700;
}

.util-hero h1 {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.85rem, 4.5vw, 2.75rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.08;
}

.util-lead,
.util-muted {
  margin: 0;
  color: var(--text-secondary);
  line-height: 1.5;
}

.util-anchors,
.util-row,
.util-install-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.util-chip {
  min-height: 44px;
  padding: 0 0.9rem;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font: inherit;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
}

.util-card {
  display: grid;
  gap: 0.95rem;
  padding: clamp(1.1rem, 3vw, 1.5rem);
  border: 1px solid var(--surface-line);
  border-radius: 20px;
  background: var(--surface-card);
}

.util-card h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 1.35rem;
  font-weight: 750;
}

.util-card h2:focus {
  outline: 2px solid var(--semantic-success);
  outline-offset: 4px;
  border-radius: 6px;
}

.util-steps {
  display: grid;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.util-steps li {
  display: flex;
  align-items: flex-start;
  gap: 0.8rem;
}

.util-steps p {
  margin: 0.2rem 0 0;
  color: var(--text-secondary);
  font-size: 0.92rem;
  line-height: 1.45;
}

.util-step-num {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 999px;
  background: var(--accent);
  color: var(--text-primary);
  font-weight: 800;
  flex-shrink: 0;
}

.util-section-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  flex-wrap: wrap;
  gap: 0.75rem;
}

.util-toggle {
  display: inline-flex;
  gap: 0.25rem;
  padding: 0.2rem;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--page-bg);
}

.util-toggle__btn {
  min-height: 44px;
  padding: 0 0.95rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 0.86rem;
  font-weight: 650;
  cursor: pointer;
}

.util-toggle__btn.is-active {
  background: var(--accent);
  color: var(--text-primary);
}

.util-privacy-grid,
.util-install-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: 0.85rem;
}

.util-preview-box,
.util-hidden-box,
.util-install-card {
  display: grid;
  gap: 0.65rem;
  padding: 1rem;
  border: 1px solid var(--surface-line);
  border-radius: 14px;
  background: var(--page-bg);
}

.util-preview-label {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  color: var(--text-secondary);
  font-size: 0.78rem;
  font-weight: 700;
}

.util-preview-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--surface-line);
  border-radius: 10px;
  background: var(--surface-card);
}

.util-status-pill {
  padding: 0.2rem 0.65rem;
  border-radius: 999px;
  font-size: 0.84rem;
}

.util-status-pill.is-kept {
  background: var(--accent);
  color: var(--tier-full-ink);
}

.util-status-pill.is-open {
  background: color-mix(in srgb, var(--phase-morning) 20%, var(--surface-card));
  color: var(--phase-morning-ink);
}

.util-small,
.util-install-card p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.86rem;
  line-height: 1.45;
}

.util-install-card h3 {
  margin: 0;
  font-size: 1.05rem;
}

.util-hidden-list {
  margin: 0;
  padding-inline-start: 1.15rem;
  color: var(--text-primary);
  font-size: 0.88rem;
  display: grid;
  gap: 0.25rem;
}

.util-inline-link {
  color: var(--text-primary);
  font-size: 0.88rem;
  font-weight: 600;
  text-decoration: underline;
  min-height: 44px;
  display: inline-flex;
  align-items: center;
}

.util-search {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  padding: 0 0.85rem;
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--page-bg);
}

.util-search input {
  width: 100%;
  min-height: 44px;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  font-size: 0.94rem;
}

.util-search input:focus {
  outline: none;
}

.util-search:focus-within {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

.util-result-count {
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.84rem;
}

.util-faq-list {
  display: grid;
  gap: 0.55rem;
}

.util-faq-item {
  border: 1px solid var(--surface-line);
  border-radius: 12px;
  background: var(--page-bg);
  padding: 0 0.9rem;
}

.util-faq-item summary {
  display: grid;
  gap: 0.15rem;
  min-height: 44px;
  padding: 0.7rem 0;
  cursor: pointer;
}

.util-faq-topic {
  color: var(--text-secondary);
  font-size: 0.75rem;
  font-weight: 700;
}

.util-faq-item p {
  margin: 0 0 0.85rem;
  color: var(--text-secondary);
  font-size: 0.92rem;
  line-height: 1.5;
}

.util-empty {
  display: grid;
  justify-items: start;
  gap: 0.6rem;
}

.util-empty p {
  margin: 0;
  color: var(--text-secondary);
}

.util-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  width: min(1040px, calc(100% - 2rem));
  margin-inline: auto;
  padding: 0 0 2.5rem;
}

.util-footer a {
  min-height: 44px;
  display: inline-flex;
  align-items: center;
  color: var(--text-primary);
  font-size: 0.9rem;
  text-decoration: underline;
}

.util-toast {
  position: fixed;
  bottom: 1.25rem;
  left: 50%;
  transform: translateX(-50%);
  margin: 0;
  padding: 0.65rem 1rem;
  border-radius: 999px;
  background: var(--text-primary);
  color: var(--page-bg);
  font-size: 0.88rem;
  font-weight: 600;
}

.util-root :is(a, button, summary):focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .util-back,
  .util-btn {
    transition: none;
  }
}
</style>
