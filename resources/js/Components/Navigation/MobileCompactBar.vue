<script setup>
import { ref, computed } from 'vue';
import HabuiltLogo from '@/Components/Brand/HabuiltLogo.vue';
import {
  Flame,
  Award,
  Clock,
  Check,
  Sparkles,
  Sun,
  Moon,
  Plane,
  Share2,
  Bell,
  BellOff,
  MapPin,
  Calendar,
  Search,
  Users,
  Sliders,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  X,
  Heart,
  LogOut,
  MessageSquare,
} from 'lucide-vue-next';

const props = defineProps({
  timeGreeting: { type: Object, required: true },
  performanceGrade: { type: Object, required: true },
  systemStreak: { type: Object, required: true },
  availableWallet: { type: Number, default: 0 },
  todayPoints: { type: Number, default: 0 },
  todayCompletedCount: { type: Number, default: 0 },
  totalHabits: { type: Number, default: 0 },
  isCurrentMonth: { type: Boolean, default: true },
  currentDay: { type: Number, default: 1 },
  upNextHabitInfo: { type: Object, default: null },
  hasCompletedDay: { type: Function, required: true },
  displayName: { type: String, default: '' },
  travelMode: { type: Boolean, default: false },
  dayType: { type: String, default: 'home' },
  dayTypeLabel: { type: String, default: 'Home' },
  notificationsSupported: { type: Boolean, default: false },
  dueNowNotificationsEnabled: { type: Boolean, default: false },
  tierThresholds: { type: Object, default: () => ({ floor: 4, half: 8, full: 15, target: 15 }) },
  zenMode: { type: Boolean, default: false },
  isGuestActive: { type: Boolean, default: false },
});

const emit = defineEmits([
  'toggle-up-next',
  'toggle-zen',
  'toggle-travel',
  'share-scorecard',
  'toggle-notifications',
  'open-spotlight',
  'open-calendar-sync',
  'open-partner-sync',
  'open-partner-pair',
  'open-protocol-wizard',
  'sign-out',
]);

const isExpanded = ref(false);
const isToolsOpen = ref(false);

const autoProtocolBadge = computed(() => {
  const pts = props.todayPoints;
  const tiers = props.tierThresholds || { floor: 4, half: 8, full: 15, target: 15 };
  if (pts >= tiers.full) return { label: 'Full', class: 'mcb-auto-badge--full' };
  if (pts >= tiers.half)  return { label: 'Half', class: 'mcb-auto-badge--half' };
  if (pts >= tiers.floor)  return { label: 'Floor', class: 'mcb-auto-badge--floor' };
  return { label: `${pts}/${tiers.target}p`, class: 'mcb-auto-badge--base' };
});
</script>

