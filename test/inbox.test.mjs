import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextEvent, acknowledge } from '../src/inbox.mjs';
test('unacknowledged delivery reappears; acknowledgements advance one client only', () => {
  const s = { data: { clients: { a: {}, b: {} }, routes: { x: { owner: 'a' }, y: { owner: 'b' } }, events: [{ id: 1, owner: 'a', target: 'x' }, { id: 2, owner: 'b', target: 'y' }, { id: 3, owner: 'a', target: 'x' }] }, save() {} };
  assert.equal(nextEvent(s, 'a').id, 1);
  assert.equal(nextEvent(s, 'a').id, 1);
  assert.throws(() => acknowledge(s, 'a', 3));
  acknowledge(s, 'a', 1);
  assert.equal(nextEvent(s, 'a').id, 3);
  assert.equal(nextEvent(s, 'b').id, 2);
});
test('unassigned messages remain recoverable after default route is set', () => {
  const s = { data: { clients: { a: { offset: 9 } }, defaultRoute: null, routes: {}, events: [{ id: 2, owner: null, target: null }] }, save() {} };
  assert.equal(nextEvent(s, 'a'), null);
  s.data.routes.x = { owner: 'a' }; s.data.defaultRoute = 'x';
  assert.equal(nextEvent(s, 'a').id, 2);
});
test('messages are not delivered to a client after its route changes owner', () => {
  const s = { data: { clients: { a: {}, b: {} }, defaultRoute: 'y', routes: { x: { owner: 'b' }, y: { owner: 'b' } }, events: [{ id: 2, owner: 'a', target: 'x' }] }, save() {} };
  assert.equal(nextEvent(s, 'a'), null);
  assert.equal(nextEvent(s, 'b').id, 2);
});
