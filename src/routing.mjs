export const routeKey = (chat, topic = 0) => `${chat}:${topic || 0}`;

export function acceptUpdate(state, update, now = Date.now()) {
  const m = update.message;
  if (!m || !m.chat || !m.from) return;
  const data = state.data;
  const chat = data.chats[String(m.chat.id)];
  if (!chat || !chat.users.includes(m.from.id)) {
    state.log('strangers', { update_id: update.update_id, chat: m.chat.id, sender: m.from.id });
    return;
  }
  const key = routeKey(m.chat.id, m.message_thread_id);
  const route = data.routes[key];
  const target = route && route.owner && route.heartbeat > now ? key : data.defaultRoute;
  const targetRoute = data.routes[target];
  // Preserve messages even when the default has not yet been configured or claimed.
  const owner = targetRoute?.owner || null;
  data.events.push({ id: update.update_id, source: key, target, owner, message: m });
  state.log('route-' + key.replace(':', '_'), { update_id: update.update_id, target, owner });
}
