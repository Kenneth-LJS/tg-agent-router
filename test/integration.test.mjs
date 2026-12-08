import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { Telegram } from '../src/telegram.mjs';
import { startServer } from '../src/server.mjs';
import { call } from '../src/client.mjs';
import { keyDigest } from '../src/auth.mjs';
import { processUpdate } from '../src/router.mjs';
import { fakeTelegram } from './fake-telegram.mjs';

test('fake API: authenticated link, routed delivery, send and approved topic', async () => {
  const fake = await fakeTelegram(); let clock = 0;
  const telegram = new Telegram({ token: 'fake', apiBase: fake.url, now: () => clock, sleep: async ms => { clock += ms; } });
  const state = { data: { clients: { admin: { keyHash: keyDigest('admin-key'), admin: true }, worker: { keyHash: keyDigest('worker-key') } }, chats: { '-1': { users: [42] } }, routes: {}, pending: {}, events: [], offset: 0, defaultRoute: null }, save() {}, log() {} };
  const server = startServer({ state, telegram, port: 0 }); await once(server, 'listening');
  const base = { url: `http://127.0.0.1:${server.address().port}`, key: 'worker-key' }, admin = { ...base, key: 'admin-key' };
  const msg = (id, topic, text, extra = {}) => ({ update_id: id, message: { message_id: id, chat: { id: -1 }, from: { id: 42, first_name: 'Test' }, message_thread_id: topic, text, ...extra } });
  try {
    await assert.rejects(call({ ...base, key: 'bad' }, '/status'));
    const { code } = await call(base, '/link'); await processUpdate(state, msg(1, 5, code), telegram);
    await call(admin, '/default', { route: '-1:5' });
    await call(admin, '/allow-topics', { route: '-1:5', allow: true });
    await processUpdate(state, msg(2, 5, 'hello'), telegram);
    const event = await call(base, '/wait'); assert.equal(event.message.text, 'hello');
    await call(base, '/ack', { id: event.id });
    await assert.rejects(call(admin, '/send', { route: '-1:5', text: 'not yours' }));
    await call(base, '/send', { route: '-1:5', text: 'hello back' });
    await call(base, '/topic-request', { route: '-1:5', name: 'Work' });
    const approval = Object.values(state.data.pending).find(p => p.kind === 'approval');
    assert.ok(approval);
    const stranger = msg(3, 5, 'yes', { reply_to_message: { message_id: approval.messageId } });
    stranger.message.from.id = 99;
    await processUpdate(state, stranger, telegram);
    const forwarded = msg(3, 5, 'yes', { forward_origin: { type: 'user' }, reply_to_message: { message_id: approval.messageId } });
    await processUpdate(state, forwarded, telegram);
    assert.equal(fake.requests.filter(r => r.method === 'createForumTopic').length, 0);
    await processUpdate(state, msg(3, 5, 'yes', { reply_to_message: { message_id: approval.messageId } }), telegram);
    assert.equal(state.data.routes['-1:1001'].owner, 'worker');
    assert.equal(fake.requests.filter(r => r.method === 'createForumTopic').length, 1);
    fake.updates.push(msg(4, 5, 'new'));
    assert.equal((await telegram.request('getUpdates', { offset: 4 }))[0].update_id, 4);
    await telegram.send('sendMediaGroup', { chat_id: -1, media: [], _files: [] });
    await telegram.send('sendVideo', { chat_id: -1, _files: [] });
    assert.ok(fake.requests.some(r => r.method === 'sendMediaGroup'));
    assert.ok(fake.requests.some(r => r.method === 'sendVideo'));
  } finally { server.close(); fake.server.close(); }
});

test('poll persists updates and fake Telegram 429 is retried', async () => {
  const { poll } = await import('../src/poll.mjs');
  const fake = await fakeTelegram();
  const state = { data: { clients: {}, chats: { '-1': { users: [42] } }, routes: { '-1:0': { owner: 'a', heartbeat: Date.now() + 60000 } }, events: [], pending: {}, offset: 0, defaultRoute: '-1:0' }, saveCount: 0, save() { this.saveCount++; }, log() {} };
  fake.updates.push({ update_id: 7, message: { message_id: 5, chat: { id: -1 }, from: { id: 42 }, text: 'message' } });
  let clock = 0, waits = [];
  const telegram = new Telegram({ token: 'fake', apiBase: fake.url, now: () => clock, sleep: async ms => { waits.push(ms); clock += ms; } });
  const controller = new AbortController(), request = telegram.request.bind(telegram);
  telegram.request = async (...args) => { const result = await request(...args); if (args[0] === 'getUpdates') controller.abort(); return result; };
  try {
    await poll(state, telegram, controller.signal);
    assert.equal(state.data.offset, 8); assert.equal(state.data.events[0].owner, 'a'); assert.equal(state.saveCount, 1);
    fake.limits.set('sendMessage', 1);
    await telegram.send('sendMessage', { chat_id: -1, text: 'hello' });
    assert.deepEqual(waits, [1000]);
  } finally { fake.server.close(); }
});

test('fake API: admin invite pairs and links, with authorization and expiry boundaries', async () => {
  const fake = await fakeTelegram();
  const telegram = new Telegram({ token: 'fake', apiBase: fake.url });
  const state = { data: { clients: { admin: { keyHash: keyDigest('admin-key'), admin: true }, worker: { keyHash: keyDigest('worker-key') } }, chats: {}, routes: {}, pending: {}, events: [], defaultRoute: null }, save() {}, log() {} };
  const server = startServer({ state, telegram, port: 0 }); await once(server, 'listening');
  const base = { url: `http://127.0.0.1:${server.address().port}`, key: 'worker-key' }, admin = { ...base, key: 'admin-key' };
  const post = (chat, user, code) => processUpdate(state, { update_id: 1, message: { message_id: 1, chat: { id: chat }, from: { id: user }, text: code } }, telegram);
  try {
    await assert.rejects(call(base, '/invite', { client: 'worker' }));
    await assert.rejects(call(admin, '/invite', { client: 'missing' }));
    const ordinary = (await call(base, '/link')).code;
    await post(-1, 42, ordinary);
    assert.equal(state.data.chats['-1'], undefined);
    const expired = (await call(admin, '/invite', { client: 'worker' })).code;
    state.data.pending[expired].expires = Date.now() - 1;
    await post(-1, 42, expired);
    assert.equal(state.data.chats['-1'], undefined);
    const invite = (await call(admin, '/invite', { client: 'worker' })).code;
    await post(-1, 42, invite);
    assert.deepEqual(state.data.chats['-1'].users, [42]);
    assert.equal(state.data.routes['-1:0'].owner, 'worker');
    const another = (await call(admin, '/invite', { client: 'worker' })).code;
    await post(-1, 99, another);
    assert.deepEqual(state.data.chats['-1'].users, [42]);
    assert.ok(state.data.pending[another]);
  } finally { server.close(); fake.server.close(); }
});
