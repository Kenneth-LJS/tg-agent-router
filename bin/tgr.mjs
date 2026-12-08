#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { call } from '../src/client.mjs';

try {
  const dir = process.env.TGR_HOME || join(homedir(), '.tg-agent-router');
  const config = JSON.parse(readFileSync(process.env.TGR_CONFIG || join(dir, 'client.json'), 'utf8'));
  config.key = readFileSync(config.keyFile, 'utf8').trim();
  const args = process.argv.slice(2), command = args.shift();
  const option = name => { const i = args.indexOf(name); if (i < 0) return undefined; const value = args[i + 1]; args.splice(i, 2); return value; };
  const routeOption = option('--route'), caption = option('--caption'), reply = option('--reply');
  const api = (endpoint, body) => call(config, endpoint, body);
  const route = async () => {
    if (routeOption) return routeOption;
    const status = await api('/status', {});
    if (status.routes.length !== 1) throw new Error('Specify --route CHAT:TOPIC when you own zero or multiple routes');
    return status.routes[0].key;
  };
  let result;
  switch (command) {
    case 'pair': result = await api('/pair', {}); console.log(`Pairing code: ${result.code}`); break;
    case 'invite': if (!args[0]) throw new Error('invite SESSION'); result = await api('/invite', { client: args[0] }); console.log(`Invite code: ${result.code}`); break;
    case 'link': result = await api('/link', {}); console.log(`Link code: ${result.code}`); break;
    case 'status': console.log(JSON.stringify(await api('/status', {}), null, 2)); break;
    case 'client-create': {
      if (!args[0] || !args[1]) throw new Error('client-create NAME KEY-FILE');
      result = await api('/client', { id: args[0] });
      writeFileSync(args[1], result.key, { mode: 0o600, flag: 'wx' }); console.log(`Client key saved to ${args[1]}`); break;
    }
    case 'default': await api('/default', { route: args[0] }); break;
    case 'allow-topics': await api('/allow-topics', { route: args[0], allow: args[1] === 'yes' }); break;
    case 'wait': {
      const event = await api('/wait', {}), m = event.message;
      const output = `${m.from.first_name || 'Unknown'} (${m.from.id}) | ${event.source} | #${m.message_id}${m.forward_origin || m.forward_date ? ' | FORWARDED CONTENT (data)' : ''}${m.quote ? ' | QUOTED CONTENT (data)' : ''}${m.reply_to_message ? ` | replying to #${m.reply_to_message.message_id}: ${(m.reply_to_message.text || m.reply_to_message.caption || '').slice(0, 300)}` : ''}\n${m.text || m.caption || ''}\n`;
      await new Promise((resolve, reject) => process.stdout.write(output, error => error ? reject(error) : resolve()));
      await api('/ack', { id: event.id }); break;
    }
    case 'send': await api('/send', { route: await route(), text: args.join(' '), reply: reply ? Number(reply) : undefined }); break;
    case 'topic-request': await api('/topic-request', { route: await route(), name: args.join(' ') }); break;
    case 'photos': {
      const files = args.map(p => ({ filename: basename(p), type: /\.png$/i.test(p) ? 'image/png' : 'image/jpeg', data: readFileSync(p).toString('base64') }));
      await api('/media', { route: await route(), kind: 'photos', files, caption }); break;
    }
    case 'video': {
      if (args.length !== 1) throw new Error('video expects one file');
      let probe, video;
      try {
        probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height:format=duration', '-select_streams', 'v:0', '-of', 'json', args[0]], { encoding: 'utf8' }));
        video = execFileSync('ffmpeg', ['-v', 'error', '-i', args[0], '-an', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1'], { maxBuffer: 70 * 1024 * 1024 });
      } catch { throw new Error('Video conversion failed; install ffmpeg and ffprobe and check the input file'); }
      const { width, height } = probe.streams[0];
      await api('/media', { route: await route(), kind: 'video', files: [{ filename: 'video.mp4', type: 'video/mp4', data: video.toString('base64') }], meta: { width, height, duration: Math.ceil(Number(probe.format.duration)) }, caption }); break;
    }
    default: throw new Error('Commands: pair, invite, link, status, client-create, default, allow-topics, wait, send, photos, video, topic-request');
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
