<script setup>
import { ref } from 'vue';
import { ArrowLeft, Lock, Eye, Download, Trash2, FileText, CheckCircle2, Globe, HeartHandshake } from 'lucide-vue-next';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import CookieConsentBanner from '@/Components/Legal/CookieConsentBanner.vue';

const lastUpdated = 'December 18, 2026';
const activeSection = ref('data-collection');
const showContents = typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;

const scrollToSection = (id) => {
  activeSection.value = id;
  const el = document.getElementById(id);
  if (el) {
    el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    el.querySelector('h2')?.focus({ preventScroll: true });
  }
};
</script>

<template>
  <div class="legal-root">
    <!-- Ambient Background Glows -->
    <div class="glow-orb glow-amber"></div>
    <div class="glow-orb glow-emerald"></div>

    <!-- Header Navigation -->
    <header class="legal-header">
      <div class="legal-header__inner">
        <a href="/" class="brand-link">
          <HabuiltLogo size="sm" :with-text="true" :show-badge="false" />
        </a>
        <div class="header-actions">
          <a href="/terms" class="header-link">Terms of Service</a>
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
        <h1 class="legal-title">Privacy Policy</h1>
        <p class="legal-desc">
          Habuilt stores your personal routines, check-ins and optional observations so you can track your progress. This policy describes how that data is used, shared and managed.
        </p>
        <div class="legal-meta">
          <span>Last updated {{ lastUpdated }}</span>
          <span>•</span>
          <span>Version: 2.2</span>
        </div>
      </div>

      <div class="legal-grid">
        <!-- Sticky Navigation Sidebar -->
        <details class="toc-sidebar" :open="showContents">
          <summary class="toc-title">Table of contents</summary>
          <nav class="toc-nav" aria-label="Privacy policy sections">
            <button
              v-for="item in [
                { id: 'data-collection', label: '1. Information We Collect' },
                { id: 'biometric-privacy', label: '2. Health & Biometric Data' },
                { id: 'how-we-use', label: '3. How Your Data is Used' },
                { id: 'sharing-processors', label: '4. Third-Party Processors' },
                { id: 'user-rights', label: '5. Your Rights (GDPR & CCPA)' },
                { id: 'account-deletion', label: '6. Delete your account' },
                { id: 'security-retention', label: '7. Data Security & Storage' },
                { id: 'contact', label: '8. Contact & Data Officer' }
              ]"
              :key="item.id"
              type="button"
              @click="scrollToSection(item.id)"
              class="toc-btn"
              :class="{ 'active': activeSection === item.id }"
              :aria-current="activeSection === item.id ? 'location' : undefined"
            >
              {{ item.label }}
            </button>
          </nav>
        </details>

        <!-- Document Content -->
        <article class="legal-content">
          <CookieConsentBanner editable />
          <!-- Section 1 -->
          <section id="data-collection" class="legal-card">
            <h2 class="card-heading" tabindex="-1">
              <FileText class="icon-18 amber-icon" />
              <span>1. Information We Collect</span>
            </h2>
            <p>
              We collect information to sync your habits and record streaks. If you connect ZoetiCoach in Insights, Habuilt also shares habit events with that service:
            </p>
            <ul class="styled-list">
              <li><strong>Account Credentials:</strong> An email address and password, Google, or a passkey public key stored for your account. Passwords are not stored in the app, and passkey biometric templates never leave your device.</li>
              <li><strong>Active Device Sessions:</strong> Signed-in session family identifiers, browser or Android client type, non-identifying device labels (such as "Chrome on Windows"), sign-in method, and last active timestamps so you can view and revoke signed-in devices. Habuilt does not retain your IP address in session records.</li>
              <li><strong>Habit &amp; Activity Ledger:</strong> Custom habits created, category classifications, check-in timestamps, milestone points, and streak counters.</li>
              <li><strong>Partner pairing:</strong> Pairing codes and connection status. A connected partner can see only Kept or Not yet for your current local day. Habit names and notes stay private.</li>
              <li><strong>Browser reminders:</strong> If you opt in to background Web Push, we store the browser subscription endpoint, encryption keys, device label, signed-in session identifier and delivery metadata. Signing out the associated device stops server-delivered reminders and invalidates their check-in actions.</li>
              <li><strong>Technical Device Data:</strong> Client device type, operating system version (for Capacitor native notifications and widgets), and local timezone to properly schedule daily resets.</li>
            </ul>
          </section>

          <!-- Section 2 -->
          <section id="biometric-privacy" class="legal-card">
            <h2 class="card-heading" tabindex="-1">
              <HeartHandshake class="icon-18 emerald-icon" />
              <span>2. Optional Health &amp; Biometric Telemetry</span>
            </h2>
            <p>
              Habuilt includes optional observations such as joint stiffness and hydration.
            </p>
            <div class="callout-box emerald-box">
              <strong>Explicit Consent:</strong> Health telemetry is strictly optional. You can track pure daily habits without ever logging biomarkers. Biomarker records are never sold, leased, or disclosed to advertising networks, insurance providers, or health analytics brokers.
            </div>
          </section>

          <!-- Section 3 -->
          <section id="how-we-use" class="legal-card">
            <h2 class="card-heading" tabindex="-1">
              <CheckCircle2 class="icon-18 sky-icon" />
              <span>3. How Your Data is Used</span>
            </h2>
            <p>Habuilt uses your data to provide and improve the app.</p>
            <ul class="styled-list">
              <li>Keeping today's checklist, the weekly review, and the points already stored on each check-in.</li>
              <li>Scheduling reminders on this device or via optional browser Web Push at your chosen lead time. Web Push message content is encrypted, and VAPID authenticates the sender. You can pause Web Push or hide habit names in Reminders.</li>
              <li>With your opt-in, forwarding new habit events to ZoetiCoach and reading back your adherence. Disconnect in Insights to stop future sharing.</li>
              <li>Syncing progress across multiple devices (phone, desktop web, tablet).</li>
            </ul>
          </section>

          <!-- Section 4 -->
          <section id="sharing-processors" class="legal-card">
            <h2 class="card-heading" tabindex="-1">
              <Globe class="icon-18 indigo-icon" />
              <span>4. Third-Party Infrastructure &amp; Data Processors</span>
            </h2>
            <p>Habuilt uses the following infrastructure and optional integrations.</p>
            <div class="proc-grid">
              <div class="proc-card">
                <div class="proc-name">Hostinger VPS (KVM 2)</div>
                <div class="proc-desc">Application server, account authentication, and PostgreSQL storage.</div>
              </div>
              <div class="proc-card">
                <div class="proc-name">Google sign-in</div>
                <div class="proc-desc">Google confirms the account. Habuilt does not receive the Google password.</div>
              </div>
              <div class="proc-card">
                <div class="proc-name">Browser push services</div>
                <div class="proc-desc">If you enable Web Push, your browser's push provider delivers encrypted reminder content to your device.</div>
              </div>
              <div class="proc-card">
                <div class="proc-name">ZoetiCoach</div>
                <div class="proc-desc">Optional integration. If you connect it, Habuilt shares new habit events and reads your adherence. ZoetiCoach may retain information already sent after you disconnect.</div>
              </div>
            </div>
          </section>

          <!-- Section 5 -->
          <section id="user-rights" class="legal-card">
            <h2 class="card-heading" tabindex="-1">
              <Download class="icon-18 amber-icon" />
              <span>5. Your Rights Under GDPR &amp; CCPA</span>
            </h2>
            <p>Depending on your location, you have statutory rights regarding your personal information:</p>
            <ul class="styled-list">
              <li><strong>Right to Access:</strong> Request a complete copy of your habit check-ins, custom protocols, and account metadata.</li>
              <li><strong>Right to Portability:</strong> Download a JSON file of your check-ins, settings, protocols, biomarkers, passkey metadata, active sessions, push subscription metadata, and monthly state from Protocol Settings. The file contains the signed-in account only.</li>
              <li><strong>Right to Rectification:</strong> Edit or correct any inaccurate habit details directly in the interface.</li>
              <li><strong>Right to Erasure:</strong> Delete your account identity, refresh sessions, and all app rows tied to your account.</li>
            </ul>
          </section>

          <!-- Section 6 -->
          <section id="account-deletion" class="legal-card">
            <h2 class="card-heading" tabindex="-1">
              <Trash2 class="icon-18 rose-icon" />
              <span>6. Delete your account</span>
            </h2>
            <p>
              Signed-in people can delete their own account from Protocol Settings. Deletion atomically removes that person's account identity, saved passkeys, active refresh tokens, push subscriptions, push dispatch logs, habit check-ins, settings, protocols, biomarkers, household days, rewards, and partner rows where that person is a party on the Hostinger PostgreSQL database. Browser storage and the phone widget snapshot are not encrypted. Points are not cash.
            </p>
            <div class="callout-box rose-box">
              <div class="callout-title">How to delete your app data:</div>
              <ol class="styled-ol">
                <li>Open Habuilt, then open <strong>Account</strong> and <strong>Settings</strong>.</li>
                <li>Open the account section.</li>
                <li>Choose <strong>Delete Account...</strong>.</li>
                <li>Confirm by typing <code>DELETE</code>.</li>
              </ol>
              <p style="margin-top: 10px; font-size: 16px; opacity: 0.9;">
                After successful deletion, Habuilt removes your signed-in local session and widget display from this device. Local storage on other devices may need to be cleared separately.
              </p>
            </div>
          </section>

          <!-- Section 7 -->
          <section id="security-retention" class="legal-card">
            <h2 class="card-heading" tabindex="-1">
              <Lock class="icon-18 emerald-icon" />
              <span>7. Data Security &amp; Storage Architecture</span>
            </h2>
            <ul class="styled-list">
              <li>Signed-in API requests are limited to the caller's own rows. A partner can see a limited progress summary only after a confirmed pairing, and cannot read the other person's check-ins directly.</li>
              <li>On this device, habit data is stored in plain browser storage until it syncs. It is not an encrypted local ledger.</li>
              <li>Network access uses HTTPS.</li>
              <li>Bearer tokens are verified on protected API requests, and the token subject has to match the account being changed.</li>
            </ul>
          </section>

          <!-- Section 8 -->
          <section id="contact" class="legal-card">
            <h2 class="card-heading" tabindex="-1">
              <Eye class="icon-18 amber-icon" />
              <span>8. Contact Us &amp; Data Protection Inquiries</span>
            </h2>
            <p>
              For questions about this Privacy Policy or your personal information, contact Habuilt.
            </p>
            <div class="contact-box">
              <div><strong style="color: var(--text-primary);">Data Controller:</strong> Habuilt Inc.</div>
              <div><strong style="color: var(--text-primary);">Email:</strong> <a href="mailto:privacy@habuilt.com" class="accent-link">privacy@habuilt.com</a></div>
              <div><strong style="color: var(--text-primary);">Platform:</strong> Habuilt Operating System (habuilt.com)</div>
            </div>
          </section>
        </article>
      </div>

      <!-- Footer -->
      <footer class="legal-footer">
        <p>&copy; {{ new Date().getFullYear() }} Habuilt Technologies. All rights reserved. • <a href="/terms">Terms of Service</a> • <a href="/disclaimer">Wellness Disclaimer</a></p>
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
  left: 20%;
  width: 500px;
  height: 500px;
  background: rgba(245, 158, 11, 0.05);
}
.glow-emerald {
  top: 35%;
  right: -100px;
  width: 600px;
  height: 600px;
  background: rgba(16, 185, 129, 0.05);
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
.emerald-pill {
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
  padding: 12px 8px;
  min-height: 44px;
  cursor: pointer;
}
.toc-sidebar[open] .toc-title {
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
  scroll-margin-top: 100px;
  background: var(--surface-card);
  border: 1px solid var(--surface-border);
  border-radius: 22px;
  padding: 28px;
  font-size: 16px;
  line-height: 1.7;
  color: var(--text-primary);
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

.styled-ol {
  margin: 10px 0;
  padding-left: 20px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.callout-box {
  padding: 18px;
  border-radius: 16px;
  font-size: 16px;
  line-height: 1.6;
  margin: 16px 0;
}
.emerald-box {
  background: var(--page-bg);
  border: 1px solid var(--surface-border);
  color: var(--text-primary);
}
.rose-box {
  background: #FFF8F4;
  border: 1px solid var(--surface-border);
  color: var(--text-primary);
}
.callout-title {
  font-weight: 700;
  font-size: 13px;
  margin-bottom: 6px;
  color: var(--text-primary);
}

.proc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 14px;
  margin-top: 14px;
}
.proc-card {
  padding: 14px;
  border-radius: 14px;
  background: var(--page-bg);
  border: 1px solid var(--surface-border);
}
.proc-name {
  font-weight: 700;
  color: var(--text-primary);
  font-size: 13px;
}
.proc-desc {
  color: var(--text-secondary);
  font-size: 11.5px;
  margin-top: 4px;
}

.contact-box {
  padding: 16px;
  border-radius: 14px;
  background: var(--page-bg);
  border: 1px solid var(--surface-border);
  font-size: 12.5px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 14px;
}
.accent-link {
  color: var(--text-primary);
  text-decoration: underline;
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  min-width: 44px;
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
.accent-link:focus-visible,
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
