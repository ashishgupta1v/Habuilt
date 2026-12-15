import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const authVue = readFileSync(new URL('../../resources/js/Pages/Auth.vue', import.meta.url), 'utf8');
const modalVue = readFileSync(new URL('../../resources/js/Components/Modals/AppInstallModal.vue', import.meta.url), 'utf8');
const appConfig = readFileSync(new URL('../../resources/js/config/appConfig.js', import.meta.url), 'utf8');
const nginxConf = readFileSync(new URL('../../deploy/nginx/habuilt.conf', import.meta.url), 'utf8');
const swJs = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
const androidWorkflow = readFileSync(new URL('../../.github/workflows/android-build.yml', import.meta.url), 'utf8');

test('homepage exposes signed Android APK download and aligns install modal', () => {
  assert.match(appConfig, /https:\/\/habuilt\.com\/downloads\/habuilt\.apk/);
  assert.match(authVue, /Download Android app/);
  assert.match(authVue, /download="Habuilt\.apk"/);
  assert.match(authVue, /openInstallModal\('android'/);
  assert.doesNotMatch(modalVue, /qrserver\.com/);
  assert.match(modalVue, /import\('qrcode'\)/);
  assert.match(modalVue, /btn--primary-action btn--apk-download/);
  assert.match(modalVue, /download="Habuilt\.apk"/);
  assert.match(nginxConf, /application\/vnd\.android\.package-archive/);
  assert.match(nginxConf, /location \^~ \/downloads\//);
  assert.match(swJs, /url\.pathname\.startsWith\('\/downloads\/'\)/);
  assert.match(androidWorkflow, /contents:\s*write/);
  assert.match(androidWorkflow, /\/var\/www\/Habuilt\/public\/downloads\/habuilt\.apk/);
  assert.match(androidWorkflow, /gh release upload latest-build/);
});
