import http from 'node:http';
import tls from 'node:tls';
import { createHash } from 'node:crypto';

export async function call(config, endpoint, payload = {}) {
  const url = new URL(config.url);
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && (!local || url.protocol !== 'http:')) throw new Error('Remote connections require HTTPS');
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  let socket;
  if (url.protocol === 'https:') {
    if (!/^[a-f0-9]{64}$/i.test(config.fingerprint || '')) throw new Error('A pinned SHA-256 certificate fingerprint is required');
    socket = await new Promise((resolve, reject) => {
      const s = tls.connect({ host: hostname, port: Number(url.port || 443), rejectUnauthorized: false }, () => {
        const cert = s.getPeerCertificate();
        const actual = cert.raw && createHash('sha256').update(cert.raw).digest('hex');
        if (actual !== config.fingerprint.toLowerCase()) { s.destroy(); reject(new Error('Certificate fingerprint mismatch')); }
        else resolve(s);
      });
      s.once('error', reject);
    });
  }
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const agent = socket ? new http.Agent() : false;
    if (agent) agent.createConnection = () => socket;
    const req = http.request({ hostname, port: url.port || (socket ? 443 : 80), path: endpoint, method: 'POST', headers: { authorization: `Bearer ${config.key}`, 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }, agent }, res => {
      let body = ''; res.on('data', chunk => body += chunk); res.on('end', () => {
        try { const json = JSON.parse(body); if (res.statusCode !== 200) reject(new Error(json.error || 'Request failed')); else resolve(json.result); } catch (err) { reject(err); }
      });
    });
    req.once('error', reject); req.end(data);
  });
}
