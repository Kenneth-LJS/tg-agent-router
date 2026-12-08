import { setTimeout as delay } from 'node:timers/promises';

export class Telegram {
  constructor({ token, apiBase = 'https://api.telegram.org', sleep = delay, now = Date.now }) {
    if (!token) throw new Error('Missing bot token');
    this.url = `${apiBase.replace(/\/$/, '')}/bot${token}/`;
    this.sleep = sleep;
    this.now = now;
    this.nextGlobal = 0;
    this.nextChat = new Map();
    this.tail = Promise.resolve();
  }
  async request(method, params) {
    let response;
    try {
      let options;
      if (params._files) {
        const form = new FormData();
        for (const [name, value] of Object.entries(params)) {
          if (name === '_files') continue;
          form.append(name, typeof value === 'object' ? JSON.stringify(value) : String(value));
        }
        for (const file of params._files) form.append(file.name, new Blob([Buffer.from(file.data, 'base64')], { type: file.type }), file.filename);
        options = { method: 'POST', body: form };
      } else options = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params) };
      response = await fetch(this.url + method, options);
    } catch {
      throw new Error(`Telegram ${method}: network error`);
    }
    let body;
    try { body = await response.json(); } catch { throw new Error(`Telegram ${method}: invalid response`); }
    if (!body.ok) {
      const error = new Error(`Telegram ${method} failed (${response.status})`);
      error.retryAfter = body.parameters?.retry_after;
      throw error;
    }
    return body.result;
  }
  send(method, params) {
    const run = async () => {
      const chat = String(params.chat_id);
      for (;;) {
        const wait = Math.max(this.nextGlobal, this.nextChat.get(chat) || 0) - this.now();
        if (wait > 0) await this.sleep(wait);
        this.nextGlobal = this.now() + 40;
        this.nextChat.set(chat, this.now() + 1000);
        try { return await this.request(method, params); }
        catch (error) {
          if (!(Number.isFinite(error.retryAfter) && error.retryAfter >= 0)) throw error;
          await this.sleep(error.retryAfter * 1000);
        }
      }
    };
    const result = this.tail.then(run);
    this.tail = result.catch(() => {});
    return result;
  }
}
