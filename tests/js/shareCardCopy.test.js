import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const share = fs.readFileSync('resources/js/Components/Modals/ShareScorecardModal.vue', 'utf8');
const partner = fs.readFileSync('resources/js/Components/Modals/PartnerSyncModal.vue', 'utf8');

test('the share image no longer uses the old poster language', () => {
  for (const phrase of ['Warrior', 'WARRIOR', 'Habits Crushed', 'Daily Mastery', 'Crushed', '#C8A456', '#060a14']) {
    assert.equal(share.includes(phrase), false, phrase);
  }
  assert.match(share, /#F7F8F2/);
  assert.match(share, /#0C110D/);
  assert.match(share, /Kept today/);
  assert.match(share, /partnerDay\?\.status === 'kept'/);
  assert.match(share, /partnerDay\?\.date/);
  for (const hidden of ['partnerPoints', 'alignmentScore', 'sharedAnchors']) {
    assert.equal(share.includes(hidden), false, hidden);
  }
});

test('the partner view distinguishes the two statuses and an unavailable response', () => {
  assert.match(partner, /'Kept'/);
  assert.match(partner, /'Not yet'/);
  assert.match(partner, /'Status unavailable'/);
  assert.doesNotMatch(partner, /partnerPresence|sharedAnchors|alignmentScore|currentWindow/);
});
