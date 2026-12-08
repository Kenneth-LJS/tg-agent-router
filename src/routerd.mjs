#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, chmodSync, realpathSync } from 'node:fs';
import { join, resolve, dirname, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { State } from './state.mjs';
import { issueKey, keyDigest } from './auth.mjs';
import { Telegram } from './telegram.mjs';
import { startServer } from './server.mjs';
import { poll } from './poll.mjs';
const dir = process.env.TGR_HOME || join(homedir(), '.tg-agent-router');
const repo = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..'));
let ancestor = resolve(dir), suffix = [];
while (!existsSync(ancestor)) { suffix.unshift(ancestor.split(/[\\/]/).at(-1)); ancestor = dirname(ancestor); }
const actual = resolve(realpathSync(ancestor), ...suffix), rel = relative(repo, actual);
if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) throw new Error('State directory must be outside the repository');
const state = new State(actual), cmd = process.argv[2];
if (cmd === 'init') {
  const adminPath = join(dir, 'admin.key');
  if (existsSync(adminPath)) throw new Error('Already initialized');
  const key = issueKey(); writeFileSync(adminPath, key, { mode: 0o600, flag: 'wx' });
  state.data.clients.admin = { keyHash: keyDigest(key), admin: true }; state.save();
  console.log(`Initialized state at ${dir}; place the bot token in token.txt (mode 0600).`);
} else if (cmd === 'start') {
  const tokenPath = join(dir, 'token.txt'); chmodSync(tokenPath, 0o600);
  const token = readFileSync(tokenPath, 'utf8').trim();
  const configPath = join(dir, 'config.json');
  const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};
  const telegram = new Telegram({ token, apiBase: config.telegramApiBase });
  startServer({ state, telegram, ...config });
  poll(state, telegram, new AbortController().signal);
} else console.error('Usage: node routerd.mjs init|start');
