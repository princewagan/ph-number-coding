import assert from 'node:assert/strict';
import { test } from 'node:test';
import { words } from '../web/words.js';

test('the page says the same things in both languages', () => {
  assert.deepEqual(Object.keys(words.fil), Object.keys(words.en));
});