<template>
  <header class="mobile-compact-bar mcb--light">
    <!-- Slim 52px Compact Header Bar -->
    <div class="mcb-primary-bar">
      <!-- Left: Brand Logo & User Grade -->
      <div class="mcb-identity" @click="isExpanded = !isExpanded">
        <HabuiltLogo size="xs" :with-text="false" class="mcb-brand-icon" />
        <span class="mcb-user-name">{{ displayName || timeGreeting?.name || 'User' }}</span>
        <span v-if="performanceGrade.grade" class="grade-badge mcb-grade" :class="performanceGrade.class">{{ performanceGrade.grade }}</span>
      </div>

      <!-- Center: Combined Streak & Protocol Progress Pill -->
      <div class="mcb-combined-pill" @click="isExpanded = !isExpanded" :title="`Streak: ${systemStreak.current}d | Points: ${todayPoints}/${tierThresholds.target}p`">
        <Flame class="icon-xs icon-flame" />
        <span class="mono-num">{{ systemStreak.current }}d</span>
        <span class="mono-num">{{ todayPoints }}/{{ tierThresholds.target }}p</span>
      </div>

      <!-- Right: Quick Tools & Expand Drawer Triggers -->
      <div class="mcb-actions">
        <!-- Quick Tools Menu Trigger -->
        <button
          type="button"
          class="mcb-btn mcb-btn--tools"
          :class="{ 'mcb-btn--active': isToolsOpen }"
          @click="isToolsOpen = !isToolsOpen"
          title="Quick Tools & Actions"
          aria-label="Open Tools Menu"
        >
          <MoreHorizontal class="icon-xs" />
        </button>

        <!-- Expand / Collapse HUD Indicator -->
        <button
          type="button"
          class="mcb-btn mcb-btn--expand"
          :class="{ 'mcb-btn--expand-open': isExpanded }"
          @click="isExpanded = !isExpanded"
          :title="isExpanded ? 'Collapse HUD' : 'Expand Live HUD & UP NEXT'"
          aria-label="Toggle Quick HUD"
        >
          <ChevronDown class="icon-xs mcb-expand-arrow" />
        </button>
      </div>
    </div>

    <!-- Expandable Quick HUD Drawer -->
    <Transition name="hud-slide">
      <div v-if="isExpanded" class="mcb-expanded-drawer">
        <!-- Progress Bar & Secondary Stats -->
        <div class="mcb-expanded-row">
          <div class="mcb-progress-meta">
            <span class="mcb-progress-label">Today's Progress</span>
            <span class="mcb-progress-count mono-num">{{ todayCompletedCount }}/{{ totalHabits }} Completed</span>
          </div>
          <div class="mcb-progress-track">
            <div
              class="mcb-progress-fill"
              :style="{ width: `${totalHabits > 0 ? Math.min(100, Math.round((todayCompletedCount / totalHabits) * 100)) : 0}%` }"
            ></div>
          </div>
          <div class="mcb-drawer-stats">
            <span class="mcb-wallet-pill" :title="`Reward Vault: ${availableWallet} points`">
              <Award class="icon-xs icon-vault-gold" /> {{ availableWallet }} pts
            </span>
            <span class="mcb-pts-pill">
              {{ todayPoints }} pts today
            </span>
          </div>
        </div>

        <!-- Live UP NEXT Habit Action Strip -->
        <div
          v-if="isCurrentMonth && upNextHabitInfo && !hasCompletedDay(upNextHabitInfo.habit, currentDay)"
          class="mcb-upnext-card"
          @click="emit('toggle-up-next', upNextHabitInfo.habit, currentDay)"
        >
          <div class="mcb-upnext-left">
            <span class="mcb-upnext-tag" :class="{ 'mcb-upnext-tag--due': upNextHabitInfo.status === 'due' }">
              <Clock class="icon-xs" /> {{ upNextHabitInfo.shortBadge }}
            </span>
            <span class="mcb-upnext-name">{{ upNextHabitInfo.habit.name }}</span>
          </div>
          <button type="button" class="mcb-upnext-btn" @click.stop="emit('toggle-up-next', upNextHabitInfo.habit, currentDay)">
            <Check class="icon-xs" />
            <span>Mark Done (+{{ upNextHabitInfo.habit.points }}p)</span>
          </button>
        </div>
      </div>
    </Transition>

    <!-- Tools Bottom Sheet / Dropdown -->
    <Teleport to="body">
      <Transition name="tools-fade">
        <div v-if="isToolsOpen" class="mcb-tools-overlay" @click.self="isToolsOpen = false">
          <div class="mcb-tools-sheet">
            <div class="mcb-tools-grabber"></div>
            <div class="mcb-tools-header">
              <span class="mcb-tools-title">Quick Actions & Integrations</span>
              <button type="button" class="mcb-tools-close" @click="isToolsOpen = false" aria-label="Close tools">
                <X class="icon-xs" />
              </button>
            </div>

            <div class="mcb-tools-grid">

              <button type="button" class="mcb-tool-item" @click="emit('toggle-travel'); isToolsOpen = false;">
                <div class="mcb-tool-icon icon-sky"><Plane v-if="travelMode" class="icon-sm" /><Calendar v-else class="icon-sm" /></div>
                <span>{{ dayTypeLabel }}</span>
              </button>

              <button type="button" class="mcb-tool-item" @click="emit('open-spotlight'); isToolsOpen = false;">
                <div class="mcb-tool-icon icon-amber"><Search class="icon-sm" /></div>
                <span>Command (⌘K)</span>
              </button>

              <a
                href="https://zoeticoach.com/join/vikas"
                target="_blank"
                rel="noopener noreferrer"
                class="mcb-tool-item"
                @click="isToolsOpen = false"
              >
                <div class="mcb-tool-icon" style="color: #25D366; background: rgba(37, 211, 102, 0.15);"><MessageSquare class="icon-sm" /></div>
                <span>Ask a coach</span>
              </a>

              <button type="button" class="mcb-tool-item" @click="emit('share-scorecard'); isToolsOpen = false;">
                <div class="mcb-tool-icon icon-sky"><Share2 class="icon-sm" /></div>
                <span>Share Card</span>
              </button>

              <button type="button" class="mcb-tool-item" @click="emit('open-calendar-sync'); isToolsOpen = false;">
                <div class="mcb-tool-icon icon-indigo"><Calendar class="icon-sm" /></div>
                <span>Calendar Sync</span>
              </button>

              <button type="button" class="mcb-tool-item" @click="emit('open-partner-sync'); isToolsOpen = false;">
                <div class="mcb-tool-icon icon-rose"><Users class="icon-sm" /></div>
                <span>Partner Sync</span>
              </button>

              <button type="button" class="mcb-tool-item" @click="emit('open-partner-pair'); isToolsOpen = false;">
                <div class="mcb-tool-icon text-rose-400"><Heart class="icon-sm" /></div>
                <span>Pair Invite</span>
              </button>

              <button type="button" class="mcb-tool-item" @click="emit('open-protocol-wizard'); isToolsOpen = false;">
                <div class="mcb-tool-icon icon-violet"><Sliders class="icon-sm" /></div>
                <span>Protocols</span>
              </button>

              <button
                v-if="notificationsSupported"
                type="button"
                class="mcb-tool-item"
                @click="emit('toggle-notifications'); isToolsOpen = false;"
              >
                <div class="mcb-tool-icon" :class="dueNowNotificationsEnabled ? 'icon-amber' : 'text-slate-400'">
                  <Bell v-if="dueNowNotificationsEnabled" class="icon-sm" />
                  <BellOff v-else class="icon-sm" />
                </div>
                <span>{{ dueNowNotificationsEnabled ? 'Alerts On' : 'Alerts Off' }}</span>
              </button>

              <button type="button" class="mcb-tool-item" @click="emit('toggle-zen'); isToolsOpen = false;">
                <div class="mcb-tool-icon" :class="zenMode ? 'text-amber-400' : 'text-slate-400'">
                  <Eye v-if="zenMode" class="icon-sm" />
                  <EyeOff v-else class="icon-sm" />
                </div>
                <span>{{ zenMode ? 'Exit Zen' : 'Zen Mode' }}</span>
              </button>

              <button type="button" class="mcb-tool-item mcb-tool-item--signout" @click="emit('sign-out'); isToolsOpen = false;">
                <div class="mcb-tool-icon text-rose-400"><LogOut class="icon-sm" /></div>
                <span>{{ isGuestActive ? 'Exit Guest' : 'Sign Out' }}</span>
              </button>
            </div>
          </div>
        </div>
      </Transition>
    </Teleport>
  </header>
