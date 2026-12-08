import { test } from 'node:test';
import assert from 'node:assert/strict';
import { telegramText } from '../src/links.mjs';
test('LAN markdown links become entities with UTF-16 offsets', () => {
  const result = telegramText('🐟 [page](http://pond:8888/a) and https://example.org');
  assert.equal(result.text, '🐟 page and https://example.org');
  assert.deepEqual(result.entities, [{ type: 'text_link', offset: 3, length: 4, url: 'http://pond.local:8888/a' }]);
});
