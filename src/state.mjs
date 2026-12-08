import { mkdirSync, readFileSync, writeFileSync, renameSync, chmodSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

export class State {
  constructor(dir) {
    this.dir = dir;
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    chmodSync(dir, 0o700);
    this.path = join(dir, 'routes.json');
    try { this.data = JSON.parse(readFileSync(this.path, 'utf8')); }
    catch (error) {
      if (error.code !== 'ENOENT') throw error;
      this.data = { chats: {}, routes: {}, clients: {}, events: [], pending: {}, offset: 0, defaultRoute: null };
      this.save();
    }
  }
  save() {
    const temp = `${this.path}.${randomBytes(8).toString('hex')}.tmp`;
    writeFileSync(temp, JSON.stringify(this.data), { mode: 0o600, flag: 'wx' });
    renameSync(temp, this.path);
  }
  log(name, record) {
    appendFileSync(join(this.dir, `${name}.jsonl`), JSON.stringify(record) + '\n', { mode: 0o600 });
  }
}