</template>

<style scoped>
.mobile-compact-bar {
  position: sticky;
  top: 0;
  z-index: 80;
  width: 100%;
  box-sizing: border-box;
  padding-top: env(safe-area-inset-top, 0px) !important;
  padding-left: 0 !important;
  padding-right: 0 !important;
  padding-bottom: 0 !important;
  margin: 0 !important;
  background: var(--glass-bg);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-bottom: 1px solid var(--hairline);
  box-shadow: var(--card-elev-1);
  transition: background-color 0.2s cubic-bezier(0.16, 1, 0.3, 1), border-color 0.2s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease;
}

.mcb-brand-icon {
  flex-shrink: 0;
  margin-right: 2px;
}

@media (min-width: 768px) {
  .mobile-compact-bar {
    display: none !important;
  }
}

/* Slim 52px Primary Bar */
.mcb-primary-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 52px;
  padding: 0 12px;
  gap: 8px;
}

.mcb-identity {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  min-height: 44px;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
}

.mcb-user-name {
  font-size: 0.88rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  color: var(--ink-1);
  white-space: nowrap;
}

.mcb-grade {
  font-size: 0.65rem;
  padding: 1px 5px;
  border-radius: 5px;
  flex-shrink: 0;
}

.mcb-combined-pill {
  display: flex;
  align-items: center;
  gap: 5px;
  background: rgba(200, 164, 86, 0.12);
  border: 1px solid rgba(200, 164, 86, 0.28);
  border-radius: 999px;
  padding: 4px 10px;
  min-height: 32px;
  position: relative;
  font-size: 0.75rem;
  font-weight: 750;
  color: var(--brand-gold, #C8A456);
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  touch-action: manipulation;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}
.mcb-combined-pill::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  min-width: 100%;
  min-height: 44px;
}
.mcb--light .mcb-combined-pill {
  background: var(--accent, #D9F27A);
  border-color: transparent;
  color: var(--accent-ink);
}
.mcb-pill-dot {
  opacity: 0.5;
  font-size: 0.6rem;
}

.mcb-auto-badge {
  font-size: 0.68rem;
  font-weight: 750;
  padding: 2px 7px;
  border-radius: 999px;
  white-space: nowrap;
  letter-spacing: 0.02em;
}

.mcb-auto-badge--base {
  background: var(--surface-2);
  color: var(--ink-3);
  border: 1px solid var(--hairline);
}

.mcb-auto-badge--floor {
  background: color-mix(in srgb, var(--tier-light) 12%, transparent);
  color: var(--tier-light-ink);
  border: 1px solid color-mix(in srgb, var(--tier-light) 28%, transparent);
}

.mcb-auto-badge--half {
  background: color-mix(in srgb, var(--tier-solid) 12%, transparent);
  color: var(--tier-solid-ink);
  border: 1px solid color-mix(in srgb, var(--tier-solid) 28%, transparent);
}

.mcb-auto-badge--full {
  background: color-mix(in srgb, var(--tier-full) 14%, transparent);
  color: var(--tier-full-ink);
  border: 1px solid color-mix(in srgb, var(--tier-full) 32%, transparent);
}

.mcb-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.mcb-streak-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 750;
  background: color-mix(in srgb, var(--cat-nutrition) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--cat-nutrition) 24%, transparent);
  color: var(--cat-nutrition-ink);
}

