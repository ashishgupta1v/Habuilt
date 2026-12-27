<script setup>
import { ArrowLeft, Sparkles } from 'lucide-vue-next';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import { CHANGELOG_ENTRIES } from '@/lib/changelog';
</script>

<template>
  <div class="cl-root">
    <header class="cl-header">
      <div class="cl-header__inner">
        <a href="/" class="cl-brand">
          <HabuiltLogo size="sm" :with-text="true" :show-badge="false" />
        </a>
        <nav class="cl-nav" aria-label="Changelog navigation">
          <a href="/help" class="cl-link">Help</a>
          <a href="/privacy" class="cl-link">Privacy</a>
          <a href="/auth" class="cl-back">
            <ArrowLeft :size="15" aria-hidden="true" />
            <span>Back to app</span>
          </a>
        </nav>
      </div>
    </header>

    <main class="cl-main">
      <div class="cl-hero">
        <p class="cl-eyebrow"><Sparkles :size="15" aria-hidden="true" /> What’s new</p>
        <h1>Habuilt updates</h1>
        <p class="cl-lead">
          A calm summary of recent improvements designed to make daily check-ins clearer, quieter, and more reliable.
        </p>
      </div>

      <ol class="cl-list">
        <li v-for="entry in CHANGELOG_ENTRIES" :key="entry.id" class="cl-card">
          <span class="cl-date">{{ entry.date }}</span>
          <h2>{{ entry.title }}</h2>
          <p class="cl-summary">{{ entry.summary }}</p>
          <ul class="cl-items">
            <li v-for="bullet in entry.items" :key="bullet">{{ bullet }}</li>
          </ul>
        </li>
      </ol>
    </main>

    <footer class="cl-footer">
      <a href="/help">Help</a>
      <a href="/privacy">Privacy</a>
      <a href="/terms">Terms</a>
      <a href="/disclaimer">Disclaimer</a>
    </footer>
  </div>
</template>

<style scoped>
.cl-root {
  min-height: 100dvh;
  background: var(--page-bg);
  color: var(--text-primary);
  font-family: Inter, system-ui, sans-serif;
}

.cl-header {
  border-bottom: 1px solid var(--surface-line);
  background: var(--surface-card);
}

.cl-header__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.75rem;
  width: min(860px, calc(100% - 2rem));
  margin-inline: auto;
  padding: 0.85rem 0;
}

.cl-brand {
  color: inherit;
  text-decoration: none;
}

.cl-nav {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.65rem;
}

.cl-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 0.5rem;
  color: var(--text-secondary);
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none;
}

.cl-link:hover {
  color: var(--text-primary);
  text-decoration: underline;
}

.cl-back {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
  padding: 0 0.95rem;
  border: 1px solid var(--surface-line);
  border-radius: 999px;
  background: var(--surface-card);
  color: var(--text-primary);
  font-size: 0.88rem;
  font-weight: 650;
  text-decoration: none;
}

.cl-main {
  display: grid;
  gap: 1.25rem;
  width: min(860px, calc(100% - 2rem));
  margin-inline: auto;
  padding: 2rem 0 2.5rem;
}

.cl-hero {
  display: grid;
  gap: 0.55rem;
}

.cl-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  margin: 0;
  color: var(--text-secondary);
  font-size: 0.85rem;
  font-weight: 700;
}

.cl-hero h1 {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.85rem, 4.5vw, 2.75rem);
  font-weight: 800;
  letter-spacing: -0.03em;
  line-height: 1.08;
}

.cl-lead,
.cl-summary {
  margin: 0;
  color: var(--text-secondary);
  line-height: 1.5;
}

.cl-list {
  display: grid;
  gap: 1rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.cl-card {
  display: grid;
  gap: 0.45rem;
  padding: clamp(1.1rem, 3vw, 1.45rem);
  border: 1px solid var(--surface-line);
  border-radius: 20px;
  background: var(--surface-card);
}

.cl-date {
  width: fit-content;
  padding: 0.18rem 0.6rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 45%, var(--surface-card));
  color: var(--text-primary);
  font-size: 0.78rem;
  font-weight: 700;
}

.cl-card h2 {
  margin: 0.1rem 0 0;
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 750;
}

.cl-items {
  display: grid;
  gap: 0.35rem;
  margin: 0.3rem 0 0;
  padding-inline-start: 1.15rem;
  color: var(--text-primary);
  font-size: 0.92rem;
  line-height: 1.48;
}

.cl-footer {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  width: min(860px, calc(100% - 2rem));
  margin-inline: auto;
  padding: 0 0 2.5rem;
}

.cl-footer a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: var(--text-primary);
  font-size: 0.9rem;
  text-decoration: underline;
}

.cl-root :is(a, button):focus-visible {
  outline: 2px solid var(--semantic-success);
  outline-offset: 2px;
}
</style>
