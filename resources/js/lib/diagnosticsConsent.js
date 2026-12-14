export const DIAGNOSTICS_CONSENT_KEY = 'habuilt_privacy_consent';

export function diagnosticsConsent() {
  try {
    const choice = localStorage.getItem(DIAGNOSTICS_CONSENT_KEY);
    return choice === 'diagnostics' || choice === 'essential' ? choice : null;
  } catch {
    return null;
  }
}
