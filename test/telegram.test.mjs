import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { Telegram } from '../src/telegram.mjs';

test('rate limit is retried after Telegram retry_after', async () => {
  let calls = 0, clock = 0;
  const sleeps = [];
  const server = createServer((req, res) => {
    calls++;
    res.setHeader('content-type', 'application/json');
    if (calls === 1) { res.statusCode = 429; res.end(JSON.stringify({ ok: false, parameters: { retry_after: 2 } })); }
    else res.end(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  try {
    const client = new Telegram({ token: 'fake', apiBase: `http://127.0.0.1:${server.address().port}`, now: () => clock, sleep: async ms => { sleeps.push(ms); clock += ms; } });
    assert.equal((await client.send('sendMessage', { chat_id: 1, text: 'test' })).message_id, 1);
    assert.equal(calls, 2);
    assert.deepEqual(sleeps, [2000]);
  } finally { server.close(); }
});
