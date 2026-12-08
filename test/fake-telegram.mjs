import { createServer } from 'node:http';
import { once } from 'node:events';

export async function fakeTelegram() {
  const updates = [], requests = [], limits = new Map(); let message = 100, topic = 1000;
  const server = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const method = req.url.split('/').at(-1); const raw = Buffer.concat(chunks).toString();
    const data = req.headers['content-type']?.startsWith('application/json') ? JSON.parse(raw || '{}') : {};
    requests.push({ method, data }); res.setHeader('content-type', 'application/json');
    if ((limits.get(method) || 0) > 0) { limits.set(method, limits.get(method) - 1); res.statusCode = 429; res.end(JSON.stringify({ ok: false, parameters: { retry_after: 1 } })); return; }
    let result;
    switch (method) {
      case 'getUpdates': result = updates.filter(u => u.update_id >= (data.offset || 0)); break;
      case 'sendMessage': case 'sendVideo': case 'sendPhoto': result = { message_id: ++message }; break;
      case 'sendMediaGroup': result = [{ message_id: ++message }, { message_id: ++message }]; break;
      case 'createForumTopic': result = { message_thread_id: ++topic, name: data.name }; break;
      default: res.statusCode = 404; res.end(JSON.stringify({ ok: false })); return;
    }
    res.end(JSON.stringify({ ok: true, result }));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return { server, updates, requests, limits, url: `http://127.0.0.1:${server.address().port}` };
}