.mcb-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  min-width: 32px;
  border-radius: var(--radius-sm, 8px);
  background: var(--surface-2);
  border: 1px solid var(--hairline);
  color: var(--ink-2);
  cursor: pointer;
  padding: 0;
  transition: transform 0.14s ease, background-color 0.14s ease, border-color 0.14s ease, color 0.14s ease;
  touch-action: manipulation;
  position: relative;
}

.mcb-btn::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  min-width: 44px;
  min-height: 44px;
}

.mcb-btn:active {
  transform: scale(0.92);
}

.mcb-btn--travel {
  width: auto;
  padding: 0 6px;
  gap: 3px;
}

.mcb-travel-text {
  font-size: 10px;
  font-weight: 700;
}

.mcb-btn--travel-active {
  background: color-mix(in srgb, var(--cat-work) 16%, transparent);
  border-color: color-mix(in srgb, var(--cat-work) 35%, transparent);
  color: var(--cat-work-ink);
}

.mcb-expand-arrow {
  transition: transform 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.mcb-btn--expand-open .mcb-expand-arrow {
  transform: rotate(180deg);
}

/* Expandable Drawer */
.mcb-expanded-drawer {
  padding: 8px 12px 10px;
  border-top: 1px solid var(--hairline);
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--surface-2);
}

.mcb-expanded-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.mcb-progress-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.72rem;
  color: var(--ink-3);
  font-weight: 600;
}

.mcb-progress-track {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: var(--hairline);
  overflow: hidden;
}

.mcb-progress-fill {
  height: 100%;
  background: var(--semantic-success);
  border-radius: 999px;
}

.mcb-drawer-stats {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.72rem;
  font-weight: 700;
}

.mcb-wallet-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--text-secondary, #3A4338);
}

.mcb-pts-pill {
  color: var(--text-primary, #0C110D);
}

/* Live UP NEXT Card */
.mcb-upnext-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--radius-sm, 8px);
  background: color-mix(in srgb, var(--semantic-success) 10%, var(--surface-1));
  border: 1px solid var(--semantic-success-border);
  cursor: pointer;
}

