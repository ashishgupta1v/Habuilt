// Web Audio API Procedural Sound Synthesis & Unified Audio/Haptic Preferences for Habuilt.
// 100% offline, 0 external audio assets, zero latency, ultra-lightweight.

export const AUDIO_PREFS_STORAGE_KEY = 'habuilt_audio_prefs';
const VALID_MODES = ['rich', 'haptic', 'silent'];
const VALID_CHIME_PROFILES = ['epic', 'zen', 'minimal'];
const VALID_FEEDBACK_PROFILES = ['zen', 'click', 'arcade', 'bubble'];
const PROFILE_ALIAS = { calm: 'zen', short: 'minimal', bright: 'epic' };

let audioCtx = null;

function clampVolume(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0.75;
  return Math.max(0, Math.min(1, parsed));
}

function normalizeChimeProfile(value) {
  const raw = String(value || '').trim().toLowerCase();
  const mapped = PROFILE_ALIAS[raw] || raw;
  return VALID_CHIME_PROFILES.includes(mapped) ? mapped : 'epic';
}

function normalizeFeedbackProfile(value) {
  const raw = String(value || '').trim().toLowerCase();
  return VALID_FEEDBACK_PROFILES.includes(raw) ? raw : 'zen';
}

function normalizeMode(value) {
  const raw = String(value || '').trim().toLowerCase();
  return VALID_MODES.includes(raw) ? raw : 'rich';
}

function defaultPrefs() {
  return {
    mode: 'rich',
    volume: 0.75,
    profile: 'epic',
    feedbackProfile: 'zen',
  };
}

/**
 * Read unified audio/haptic preferences, falling back to legacy keys once if needed.
 */
export function getAudioPrefs() {
  if (typeof localStorage === 'undefined') return defaultPrefs();

  try {
    const raw = localStorage.getItem(AUDIO_PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return {
          mode: normalizeMode(parsed.mode),
          volume: clampVolume(parsed.volume),
          profile: normalizeChimeProfile(parsed.profile),
          feedbackProfile: normalizeFeedbackProfile(parsed.feedbackProfile),
        };
      }
    }
  } catch {
    // Fall through to legacy keys
  }

  try {
    const legacyEnabled = localStorage.getItem('habuilt.sound_effects.enabled');
    const legacyMode = localStorage.getItem('habuilt_feedback_mode');
    const legacyVol = localStorage.getItem('habuilt.sound_effects.volume');
    const legacyProfile = localStorage.getItem('habuilt.sound_effects.profile');
    const legacyFeedbackProfile = localStorage.getItem('habuilt_sound_profile');

    let mode = 'rich';
    if (legacyMode && VALID_MODES.includes(legacyMode)) {
      mode = legacyMode;
    } else if (legacyEnabled === 'false') {
      mode = 'haptic';
    }

    return {
      mode,
      volume: legacyVol !== null ? clampVolume(legacyVol) : 0.75,
      profile: normalizeChimeProfile(legacyProfile),
      feedbackProfile: normalizeFeedbackProfile(legacyFeedbackProfile),
    };
  } catch {
    return defaultPrefs();
  }
}

export function setAudioPrefs(patch = {}) {
  const current = getAudioPrefs();
  const next = {
    mode: patch.mode !== undefined ? normalizeMode(patch.mode) : current.mode,
    volume: patch.volume !== undefined ? clampVolume(patch.volume) : current.volume,
    profile: patch.profile !== undefined ? normalizeChimeProfile(patch.profile) : current.profile,
    feedbackProfile: patch.feedbackProfile !== undefined
      ? normalizeFeedbackProfile(patch.feedbackProfile)
      : current.feedbackProfile,
  };
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(AUDIO_PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }
  return next;
}

