<script setup>
import { ref } from 'vue';
import { ArrowLeft, ShieldAlert, Award, FileText, CheckCircle2, AlertOctagon, Scale, RefreshCw, Zap } from 'lucide-vue-next';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';

const lastUpdated = 'November 2, 2026';
const activeSection = ref('acceptance');

const scrollToSection = (id) => {
  activeSection.value = id;
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};
</script>

<template>
  <div class="legal-root">
    <!-- Ambient Background Glows -->
    <div class="glow-orb glow-amber"></div>
    <div class="glow-orb glow-indigo"></div>

    <!-- Header Navigation -->
    <header class="legal-header">
      <div class="legal-header__inner">
        <a href="/" class="brand-link">
          <HabuiltLogo size="sm" :with-text="true" :show-badge="false" />
        </a>
        <div class="header-actions">
          <a href="/privacy" class="header-link">Privacy Policy</a>
          <a href="/disclaimer" class="header-link">Medical Disclaimer</a>
          <a href="/auth" class="back-btn">
            <ArrowLeft class="icon-14" />
            <span>Back to App</span>
          </a>
        </div>
      </div>
    </header>

    <!-- Main Content Container -->
    <main class="legal-main">
      <!-- Title Banner -->
      <div class="hero-intro">
        <div class="pill-badge amber-pill">
          <Scale class="icon-14" />
          <span>Legal Agreement &amp; Operating Protocol</span>
        </div>
        <h1 class="legal-title">Terms of Service &amp; EULA</h1>
        <p class="legal-desc">
          Please review these Terms of Service and End User License Agreement carefully before operating the Habuilt software suite across Web, Android, and iOS platforms.
        </p>
        <div class="legal-meta">
          <span>Last Revised: {{ lastUpdated }}</span>
          <span>•</span>
          <span>Personal habit tracker</span>
        </div>
      </div>

      <div class="legal-grid">
        <!-- Sticky Navigation Sidebar -->
        <aside class="toc-sidebar">
          <div class="toc-title">Table of Contents</div>
          <nav class="toc-nav">
            <button
              v-for="item in [
                { id: 'acceptance', label: '1. Acceptance of Terms' },
                { id: 'medical-disclaimer', label: '2. Medical & Wellness Disclaimer' },
                { id: 'account-security', label: '3. Accounts & Security' },
                { id: 'subscriptions-billing', label: '4. Price' },
                { id: 'gamification-points', label: '5. Personal Habit Points & Rewards' },
                { id: 'intellectual-property', label: '6. Intellectual Property & EULA' },
                { id: 'limitation-liability', label: '7. Limitation of Liability' },
                { id: 'termination', label: '8. Termination & Deletion' },
                { id: 'governing-law', label: '9. Governing Law' }
              ]"
              :key="item.id"
              type="button"
              @click="scrollToSection(item.id)"
              class="toc-btn"
              :class="{ 'active': activeSection === item.id }"
            >
              {{ item.label }}
            </button>
          </nav>
        </aside>

        <!-- Document Content -->
        <article class="legal-content">
          <!-- Section 1 -->
          <section id="acceptance" class="legal-card">
            <h2 class="card-heading">
              <CheckCircle2 class="icon-18 emerald-icon" />
              <span>1. Acceptance of Terms</span>
            </h2>
            <p>
              By accessing, browsing, downloading, or using Habuilt (including Web app, Android APK/Play Store application, or iOS TestFlight/App Store build), you acknowledge that you have read, understood, and agree to be bound by these Terms of Service and our Privacy Policy. If you do not agree, do not access or use the application.
            </p>
          </section>

          <!-- Section 2: CRITICAL MEDICAL DISCLAIMER -->
          <section id="medical-disclaimer" class="legal-card highlight-card">
            <h2 class="card-heading amber-heading">
              <ShieldAlert class="icon-18 amber-icon" />
              <span>2. Health, Fitness &amp; Medical Disclaimer (Important)</span>
            </h2>
            <div class="callout-box amber-box">
              <p>
                <strong>NOT MEDICAL ADVICE:</strong> Habuilt is a habit tracker. ZoetiCoach is an optional server-side forwarder of habit events. They are NOT certified medical devices, and do NOT provide medical diagnosis, treatment, clinical management, or physical therapy prescriptions.
              </p>
              <p style="margin-top: 10px;">
                Any routines related to hydration volume, joint decompression, stretching, zone 2 cardiovascular activity, or circadian sleep schedules are general educational references. Always consult a licensed healthcare practitioner or physician before starting any strenuous fitness program or radically altering fluid intake or dietary habits.
              </p>
              <p style="margin-top: 10px;">
                If you experience sharp joint pain, shortness of breath, dizziness, or physiological distress while performing any habit or routine, cease immediately and seek qualified medical attention.
              </p>
            </div>
          </section>

          <!-- Section 3 -->
          <section id="account-security" class="legal-card">
            <h2 class="card-heading">
              <Zap class="icon-18 sky-icon" />
              <span>3. User Accounts &amp; Access Security</span>
            </h2>
            <p>
              You must be at least 13 years old (or 16 in the European Economic Area) to create an account. You are responsible for safeguarding your login credentials and for all activities that occur under your account. You agree to notify us immediately of any unauthorized use or security breach.
            </p>
          </section>

          <!-- Section 4 -->
          <section id="subscriptions-billing" class="legal-card">
            <h2 class="card-heading">
              <Award class="icon-18 indigo-icon" />
              <span>4. Price</span>
            </h2>
            <p>
              Habuilt does not currently charge for use. There is no Stripe checkout, App Store subscription, or Play billing in this app, and there are no Pro or Duo plans. If a paid plan is added later, these terms will be updated before any charge.
            </p>
          </section>

          <!-- Section 5 -->
          <section id="gamification-points" class="legal-card">
            <h2 class="card-heading">
              <Award class="icon-18 amber-icon" />
              <span>5. Personal Habit Points &amp; Self-Chosen Rewards</span>
            </h2>
            <p>
              Habuilt tracks personal daily habit points and optional rewards you define for yourself:
            </p>
            <div class="callout-box info-box">
              These points and self-chosen rewards are strictly non-monetary personal tracking metrics created solely to support your own consistency. Points have NO cash value, cannot be redeemed for fiat currency or cryptocurrency, and cannot be transferred or traded outside the Habuilt platform.
            </div>
          </section>

          <!-- Section 6 -->
          <section id="intellectual-property" class="legal-card">
            <h2 class="card-heading">
              <FileText class="icon-18 emerald-icon" />
              <span>6. Intellectual Property &amp; Limited License (EULA)</span>
            </h2>
            <p>
              Habuilt grants you a personal, revocable, non-exclusive, non-transferable, limited license to download and run the software for personal, non-commercial productivity tracking. All code, design systems, Bento grid interfaces, SVG assets, soundscapes, and algorithms remain the exclusive intellectual property of Habuilt Technologies.
            </p>
          </section>

          <!-- Section 7 -->
          <section id="limitation-liability" class="legal-card">
            <h2 class="card-heading">
              <AlertOctagon class="icon-18 rose-icon" />
              <span>7. Limitation of Liability</span>
            </h2>
            <p style="font-size: 16px; color: var(--text-primary); text-transform: uppercase; letter-spacing: 0.04em; line-height: 1.7;">
              TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, HABUILT AND ITS AFFILIATES SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, INCLUDING BUT NOT LIMITED TO LOSS OF DATA, DEVICE DAMAGE, PERSONAL INJURY RESULTING FROM STRENUOUS PHYSICAL ROUTINES, OR SERVICE INTERRUPTIONS. THE PLATFORM IS PROVIDED ON AN "AS IS" AND "AS AVAILABLE" BASIS.
            </p>
          </section>

          <!-- Section 8 -->
          <section id="termination" class="legal-card">
            <h2 class="card-heading">
              <RefreshCw class="icon-18 amber-icon" />
              <span>8. Termination &amp; Self-Service Account Purge</span>
            </h2>
            <p>
              You may delete your account from Protocol Settings. That atomically removes your account identity, refresh sessions, habit records, and partner rows where you are a party. Points are not cash and are not paid out.
            </p>
          </section>

          <!-- Section 9 -->
          <section id="governing-law" class="legal-card">
            <h2 class="card-heading">
              <Scale class="icon-18 indigo-icon" />
              <span>9. Governing Law &amp; Dispute Resolution</span>
            </h2>
            <p>
              These Terms shall be governed by and construed in accordance with applicable laws, without regard to conflict of law principles. Any legal disputes shall be resolved through binding arbitration or appropriate courts of competent jurisdiction.
            </p>
          </section>
        </article>
      </div>

      <!-- Footer -->
      <footer class="legal-footer">
        <p>&copy; {{ new Date().getFullYear() }} Habuilt Technologies. • <a href="/privacy">Privacy Policy</a> • <a href="/disclaimer">Wellness Disclaimer</a></p>
      </footer>
    </main>
  </div>
