import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function issueKey() { return randomBytes(32).toString('base64url'); }
export function keyDigest(key) { return createHash('sha256').update(key).digest('hex'); }
export function authenticate(header, clients) {
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return null;
  const digest = Buffer.from(keyDigest(header.slice(7)), 'hex');
  for (const [id, client] of Object.entries(clients)) {
    if (!/^[0-9a-f]{64}$/.test(client.keyHash || '')) continue;
    if (timingSafeEqual(digest, Buffer.from(client.keyHash, 'hex'))) return id;
  }
  return null;
}
export function validateBind(host, tls) {
  if (!['127.0.0.1', '::1', 'localhost'].includes(host) && !tls) throw new Error('LAN binding requires TLS');
}
