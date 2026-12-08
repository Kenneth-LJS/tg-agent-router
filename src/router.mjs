import { randomInt } from 'node:crypto';
import { routeKey, acceptUpdate } from './routing.mjs';

export function newCode(data, kind, detail = {}) {
  let code;
  do { code = String(randomInt(0, 1000000)).padStart(6, '0'); } while (data.pending[code]);
  data.pending[code] = { kind, ...detail, expires: Date.now() + 600000 };
  return code;
}

export function processUpdate(state, update) {
  const m = update.message;
  if (!m?.chat || !m?.from) return;
  const d = state.data, text = (m.text || '').trim();
  const pending = d.pending[text];
  if (pending && pending.expires > Date.now()) {
    if (pending.kind === 'pair') {
      d.chats[String(m.chat.id)] = { users: [m.from.id] };
      delete d.pending[text];
      return;
    }
    if (pending.kind === 'link' && d.chats[String(m.chat.id)]?.users.includes(m.from.id)) {
      const key = routeKey(m.chat.id, m.message_thread_id);
      const current = d.routes[key];
      if (!current?.owner || current.owner === pending.client || current.heartbeat <= Date.now()) {
        d.routes[key] = { owner: pending.client, heartbeat: Date.now() + 120000, mayCreateTopics: false };
        delete d.pending[text];
        return;
      }
    }
  }
  acceptUpdate(state, update);
}