.mcb-upnext-left {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.mcb-upnext-tag {
  font-size: 13px;
  font-weight: 650;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--accent, #D9F27A);
  color: var(--accent-ink);
  white-space: nowrap;
}

.mcb-upnext-tag--due {
  background: color-mix(in srgb, var(--cat-nutrition) 18%, transparent);
  color: var(--cat-nutrition-ink);
}

.mcb-upnext-name {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-1);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mcb-upnext-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 6px;
  background: var(--accent, #D9F27A);
  color: var(--accent-ink, #0C110D);
  border: none;
  font-size: 13px;
  font-weight: 650;
  cursor: pointer;
  flex-shrink: 0;
  white-space: nowrap;
  min-height: 32px;
  padding: 6px 10px;
}
.mcb-upnext-btn:focus-visible {
  outline: 2px solid var(--text-primary, #0C110D);
  outline-offset: 2px;
}

/* Tools Sheet Overlay */
.mcb-tools-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  z-index: 2000;
  display: flex;
  align-items: flex-end;
  overscroll-behavior: contain;
}

.mcb-tools-sheet {
  position: relative;
  z-index: 2001;
  pointer-events: auto;
  width: 100%;
  max-height: min(76vh, 520px);
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  scrollbar-width: none;
  -ms-overflow-style: none;
  background: var(--surface-card);
  border-top: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 20px 20px 0 0;
  padding: 8px 16px calc(36px + env(safe-area-inset-bottom, 20px));
  display: flex;
  flex-direction: column;
  gap: 14px;
  box-shadow: 0 -10px 30px rgba(0, 0, 0, 0.15);
}

.mcb-tools-sheet::-webkit-scrollbar {
  display: none;
}

.mcb-tools-grabber {
  width: 36px;
  height: 4px;
  border-radius: 2px;
  background: rgba(0, 0, 0, 0.15);
  margin: 4px auto 0;
  flex-shrink: 0;
}

.mcb-tools-header {
  position: sticky;
  top: 0;
  z-index: 10;
  background: inherit;
  padding-top: 4px;
  padding-bottom: 4px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.mcb-tools-title {
  font-size: 0.85rem;
  font-weight: 800;
  letter-spacing: -0.01em;
  color: var(--ink-1);
}

.mcb-tools-close {
  position: relative;
  z-index: 1001;
  pointer-events: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 999px;
  background: var(--surface-2);
  border: none;
  color: var(--ink-2);
  cursor: pointer;
  touch-action: manipulation;
}

.mcb-tools-close::before {
  content: '';
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  min-width: 44px;
  min-height: 44px;
}

.mcb-tools-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.mcb-tool-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 12px 6px;
  border-radius: var(--radius-md, 12px);
  background: var(--surface-2);
  border: 1px solid var(--hairline);
  color: var(--ink-1);
  cursor: pointer;
  font-size: 0.72rem;
  font-weight: 600;
  text-align: center;
  transition: transform 0.14s ease, background-color 0.14s ease, border-color 0.14s ease;
}

.mcb-tool-item:active {
  transform: scale(0.94);
  background: var(--canvas);
}

.mcb-tool-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-1);
}

.text-rose-400 { color: var(--danger); }
.text-amber-400 { color: var(--cat-nutrition-ink); }
.text-slate-400 { color: var(--ink-2); }

/* Animations */
.hud-slide-enter-active,
.hud-slide-leave-active {
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease;
  transform-origin: top center;
}

.hud-slide-enter-from,
.hud-slide-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

.tools-fade-enter-active,
.tools-fade-leave-active {
  transition: opacity 0.2s ease;
}

.tools-fade-enter-from,
.tools-fade-leave-to {
  opacity: 0;
}

.tools-fade-enter-active .mcb-tools-sheet,
.tools-fade-leave-active .mcb-tools-sheet {
  transition: transform 0.24s cubic-bezier(0.16, 1, 0.3, 1);
}

.tools-fade-enter-from .mcb-tools-sheet,
.tools-fade-leave-to .mcb-tools-sheet {
  transform: translateY(100%);
}

@media (prefers-reduced-motion: reduce) {
  .mobile-compact-bar,
  .mcb-btn,
  .mcb-expand-arrow,
  .mcb-tool-item,
  .hud-slide-enter-active,
  .hud-slide-leave-active,
  .tools-fade-enter-active,
  .tools-fade-leave-active,
  .tools-fade-enter-active .mcb-tools-sheet,
  .tools-fade-leave-active .mcb-tools-sheet {
    transition: none;
    transform: none;
  }
}
</style>
