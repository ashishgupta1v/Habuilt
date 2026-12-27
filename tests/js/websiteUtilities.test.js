import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  CHANGELOG_ENTRIES,
  HELP_FAQ_ITEMS,
  filterHelpFaq,
} from '../../resources/js/lib/changelog.js';

test('CHANGELOG_ENTRIES covers recent releases in calm plain English with zero jargon', () => {
  assert.ok(CHANGELOG_ENTRIES.length >= 6);
  for (const entry of CHANGELOG_ENTRIES) {
    assert.ok(entry.date && entry.title && entry.summary);
    assert.ok(Array.isArray(entry.items) && entry.items.length > 0);
    const blob = `${entry.title} ${entry.summary} ${entry.items.join(' ')}`;
    assert.doesNotMatch(blob, /\b(ledger|reconciliation|supabase|commit|sha)\b/i);
    assert.doesNotMatch(blob, /\b[0-9a-f]{7,40}\b/);
  }
});

test('filterHelpFaq returns matching answers case-insensitively and empty array when unmatched', () => {
  assert.equal(filterHelpFaq(HELP_FAQ_ITEMS, '').length, HELP_FAQ_ITEMS.length);
  const offline = filterHelpFaq(HELP_FAQ_ITEMS, 'OFFLINE');
  assert.ok(offline.some((item) => item.id === 'faq-offline'));
  const partner = filterHelpFaq(HELP_FAQ_ITEMS, 'kept or not yet');
  assert.ok(partner.some((item) => item.id === 'faq-partner'));
  assert.equal(filterHelpFaq(HELP_FAQ_ITEMS, 'zzzz-no-such-topic').length, 0);
});

test('Help.vue and Changelog.vue obey calm tokens and accessible controls', () => {
  const helpSrc = fs.readFileSync('resources/js/Pages/Help.vue', 'utf8');
  const changelogSrc = fs.readFileSync('resources/js/Pages/Changelog.vue', 'utf8');

  for (const src of [helpSrc, changelogSrc]) {
    assert.doesNotMatch(src, /#(?:fff|ffffff)\b/i);
    assert.doesNotMatch(src, /transition\s*:\s*(?:all|width)\b/i);
  }
  assert.match(helpSrc, /aria-pressed="previewStatus === 'kept'"/);
  assert.match(helpSrc, /aria-live="polite"/);
  assert.match(helpSrc, /prefers-reduced-motion:\s*reduce/);
  assert.match(helpSrc, /href="\/downloads\/habuilt\.apk"/);
  assert.doesNotMatch(helpSrc, /\b(ledger|reconciliation|supabase)\b/i);
});
