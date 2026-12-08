import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acceptUpdate } from '../src/routing.mjs';

const update = { update_id: 4, message: { chat: { id: -1 }, from: { id: 7 }, message_thread_id: 2, text: 'hi' } };
function fixture() { return { data: { chats: { '-1': { users: [7] } }, routes: { '-1:0': { owner: 'default', heartbeat: 999 }, '-1:2': { owner: 'worker', heartbeat: 999 } }, defaultRoute: '-1:0', events: [] }, log() {} }; }
test('live owner receives its route', () => { const s = fixture(); acceptUpdate(s, update, 1); assert.equal(s.data.events[0].owner, 'worker'); });
test('expired owner falls back', () => { const s = fixture(); s.data.routes['-1:2'].heartbeat = 0; acceptUpdate(s, update, 1); assert.equal(s.data.events[0].owner, 'default'); });
test('stranger cannot cause routing', () => { const s = fixture(); s.data.chats['-1'].users = []; acceptUpdate(s, update); assert.equal(s.data.events.length, 0); });
test('unconfigured default retains event', () => { const s = fixture(); s.data.defaultRoute = null; delete s.data.routes['-1:2']; acceptUpdate(s, update); assert.equal(s.data.events[0].owner, null); });
