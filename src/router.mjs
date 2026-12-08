import { randomInt } from 'node:crypto';
import { routeKey, acceptUpdate } from './routing.mjs';

export function newCode(data, kind, detail = {}) {
  let code;
  do { code = String(randomInt(0, 1000000)).padStart(6, '0'); } while (data.pending[code]);
  data.pending[code] = { kind, ...detail, expires: Date.now() + 600000 };
  return code;
}

export async function processUpdate(state, update, telegram) {
  const m = update.message;
  if (!m?.chat || !m?.from) return;
  const d = state.data, text = (m.text || '').trim();
  if (m.forward_origin || m.forward_date) { acceptUpdate(state, update); return; }
  const pending = d.pending[text];
  if (pending && pending.expires > Date.now()) {
    if (pending.kind === 'pair') {
      const chat = d.chats[String(m.chat.id)] ||= { users: [] };
      if (!chat.users.includes(m.from.id)) chat.users.push(m.from.id);
      delete d.pending[text];
      return;
    }
    const chat = d.chats[String(m.chat.id)];
    if (pending.kind === 'link' && (chat?.users.includes(m.from.id) || (!chat && pending.mayPair === true))) {
      const key = routeKey(m.chat.id, m.message_thread_id);
      const current = d.routes[key];
      if (!current?.owner || current.owner === pending.client || current.heartbeat <= Date.now()) {
        if (!chat) d.chats[String(m.chat.id)] = { users: [m.from.id] };
        d.routes[key] = { owner: pending.client, heartbeat: Date.now() + 120000, mayCreateTopics: false };
        delete d.pending[text];
        return;
      }
    }
  }
  const key = routeKey(m.chat.id, m.message_thread_id);
  if (key === d.defaultRoute && d.chats[String(m.chat.id)]?.users.includes(m.from.id) && m.reply_to_message && /^(yes|approve)$/i.test(text)) {
    const request = Object.values(d.pending).find(p => p.kind === 'approval' && p.messageId === m.reply_to_message.message_id && p.expires > Date.now());
    if (request) {
      const result = await telegram.send('createForumTopic', { chat_id: request.chat, name: request.name });
      const route = routeKey(request.chat, result.message_thread_id);
      d.routes[route] = { owner: request.client, heartbeat: Date.now() + 120000, mayCreateTopics: false };
      delete d.pending[request.code];
      state.save();
      return;
    }
  }
  acceptUpdate(state, update);
}
