import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arrayBufferToBase64Url,
  base64UrlToUint8Array,
  formatWebAuthnError,
  prepareCreationOptions,
  prepareRequestOptions,
  serializeAssertionCredential,
  serializeAttestationCredential,
} from '../../resources/js/lib/webauthn.js';

test('base64url round-trips arbitrary binary buffers without padding', () => {
  const bytes = new Uint8Array([0, 15, 255, 62, 63, 128, 200, 42]);
  const encoded = arrayBufferToBase64Url(bytes.buffer);
  assert.equal(encoded.includes('+'), false);
  assert.equal(encoded.includes('/'), false);
  assert.equal(encoded.includes('='), false);
  assert.deepEqual(Array.from(base64UrlToUint8Array(encoded)), Array.from(bytes));
});

test('prepareCreationOptions and prepareRequestOptions decode WebAuthn challenges and ids', () => {
  const challenge = arrayBufferToBase64Url(new Uint8Array([1, 2, 3, 4]).buffer);
  const userId = arrayBufferToBase64Url(new Uint8Array([9, 8, 7]).buffer);
  const credId = arrayBufferToBase64Url(new Uint8Array([11, 22, 33]).buffer);

  const created = prepareCreationOptions({
    challenge,
    user: { id: userId, name: 'test@example.com' },
    excludeCredentials: [{ id: credId, type: 'public-key' }],
  });
  assert.deepEqual(Array.from(created.challenge), [1, 2, 3, 4]);
  assert.deepEqual(Array.from(created.user.id), [9, 8, 7]);
  assert.deepEqual(Array.from(created.excludeCredentials[0].id), [11, 22, 33]);

  const requested = prepareRequestOptions({
    challenge,
    allowCredentials: [{ id: credId, type: 'public-key' }],
  });
  assert.deepEqual(Array.from(requested.challenge), [1, 2, 3, 4]);
  assert.deepEqual(Array.from(requested.allowCredentials[0].id), [11, 22, 33]);
});

test('attestation and assertion serializers output JSON-safe base64url payloads', () => {
  const attestation = serializeAttestationCredential({
    id: 'cred-1',
    type: 'public-key',
    authenticatorAttachment: 'platform',
    rawId: new Uint8Array([1, 2, 3]).buffer,
    response: {
      clientDataJSON: new Uint8Array([4, 5]).buffer,
      attestationObject: new Uint8Array([6, 7]).buffer,
      getTransports: () => ['internal'],
    },
    getClientExtensionResults: () => ({ credProps: { rk: true } }),
  });

  assert.equal(attestation.id, 'cred-1');
  assert.equal(attestation.authenticatorAttachment, 'platform');
  assert.deepEqual(attestation.response.transports, ['internal']);
  assert.equal(attestation.response.clientDataJSON, arrayBufferToBase64Url(new Uint8Array([4, 5])));

  const assertion = serializeAssertionCredential({
    id: 'cred-1',
    type: 'public-key',
    rawId: new Uint8Array([1, 2, 3]).buffer,
    response: {
      clientDataJSON: new Uint8Array([4, 5]).buffer,
      authenticatorData: new Uint8Array([8, 9]).buffer,
      signature: new Uint8Array([10, 11]).buffer,
      userHandle: new Uint8Array([12, 13]).buffer,
    },
    getClientExtensionResults: () => ({}),
  });

  assert.equal(assertion.response.userHandle, arrayBufferToBase64Url(new Uint8Array([12, 13])));
  assert.equal(assertion.response.signature, arrayBufferToBase64Url(new Uint8Array([10, 11])));
});

test('formatWebAuthnError maps DOMExceptions cleanly and suppresses AbortError', () => {
  assert.equal(formatWebAuthnError({ name: 'AbortError' }), '');
  assert.match(formatWebAuthnError({ name: 'NotAllowedError' }), /cancelled/i);
  assert.match(formatWebAuthnError({ name: 'InvalidStateError' }), /already saved/i);
  assert.match(formatWebAuthnError({ name: 'SecurityError' }), /habuilt\.com/i);
});
