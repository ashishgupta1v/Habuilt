/**
 * Habuilt local speech synthesis helper (Web Speech API).
 * Offline-safe: zero external AI API calls or stored API keys.
 */

export const VOICE_PERSONAS = Object.freeze({
  clear: {
    id: 'clear',
    label: 'Clear',
    badge: 'Plain',
    rate: 1.05,
    pitch: 1.0,
    tone: 'Plain, calm habit-tracker voice',
  },
  brief: {
    id: 'brief',
    label: 'Steady',
    badge: 'Quiet',
    rate: 1.0,
    pitch: 0.95,
    tone: 'Steady and brief',
  },
  calm: {
    id: 'calm',
    label: 'Calm',
    badge: 'Soft',
    rate: 0.95,
    pitch: 1.05,
    tone: 'Calm and short',
  },
});

const LEGACY_PERSONA_MAP = Object.freeze({
  executive: 'clear',
  spartan: 'brief',
  zen: 'calm',
});

/**
 * Web Speech API Voice Controller.
 */
class SpeechSynthesizer {
  constructor() {
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.currentUtterance = null;
    this.isPlaying = false;
    this.isPaused = false;
  }

  getAvailableVoices() {
    if (!this.synth) return [];
    return this.synth.getVoices() || [];
  }

  speak(text, { personaKey = 'clear', speed = 1.0, onStart, onEnd, onBoundary, onError } = {}) {
    if (!this.synth || !text) return;

    this.stop();

    const mappedKey = LEGACY_PERSONA_MAP[personaKey] || personaKey;
    const persona = VOICE_PERSONAS[mappedKey] || VOICE_PERSONAS.clear;
    const utterance = new SpeechSynthesisUtterance(text);

    const voices = this.getAvailableVoices();
    const selectedVoice = voices.find((v) => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Premium')))
      || voices.find((v) => v.lang.startsWith('en'))
      || null;

    if (selectedVoice) utterance.voice = selectedVoice;

    utterance.rate = (persona.rate || 1.0) * speed;
    utterance.pitch = persona.pitch || 1.0;

    let fallbackTimer = null;
    if (typeof window !== 'undefined') {
      fallbackTimer = setTimeout(() => {
        if (!this.isPlaying && this.currentUtterance === utterance) {
          this.isPlaying = true;
          this.isPaused = false;
          if (onStart) onStart();
        }
      }, 100);
    }

    utterance.onstart = (e) => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      this.isPlaying = true;
      this.isPaused = false;
      if (onStart) onStart(e);
    };

    utterance.onend = () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      this.isPlaying = false;
      this.isPaused = false;
      this.currentUtterance = null;
      if (onEnd) onEnd();
    };

    utterance.onboundary = (e) => {
      if (onBoundary) onBoundary(e);
    };

    utterance.onerror = (e) => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      this.isPlaying = false;
      this.isPaused = false;
      this.currentUtterance = null;
      if (onError) onError(e);
    };

    this.currentUtterance = utterance;
    this.synth.speak(utterance);
  }

  pause() {
    if (this.synth && this.isPlaying && !this.isPaused) {
      this.synth.pause();
      this.isPaused = true;
    }
  }

  resume() {
    if (this.synth && this.isPlaying && this.isPaused) {
      this.synth.resume();
      this.isPaused = false;
    }
  }

  stop() {
    if (this.synth) {
      this.synth.cancel();
      this.isPlaying = false;
      this.isPaused = false;
      this.currentUtterance = null;
    }
  }
}

export const speechController = new SpeechSynthesizer();