</template>

<style scoped>
.legal-root {
  min-height: 100vh;
  background-color: var(--page-bg);
  color: var(--text-primary);
  font-family: var(--font-sans, 'Inter', -apple-system, BlinkMacSystemFont, sans-serif);
  font-size: 16px;
  position: relative;
  overflow-x: clip;
}

.glow-orb {
  position: fixed;
  border-radius: 9999px;
  pointer-events: none;
  z-index: 0;
  filter: blur(140px);
}
.glow-amber {
  top: -100px;
  right: 25%;
  width: 500px;
  height: 500px;
  background: rgba(245, 158, 11, 0.05);
}
.glow-indigo {
  bottom: 25%;
  left: -100px;
  width: 600px;
  height: 600px;
  background: rgba(99, 102, 241, 0.05);
}

.legal-header {
  position: sticky;
  top: 0;
  z-index: 40;
  backdrop-filter: blur(16px);
  -webkit-backdrop-filter: blur(16px);
  background: var(--glass-bg);
  border-bottom: 1px solid var(--surface-border);
  padding: calc(16px + env(safe-area-inset-top, 0px)) max(24px, env(safe-area-inset-right, 0px)) 16px max(24px, env(safe-area-inset-left, 0px));
}
.legal-header__inner {
  max-width: 1150px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.brand-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  min-width: 44px;
  text-decoration: none;
}
.header-actions {
  display: flex;
  align-items: center;
  gap: 10px 16px;
}
.header-link {
  color: var(--text-secondary);
  font-size: 14px;
  font-weight: 600;
  text-decoration: none;
  transition: color 0.15s ease;
  /* 44px touch target */
  min-height: 44px;
  min-width: 44px;
  display: inline-flex;
  align-items: center;
}
.header-link:hover {
  color: var(--text-primary);
}
.back-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  min-height: 44px;
  min-width: 44px;
  box-sizing: border-box;
  border-radius: 12px;
  background: var(--surface-card);
  border: 1px solid var(--surface-border);
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}
.back-btn:hover {
  background: var(--page-bg);
}

