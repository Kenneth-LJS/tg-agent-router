import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextEvent, acknowledge } from '../src/inbox.mjs';
test('unacknowledged delivery reappears; acknowledgements advance one client only', () => {
  const s = { data: { clients: { a: {}, b: {} }, events: [{ id: 1, owner: 'a' }, { id: 2, owner: 'b' }, { id: 3, owner: 'a' }] }, save() {} };
  assert.equal(nextEvent(s, 'a').id, 1);
  assert.equal(nextEvent(s, 'a').id, 1);
  assert.throws(() => acknowledge(s, 'a', 3));
  acknowledge(s, 'a', 1);
  assert.equal(nextEvent(s, 'a').id, 3);
  assert.equal(nextEvent(s, 'b').id, 2);
});