export function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioCtx) {
    audioCtx = new AudioContextClass();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function getFeedbackMode() {
  return getAudioPrefs().mode;
}

export function setFeedbackMode(mode) {
  return setAudioPrefs({ mode }).mode;
}

export function isSoundEnabled() {
  return getAudioPrefs().mode === 'rich';
}

export function setSoundEnabled(enabled) {
  const current = getAudioPrefs();
  if (enabled) {
    setAudioPrefs({ mode: 'rich' });
  } else {
    setAudioPrefs({ mode: current.mode === 'silent' ? 'silent' : 'haptic' });
  }
}

export function toggleSound() {
  const current = isSoundEnabled();
  setSoundEnabled(!current);
  return !current;
}

export function isHapticEnabled() {
  return getAudioPrefs().mode !== 'silent';
}

export function triggerSafeVibrate(pattern = [12]) {
  if (!isHapticEnabled()) return false;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  try {
    navigator.vibrate(pattern);
    return true;
  } catch {
    return false;
  }
}

export function getSoundVolume() {
  return getAudioPrefs().volume;
}

export function setSoundVolume(volume) {
  return setAudioPrefs({ volume }).volume;
}

export function getSoundProfile() {
  return getAudioPrefs().profile;
}

export function setSoundProfile(profile) {
  return setAudioPrefs({ profile }).profile;
}

export function getFeedbackProfile() {
  return getAudioPrefs().feedbackProfile;
}

export function setFeedbackProfile(feedbackProfile) {
  return setAudioPrefs({ feedbackProfile }).feedbackProfile;
}

/**
 * Procedural crystal chime for shared anchor sync.
 */
export function playSharedAnchorSync() {
  if (!isSoundEnabled()) return;
  const volume = getSoundVolume();
  if (volume <= 0.001) return;

  const profile = getSoundProfile();
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (profile === 'minimal') {
      const notes = [1567.98, 2093.0];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.06);
        gain.gain.setValueAtTime(0.001, now + idx * 0.06);
        gain.gain.exponentialRampToValueAtTime(0.18 * volume, now + idx * 0.06 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.06 + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.06);
        osc.stop(now + idx * 0.06 + 0.2);
      });
      return;
    }

    if (profile === 'zen') {
      const notes = [1046.5, 1567.98, 2093.0];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        gain.gain.setValueAtTime(0.001, now + idx * 0.1);
        gain.gain.exponentialRampToValueAtTime(0.14 * volume, now + idx * 0.1 + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.1 + 0.65);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 0.7);
      });
      return;
    }

    const notes = [1046.5, 1318.51, 1567.98, 2093.0];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.08);
      gain.gain.setValueAtTime(0.001, now + idx * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.24 * volume, now + idx * 0.08 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.08 + 0.48);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.08);
      osc.stop(now + idx * 0.08 + 0.52);
    });
  } catch (e) {
    console.debug('[Sound] SharedAnchorSync error:', e);
  }
}

/**
 * Procedural warm resonant bell chime for partner acknowledgement.
 */
export function playPartnerHighFive() {
  if (!isSoundEnabled()) return;
  const volume = getSoundVolume();
  if (volume <= 0.001) return;

  const profile = getSoundProfile();
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (profile === 'minimal') {
      [440, 659.25].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now + idx * 0.07);
        gain.gain.setValueAtTime(0.001, now + idx * 0.07);
        gain.gain.exponentialRampToValueAtTime(0.18 * volume, now + idx * 0.07 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.07 + 0.2);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.07);
        osc.stop(now + idx * 0.07 + 0.22);
      });
      return;
    }

    if (profile === 'zen') {
      [220, 329.63].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.15 * volume, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 1.45);
      });
      return;
    }

    const frequencies = [220, 440, 659.25, 880];
    frequencies.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime((0.2 / (i + 1)) * volume, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.3);
    });
  } catch (e) {
    console.debug('[Sound] PartnerHighFive error:', e);
  }
}

/**
 * Procedural warm marimba pulse for preset encouragements.
 */
export function playPartnerEmote() {
  if (!isSoundEnabled()) return;
  const volume = getSoundVolume();
  if (volume <= 0.001) return;

  const profile = getSoundProfile();
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    if (profile === 'minimal') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.16 * volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
      return;
    }

    const notes = profile === 'zen' ? [523.25, 659.25] : [587.33, 880];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = profile === 'zen' ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.09);
      gain.gain.setValueAtTime(0.001, now + i * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.18 * volume, now + i * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.09 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.09);
      osc.stop(now + i * 0.09 + 0.4);
    });
  } catch (e) {
    console.debug('[Sound] PartnerEmote error:', e);
  }
}

/**
 * Procedural gentle two-tone ping for partner nudges.
 */
export function playPartnerNudge() {
  if (!isSoundEnabled()) return;
  const volume = getSoundVolume();
  if (volume <= 0.001) return;

  const profile = getSoundProfile();
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = profile === 'minimal' ? [1046.5] : [698.46, 1046.5];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.2 * volume, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.12 + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.45);
    });
  } catch (e) {
    console.debug('[Sound] PartnerNudge error:', e);
  }
}

/**
 * Preview/audition a sound cue.
 */
export function testSoundEffect(cueType = 'anchor') {
  if (cueType === 'highfive') {
    playPartnerHighFive();
  } else if (cueType === 'emote') {
    playPartnerEmote();
  } else if (cueType === 'nudge') {
    playPartnerNudge();
  } else {
    playSharedAnchorSync();
  }
}
