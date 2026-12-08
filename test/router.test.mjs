import { test } from 'node:test';
import assert from 'node:assert/strict';
import { processUpdate } from '../src/router.mjs';
test('pairing authorizes only sender then linking claims topic', () => {
  const s = { data: { chats: {}, routes: {}, clients: {}, events: [], pending: { '123456': { kind: 'pair', expires: Date.now() + 5000 } } }, log() {} };
  const msg = text => ({ update_id: 1, message: { chat: { id: -1 }, from: { id: 42 }, message_thread_id: 3, text } });
  processUpdate(s, msg('123456'));
  assert.deepEqual(s.data.chats['-1'].users, [42]);
  s.data.pending['654321'] = { kind: 'link', client: 'agent', expires: Date.now() + 5000 };
  processUpdate(s, msg('654321'));
  assert.equal(s.data.routes['-1:3'].owner, 'agent');
});
test('pairing another user does not revoke existing users', async () => {
  const s = { data: { chats: { '-1': { users: [7] } }, routes: {}, events: [], pending: { '123456': { kind: 'pair', expires: Date.now() + 5000 } } }, log() {} };
  await processUpdate(s, { update_id: 1, message: { chat: { id: -1 }, from: { id: 42 }, text: '123456' } });
  assert.deepEqual(s.data.chats['-1'].users, [7, 42]);
});
test('forwarded codes cannot pair a chat', async () => {
  const s = { data: { chats: {}, routes: {}, events: [], pending: { '123456': { kind: 'pair', expires: Date.now() + 5000 } } }, log() {} };
  await processUpdate(s, { update_id: 1, message: { chat: { id: -1 }, from: { id: 42 }, text: '123456', forward_origin: { type: 'user' } } });
  assert.equal(s.data.chats['-1'], undefined);
});
