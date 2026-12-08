import http from 'node:http';
import https from 'node:https';
import { readFileSync } from 'node:fs';
import { authenticate, issueKey, keyDigest, validateBind } from './auth.mjs';
import { newCode } from './router.mjs';
import { nextEvent, acknowledge } from './inbox.mjs';
import { telegramText } from './links.mjs';

export function startServer({ state, telegram, host = '127.0.0.1', port = 8735, tls }) {
  validateBind(host, Boolean(tls));
  const waiters = new Set();
  const handler = async (req, res) => {
    const respond = (status, obj) => { if (!res.writableEnded) { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); } };
    try {
      if (req.method !== 'POST') return respond(405, { error: 'POST required' });
      const id = authenticate(req.headers.authorization, state.data.clients);
      if (!id) return respond(401, { error: 'Unauthorized' });
      let body = ''; for await (const chunk of req) { body += chunk; if (body.length > 100_000_000) throw new Error('Request too large'); }
      const args = JSON.parse(body || '{}'), client = state.data.clients[id];
      const admin = client.admin === true;
      const routes = () => Object.entries(state.data.routes).filter(([, r]) => r.owner === id);
      const owned = key => { const r = state.data.routes[key]; if (!r || r.owner !== id || r.heartbeat <= Date.now()) throw new Error('Route not owned or expired'); return r; };
      const touch = () => { for (const [, r] of routes()) r.heartbeat = Date.now() + 120000; state.save(); };
      let result;
      switch (req.url) {
        case '/client': {
          if (!admin || typeof args.id !== 'string' || !args.id || state.data.clients[args.id]) throw new Error('Admin and unused client id required');
          const key = issueKey(); state.data.clients[args.id] = { keyHash: keyDigest(key) }; state.save(); result = { key }; break;
        }
        case '/pair': if (!admin) throw new Error('Admin required'); result = { code: newCode(state.data, 'pair') }; state.save(); break;
        case '/link': result = { code: newCode(state.data, 'link', { client: id }) }; state.save(); break;
        case '/invite': {
          if (!admin || typeof args.client !== 'string' || !state.data.clients[args.client]) throw new Error('Admin and existing client required');
          result = { code: newCode(state.data, 'link', { client: args.client, mayPair: true }) }; state.save(); break;
        }
        case '/default': if (!admin || !state.data.routes[args.route]) throw new Error('Admin and existing route required'); state.data.defaultRoute = args.route; state.save(); result = {}; break;
        case '/status': touch(); result = { client: id, routes: routes().map(([key, r]) => ({ key, ...r })), defaultRoute: state.data.defaultRoute }; break;
        case '/ack': acknowledge(state, id, args.id); result = {}; break;
        case '/wait': {
          if (waiters.has(id)) throw new Error('Waiter already active for this client');
          waiters.add(id); touch();
          try {
            while (!res.destroyed) {
              const event = nextEvent(state, id);
              if (event) { result = event; break; }
              await new Promise(resolve => setTimeout(resolve, 1000));
              touch();
            }
          } finally { waiters.delete(id); }
          break;
        }
        case '/topic-request': {
          const requestRoute = owned(args.route);
          if (!requestRoute.mayCreateTopics) throw new Error('Topic requests are not enabled for this route');
          if (typeof args.name !== 'string' || !args.name.trim() || args.name.length > 128) throw new Error('Invalid topic name');
          const defaultRoute = state.data.defaultRoute;
          if (!defaultRoute) throw new Error('Default route not configured');
          const [chat, topic] = defaultRoute.split(':').map(Number);
          const sourceChat = Number(args.route.split(':')[0]);
          const sent = await telegram.send('sendMessage', { chat_id: chat, ...(topic ? { message_thread_id: topic } : {}), text: `Session ${id} wants a topic called ${args.name}. Approve? Reply yes to this message.` });
          const code = newCode(state.data, 'approval', { client: id, chat: sourceChat, name: args.name, messageId: sent.message_id });
          state.data.pending[code].code = code; state.save(); result = { requested: true }; break;
        }
        case '/allow-topics': {
          if (!admin || !state.data.routes[args.route]) throw new Error('Admin and existing route required');
          state.data.routes[args.route].mayCreateTopics = Boolean(args.allow); state.save(); result = {}; break;
        }
        case '/media': {
          owned(args.route); touch();
          const [chat, topic] = args.route.split(':').map(Number);
          if (!Array.isArray(args.files) || !args.files.length || args.files.length > 10 || !['photos', 'video'].includes(args.kind)) throw new Error('Invalid media');
          const files = args.files.map((f, i) => ({ name: `file${i}`, filename: String(f.filename), type: f.type, data: f.data }));
          let params = { chat_id: chat, ...(topic ? { message_thread_id: topic } : {}), _files: files };
          let method;
          if (args.kind === 'photos') {
            if (files.length === 1) { method = 'sendPhoto'; params.photo = 'attach://file0'; params.caption = args.caption || ''; }
            else { method = 'sendMediaGroup'; params.media = files.map((f, i) => ({ type: 'photo', media: `attach://${f.name}`, ...(i === 0 && args.caption ? { caption: args.caption } : {}) })); }
          } else {
            if (files.length !== 1 || !args.meta) throw new Error('One video and metadata required');
            method = 'sendVideo'; params.video = 'attach://file0'; Object.assign(params, args.meta, { caption: args.caption || '' });
          }
          result = await telegram.send(method, params); state.log('route-' + args.route.replace(':', '_'), { owner: id, sent: method }); break;
        }
        case '/send': {
          owned(args.route); touch();
          const [chat, topic] = args.route.split(':').map(Number);
          const characters = Array.from(String(args.text || ''));
          if (!characters.length) throw new Error('Message is empty');
          result = [];
          while (characters.length) {
            const params = { chat_id: chat, ...telegramText(characters.splice(0, 3500).join('')) };
            if (topic) params.message_thread_id = topic;
            if (args.reply && !result.length) params.reply_parameters = { message_id: args.reply };
            const sent = await telegram.send('sendMessage', params); result.push(sent);
            state.log('route-' + args.route.replace(':', '_'), { sent: sent.message_id, owner: id });
          }
          break;
        }
        default: return respond(404, { error: 'Unknown endpoint' });
      }
      respond(200, { result });
    } catch (error) { respond(400, { error: error.message }); }
  };
  const options = tls?.pfx ? { pfx: readFileSync(tls.pfx), passphrase: readFileSync(tls.passphraseFile, 'utf8').trim() } : tls ? { key: readFileSync(tls.key), cert: readFileSync(tls.cert) } : null;
  const server = options ? https.createServer(options, handler) : http.createServer(handler);
  server.listen(port, host); return server;
}
