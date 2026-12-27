import { ref, onMounted } from 'vue';
import {
  getAudioContext,
  getFeedbackMode,
  getFeedbackProfile,
  getSoundVolume,
  isSoundEnabled,
  setFeedbackMode as persistFeedbackMode,
  setFeedbackProfile as persistFeedbackProfile,
  triggerSafeVibrate,
} from '@/lib/soundEffects';

const SOUND_PROFILES = [
  { id: 'zen', name: 'Quiet bell', icon: '🧘', desc: 'Soft warm harmonic chime' },
  { id: 'click', name: 'Crisp tap', icon: '⌨️', desc: 'Short subtle click impulse' },
  { id: 'arcade', name: 'Bright triad', icon: '✨', desc: 'Light ascending 3-note chime' },
  { id: 'bubble', name: 'Soft pop', icon: '🫧', desc: 'Gentle upward sweep pop' },
];

const FEEDBACK_MODES = [
  { id: 'rich', name: 'Sound & Haptic', icon: '🔊' },
  { id: 'haptic', name: 'Haptic Only', icon: '📳' },
  { id: 'silent', name: 'Silent', icon: '🔇' },
];

const activeSoundProfile = ref('zen');
const activeFeedbackMode = ref('rich');

export function useAudioHapticFeedback() {
  onMounted(() => {
    activeSoundProfile.value = getFeedbackProfile();
    activeFeedbackMode.value = getFeedbackMode();
  });

  function setSoundProfile(profileId) {
    if (SOUND_PROFILES.some((p) => p.id === profileId)) {
      activeSoundProfile.value = persistFeedbackProfile(profileId);
      playSound(profileId);
    }
  }

  function setFeedbackMode(modeId) {
    if (FEEDBACK_MODES.some((m) => m.id === modeId)) {
      activeFeedbackMode.value = persistFeedbackMode(modeId);
      if (modeId !== 'silent') {
        triggerHaptic('light');
      }
    }
  }

  function triggerHaptic(type = 'light') {
    const patterns = {
      light: [12],
      micro: [12],
      checklist: [12],
      timerComplete: [12, 50, 12, 50, 24],
      focusComplete: [12, 50, 12, 50, 24],
      medium: [18],
      success: [12, 35, 20],
      warning: [25, 40, 25],
    };
    triggerSafeVibrate(patterns[type] || [12]);
  }

  function playSound(overrideProfile = null) {
    if (!isSoundEnabled()) return;
    const volume = getSoundVolume();
    if (volume <= 0.001) return;

    const ctx = getAudioContext();
    if (!ctx) return;

    const profile = overrideProfile || getFeedbackProfile();
    const now = ctx.currentTime;

    try {
      if (profile === 'zen') {
        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        const gain = ctx.createGain();
        osc1.type = 'sine';
        osc1.frequency.setValueAtTime(432, now);
        osc1.frequency.exponentialRampToValueAtTime(430, now + 0.6);
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(528, now);
        osc2.frequency.exponentialRampToValueAtTime(526, now + 0.6);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.18 * volume, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(ctx.destination);
        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.7);
        osc2.stop(now + 0.7);
      } else if (profile === 'click') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1400, now);
        osc.frequency.exponentialRampToValueAtTime(300, now + 0.035);
        gain.gain.setValueAtTime(0.22 * volume, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.04);
      } else if (profile === 'arcade') {
        const notes = [523.25, 659.25, 783.99];
        notes.forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const noteStart = now + idx * 0.055;
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, noteStart);
          gain.gain.setValueAtTime(0.001, noteStart);
          gain.gain.linearRampToValueAtTime(0.16 * volume, noteStart + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, noteStart + 0.16);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(noteStart);
          osc.stop(noteStart + 0.18);
        });
      } else if (profile === 'bubble') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(820, now + 0.065);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.2 * volume, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.1);
      }
    } catch {}
  }

  function triggerCelebrationFeedback() {
    triggerHaptic('success');
    playSound();
  }

  function triggerTimerLaunchFeedback() {
    triggerHaptic('medium');
    playSound('click');
  }

  return {
    SOUND_PROFILES,
    FEEDBACK_MODES,
    activeSoundProfile,
    activeFeedbackMode,
    setSoundProfile,
    setFeedbackMode,
    playSound,
    triggerHaptic,
    triggerCelebrationFeedback,
    triggerTimerLaunchFeedback,
  };
}
