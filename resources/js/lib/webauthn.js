export function base64UrlToUint8Array(value) {
  const input = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const padding = (4 - (input.length % 4)) % 4;
  const normalized = input + '='.repeat(padding);
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function arrayBufferToBase64Url(buffer) {
  if (!buffer) return '';
  const bytes = buffer instanceof Uint8Array
    ? buffer
    : ArrayBuffer.isView(buffer)
      ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function isWebAuthnSupported() {
  return Boolean(
    typeof window !== 'undefined'
    && typeof window.PublicKeyCredential !== 'undefined'
    && typeof navigator !== 'undefined'
    && navigator.credentials
    && typeof navigator.credentials.create === 'function'
    && typeof navigator.credentials.get === 'function',
  );
}

export async function isConditionalMediationAvailable() {
  if (!isWebAuthnSupported()) return false;
  const fn = window.PublicKeyCredential?.isConditionalMediationAvailable;
  if (typeof fn !== 'function') return false;
  try {
    return Boolean(await fn.call(window.PublicKeyCredential));
  } catch {
    return false;
  }
}

export function prepareCreationOptions(publicKey) {
  if (!publicKey || typeof publicKey !== 'object') {
    throw new Error('Passkey registration options are missing.');
  }
  const copy = {
    ...publicKey,
    challenge: base64UrlToUint8Array(publicKey.challenge),
    user: {
      ...(publicKey.user || {}),
      id: base64UrlToUint8Array(publicKey.user?.id),
    },
  };
  if (Array.isArray(publicKey.excludeCredentials)) {
    copy.excludeCredentials = publicKey.excludeCredentials.map((cred) => ({
      ...cred,
      id: base64UrlToUint8Array(cred.id),
    }));
  }
  return copy;
}

export function prepareRequestOptions(publicKey) {
  if (!publicKey || typeof publicKey !== 'object') {
    throw new Error('Passkey sign-in options are missing.');
  }
  const copy = {
    ...publicKey,
    challenge: base64UrlToUint8Array(publicKey.challenge),
  };
  if (Array.isArray(publicKey.allowCredentials)) {
    copy.allowCredentials = publicKey.allowCredentials.map((cred) => ({
      ...cred,
      id: base64UrlToUint8Array(cred.id),
    }));
  }
  return copy;
}

export function serializeAttestationCredential(credential) {
  if (!credential || !credential.response) {
    throw new Error('Passkey creation was cancelled.');
  }
  const transports = typeof credential.response.getTransports === 'function'
    ? credential.response.getTransports()
    : undefined;
  const payload = {
    id: credential.id,
    rawId: arrayBufferToBase64Url(credential.rawId),
    type: credential.type || 'public-key',
    response: {
      clientDataJSON: arrayBufferToBase64Url(credential.response.clientDataJSON),
      attestationObject: arrayBufferToBase64Url(credential.response.attestationObject),
      ...(Array.isArray(transports) && transports.length ? { transports } : {}),
    },
    clientExtensionResults: typeof credential.getClientExtensionResults === 'function'
      ? credential.getClientExtensionResults()
      : {},
  };
  if (credential.authenticatorAttachment) {
    payload.authenticatorAttachment = credential.authenticatorAttachment;
  }
  return payload;
}

export function serializeAssertionCredential(credential) {
  if (!credential || !credential.response) {
    throw new Error('Passkey prompt did not return a credential.');
  }
  const hasUserHandle = credential.response.userHandle && credential.response.userHandle.byteLength > 0;
  const payload = {
    id: credential.id,
    rawId: arrayBufferToBase64Url(credential.rawId),
    type: credential.type || 'public-key',
    response: {
      clientDataJSON: arrayBufferToBase64Url(credential.response.clientDataJSON),
      authenticatorData: arrayBufferToBase64Url(credential.response.authenticatorData),
      signature: arrayBufferToBase64Url(credential.response.signature),
      ...(hasUserHandle ? { userHandle: arrayBufferToBase64Url(credential.response.userHandle) } : {}),
    },
    clientExtensionResults: typeof credential.getClientExtensionResults === 'function'
      ? credential.getClientExtensionResults()
      : {},
  };
  if (credential.authenticatorAttachment) {
    payload.authenticatorAttachment = credential.authenticatorAttachment;
  }
  return payload;
}

export async function createPasskeyCredential(publicKey, options = {}) {
  if (!isWebAuthnSupported()) {
    throw new Error('Passkeys are not supported in this browser.');
  }
  const credential = await navigator.credentials.create({
    publicKey: prepareCreationOptions(publicKey),
    ...(options.signal ? { signal: options.signal } : {}),
  });
  return serializeAttestationCredential(credential);
}

export async function getPasskeyAssertion(publicKey, options = {}) {
  if (!isWebAuthnSupported()) {
    throw new Error('Passkeys are not supported in this browser.');
  }
  const credential = await navigator.credentials.get({
    publicKey: prepareRequestOptions(publicKey),
    ...(options.mediation ? { mediation: options.mediation } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
  return serializeAssertionCredential(credential);
}

export function formatWebAuthnError(error, fallback = 'Passkey verification failed. Try again.') {
  const name = error?.name || '';
  if (name === 'AbortError') return '';
  if (name === 'NotAllowedError') {
    return 'Passkey prompt was cancelled or timed out. Try again when ready.';
  }
  if (name === 'InvalidStateError') {
    return 'This passkey is already saved on this device.';
  }
  if (name === 'SecurityError') {
    return 'Passkeys work over HTTPS on habuilt.com or in the Android app.';
  }
  if (name === 'NotSupportedError') {
    return 'Passkeys are not supported in this browser.';
  }
  const msg = typeof error?.message === 'string' ? error.message.trim() : '';
  return msg || fallback;
}
