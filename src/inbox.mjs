// Deliveries remain in state until the matching client acknowledges them.
export function nextEvent(state, clientId) {
  const data = state.data, client = data.clients[clientId];
  if (!client) throw new Error('Unknown client');
  for (const event of data.events) {
    if (event.acknowledged) continue;
    const target = data.routes[event.target];
    if (!event.owner || !target || target.owner !== event.owner) {
      const fallback = data.routes[data.defaultRoute];
      event.target = data.defaultRoute;
      event.owner = fallback?.owner || null;
    }
  }
  if (client.pending != null) {
    const pending = data.events.find(e => e.id === client.pending && !e.acknowledged && e.owner === clientId);
    if (pending) { state.save(); return pending; }
    client.pending = null;
  }
  const event = data.events.find(e => !e.acknowledged && e.owner === clientId);
  if (event) client.pending = event.id;
  state.save();
  return event || null;
}

export function acknowledge(state, clientId, id) {
  const client = state.data.clients[clientId];
  const event = state.data.events.find(e => e.id === id);
  if (!client || client.pending !== id || event?.owner !== clientId || state.data.routes[event.target]?.owner !== clientId) throw new Error('Delivery does not match pending owned event');
  event.acknowledged = true;
  client.offset = Math.max(client.offset ?? -1, id);
  client.pending = null;
  state.save();
}
