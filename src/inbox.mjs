// The daemon serializes calls to these functions; pending deliveries are durable
// until acknowledged. A restarted waiter receives an unacknowledged delivery again.
export function nextEvent(state, clientId) {
  const client = state.data.clients[clientId];
  if (!client) throw new Error('Unknown client');
  if (client.pending != null) return state.data.events.find(e => e.id === client.pending) || null;
  const event = state.data.events.find(e => e.owner === clientId && e.id > (client.offset ?? -1));
  if (event) { client.pending = event.id; state.save(); }
  return event || null;
}

export function acknowledge(state, clientId, id) {
  const client = state.data.clients[clientId];
  if (!client || client.pending !== id) throw new Error('Delivery does not match pending event');
  client.offset = id;
  client.pending = null;
  state.save();
}
