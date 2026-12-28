import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const modal = readFileSync(new URL('../../resources/js/Components/UI/CalmModalShell.vue', import.meta.url), 'utf8');
const dashboard = readFileSync(new URL('../../resources/js/Pages/Dashboard.vue', import.meta.url), 'utf8');
const motion = readFileSync(new URL('../../resources/js/lib/calmMotion.js', import.meta.url), 'utf8');
const compactBar = readFileSync(new URL('../../resources/js/Components/Navigation/MobileCompactBar.vue', import.meta.url), 'utf8');
const headers = readFileSync(new URL('../../deploy/nginx/security-headers.conf', import.meta.url), 'utf8');

test('CalmModalShell enforces accessible dialog focus, calm tokens, and reduced-motion guards', () => {
  assert.match(modal, /<Teleport to="body">/);
  assert.match(modal, /role="dialog"/);
  assert.match(modal, /aria-modal="true"/);
  assert.match(modal, /useDialogFocus/);
  assert.match(modal, /event\.key === 'Escape'/);
  assert.match(modal, /keepTabInside/);
  assert.match(modal, /var\(--radius-hero,\s*24px\)/);
  assert.match(modal, /var\(--surface-1\)/);
  assert.match(modal, /var\(--hairline\)/);
  assert.match(modal, /safe-area-inset-bottom/);
  assert.match(modal, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(modal, /#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(modal, /transition:\s*(?:all|width)\b/i);
});

test('Dashboard shell includes desktop Insights pill, GSAP sliding tab pill, and dark mobile bar tokens', () => {
  assert.match(dashboard, /calm-header-actions/);
  assert.match(dashboard, /calm-insights-btn/);
  assert.match(dashboard, /@media \(min-width: 1024px\)\s*\{\s*\.calm-insights-btn\s*\{\s*display:\s*inline-flex;/);
  assert.match(dashboard, /calm-tab-pill/);
  assert.match(dashboard, /createMotionContext/);
  assert.match(dashboard, /moveTabPill/);
  assert.match(dashboard, /calmTabsCtx\?\.revert\(\)/);
  assert.match(dashboard, /background:\s*var\(--surface-1\);/);
  assert.doesNotMatch(dashboard, /background:\s*#fbfcf8/i);
  assert.match(motion, /export function moveTabPill/);
  assert.match(motion, /prefersReducedMotion\(\)/);
  assert.match(motion, /duration:\s*0\.24/);
  assert.match(motion, /ease:\s*'power3\.out'/);
  const appCss = readFileSync(new URL('../../resources/css/app.css', import.meta.url), 'utf8');
  assert.match(appCss, /\*:not\(\.calm-tab-pill\)[\s\S]{0,120}transform:\s*none\s*!important/);
});

test('MobileCompactBar aligns with calm 3-tier tokens and removes legacy navy/executive rules', () => {
  assert.doesNotMatch(compactBar, /Executive Bar|mcb--dark|#090d16|#0f172a|#(?:fff|ffffff)\b/i);
  assert.doesNotMatch(compactBar, /transition:\s*(?:all|width)\b/i);
  assert.match(compactBar, /prefers-reduced-motion:\s*reduce/);
  assert.match(compactBar, /var\(--glass-bg\)/);
  assert.match(compactBar, /var\(--surface-1\)/);
  assert.match(compactBar, /var\(--ink-1\)/);
});

test('nginx security-headers drops Google Fonts now that Geist and JetBrains Mono are self-hosted', () => {
  assert.doesNotMatch(headers, /fonts\.googleapis\.com|fonts\.gstatic\.com/);
  assert.match(headers, /font-src 'self' data:;/);
});
