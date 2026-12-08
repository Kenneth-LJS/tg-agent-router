import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authenticate, issueKey, keyDigest, validateBind } from '../src/auth.mjs';
test('authenticate client using stored hash only', () => {
  const key = issueKey(), clients = { worker: { keyHash: keyDigest(key) } };
  assert.equal(authenticate(`Bearer ${key}`, clients), 'worker');
  assert.equal(authenticate('Bearer wrong', clients), null);
  assert.equal(authenticate(undefined, clients), null);
});
test('plaintext LAN binds are rejected', () => {
  assert.throws(() => validateBind('0.0.0.0', false));
  assert.doesNotThrow(() => validateBind('127.0.0.1', false));
  assert.doesNotThrow(() => validateBind('0.0.0.0', true));
});