.legal-main {
  position: relative;
  z-index: 10;
  max-width: 1150px;
  margin: 0 auto;
  padding: 48px 24px 80px;
}

.hero-intro {
  max-width: 760px;
  margin-bottom: 48px;
}
.pill-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 700;
  margin-bottom: 16px;
}
.amber-pill {
  background: var(--accent);
  border: 1px solid var(--surface-border);
  color: var(--accent-ink);
}
.legal-title {
  font-family: 'Urbanist', 'Inter', sans-serif;
  font-size: 2.75rem;
  font-weight: 900;
  color: var(--text-primary);
  letter-spacing: -0.025em;
  margin: 0 0 16px;
  line-height: 1.15;
}
.legal-desc {
  font-size: 16px;
  color: var(--text-secondary);
  line-height: 1.65;
  margin: 0 0 16px;
}
.legal-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  font-family: monospace;
  color: var(--text-secondary);
}

.legal-grid {
  display: grid;
  grid-template-columns: 280px 1fr;
  gap: 36px;
  align-items: start;
}
@media (max-width: 1023px) {
  .legal-grid {
    grid-template-columns: 1fr;
  }
}

.toc-sidebar {
  position: sticky;
  top: 96px;
  background: var(--surface-card);
  border: 1px solid var(--surface-border);
  border-radius: 20px;
  padding: 18px;
}
@media (max-width: 1023px) {
  .toc-sidebar {
    position: static;
  }
}
.toc-title {
  font-size: 11px;
  font-family: monospace;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--text-secondary);
  padding: 0 8px 10px;
  border-bottom: 1px solid var(--surface-border);
  margin-bottom: 10px;
}
.toc-nav {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.toc-btn {
  display: flex;
  align-items: center;
  width: 100%;
  box-sizing: border-box;
  text-align: left;
  background: transparent;
  border: none;
  padding: 10px 12px;
  min-height: 44px;
  border-radius: 10px;
  color: var(--text-secondary);
  font-size: 13.5px;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}
.toc-btn:hover {
  color: var(--text-primary);
  background: var(--page-bg);
}
.toc-btn.active {
  background: var(--accent);
  color: var(--accent-ink);
  font-weight: 700;
  border: 1px solid var(--surface-border);
}

.legal-content {
  display: flex;
  flex-direction: column;
  gap: 32px;
}
.legal-card {
  background: var(--surface-card);
  border: 1px solid var(--surface-border);
  border-radius: 22px;
  padding: 28px;
  font-size: 16px;
  line-height: 1.7;
  color: var(--text-primary);
}
.highlight-card {
  border-color: var(--surface-border);
  background: #FFF8F4;
}
.card-heading {
  font-size: 1.2rem;
  font-weight: 800;
  color: var(--text-primary);
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 16px;
}
.amber-heading {
  color: var(--text-primary);
}

.styled-list {
  margin: 14px 0;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  color: var(--text-secondary);
}
.styled-list li strong {
  color: var(--text-primary);
}

.callout-box {
  padding: 18px;
  border-radius: 16px;
  font-size: 16px;
  line-height: 1.6;
  margin: 16px 0;
}
.amber-box {
  background: #FFF8F4;
  border: 1px solid var(--surface-border);
  color: var(--text-primary);
}
.info-box {
  background: var(--page-bg);
  border: 1px solid var(--surface-border);
  color: var(--text-primary);
}

.legal-footer {
  margin-top: 60px;
  padding: 32px 0 calc(24px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--surface-border);
  text-align: center;
  font-size: 14px;
  color: var(--text-secondary);
}
.legal-footer p {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin: 0;
}
.legal-footer a {
  color: var(--text-secondary);
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  min-width: 44px;
  padding: 0 8px;
}
.legal-footer a:hover {
  color: var(--text-primary);
}
.brand-link:focus-visible,
.header-link:focus-visible,
.back-btn:focus-visible,
.toc-btn:focus-visible,
.legal-footer a:focus-visible {
  outline: 2px solid var(--text-primary);
  outline-offset: 2px;
}

.icon-14 {
  width: 14px;
  height: 14px;
}
.icon-18 {
  width: 18px;
  height: 18px;
}
.amber-icon { color: #6A5A22; }
.emerald-icon { color: #2F6B3A; }
.sky-icon { color: #24556B; }
.indigo-icon { color: var(--text-secondary); }
.rose-icon { color: #8E3B3B; }

.glow-orb { position: absolute; }
.legal-main {
  max-width: 1040px;
  padding-bottom: calc(80px + env(safe-area-inset-bottom, 0px));
}
.legal-content p,
.legal-desc,
.legal-card p,
.callout-body {
  max-width: var(--calm-measure, 68ch);
}
@media (max-width: 767px) {
  .glow-orb {
    width: min(100%, 280px);
    height: 280px;
    left: 0;
    right: 0;
    margin-inline: auto;
  }
  .legal-header {
    padding: calc(12px + env(safe-area-inset-top, 0px)) max(16px, env(safe-area-inset-right, 0px)) 12px max(16px, env(safe-area-inset-left, 0px));
  }
  .legal-header__inner {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  .header-actions {
    width: 100%;
    flex-wrap: wrap;
    gap: 8px 12px;
  }
  .legal-main {
    max-width: none;
    padding: 28px 16px calc(72px + env(safe-area-inset-bottom, 0px));
  }
  .legal-title {
    font-size: clamp(2rem, 8vw, 2.6rem);
    overflow-wrap: anywhere;
  }
  .hero-intro,
  .legal-content,
  .legal-content p,
  .legal-desc,
  .legal-card,
  .legal-card p,
  .pill-badge {
    max-width: none;
    width: 100%;
  }
  .pill-badge { width: auto; white-space: normal; }
  .legal-footer { overflow-wrap: anywhere; }
}
@media (prefers-reduced-motion: reduce) {
  .header-link,
  .back-btn,
  .toc-btn,
  .legal-footer a {
    transition: none;
  }
}
</style>
