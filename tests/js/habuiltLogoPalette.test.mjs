import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const vue = readFileSync(new URL('../../resources/js/Components/Brand/HabuiltLogo.vue', import.meta.url), 'utf8');
const faviconSvg = readFileSync(new URL('../../public/favicon.svg', import.meta.url), 'utf8');
const indexHtml = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const bladeHtml = readFileSync(new URL('../../resources/views/app.blade.php', import.meta.url), 'utf8');

test('logo keeps the H and uses lime plus charcoal', () => {
  assert.match(vue, /#0C110D/i);
  assert.match(vue, /#D9F27A/i);
  assert.match(vue, /Habuilt/);
  assert.doesNotMatch(vue, /#00B4A0|#00E5C9|#FF6B35/i);
});

test('favicon and layouts use the lime plus charcoal brand mark without legacy navy or teal', () => {
  assert.match(faviconSvg, /#0C110D/i);
  assert.match(faviconSvg, /#D9F27A/i);
  assert.doesNotMatch(faviconSvg, /#0f172a|#082f49|#34d399|#22d3ee/i);
  assert.ok(existsSync(new URL('../../public/favicon.ico', import.meta.url)));
  assert.ok(existsSync(new URL('../../public/icons/icon-96x96.png', import.meta.url)));
  assert.ok(existsSync(new URL('../../public/icons/apple-touch-icon.png', import.meta.url)));
  for (const html of [indexHtml, bladeHtml]) {
    assert.match(html, /href="\/favicon\.svg\?v=20261215"/);
    assert.match(html, /href="\/favicon\.ico\?v=20261215"/);
    assert.match(html, /href="\/icons\/icon-96x96\.png\?v=20261215"/);
    assert.match(html, /href="\/icons\/apple-touch-icon\.png\?v=20261215"/);
  }
});
