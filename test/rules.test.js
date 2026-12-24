// Checks the real rules.json against moments we know the answer for.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { check } from '../src/coding.js';

const rules = JSON.parse(readFileSync(new URL('../rules.json', import.meta.url), 'utf8'));
const answer = (plate, place, when) => check(rules, { plate, place, at: new Date(`${when}:00+08:00`) }).answer;

test('a normal Monday morning: coded on MMDA roads and in the cities that follow them', () => {
  const coded = rules.places.filter((p) => answer('1', p.id, '2027-01-04T08:00') === 'coded').map((p) => p.id);
  assert.deepEqual(coded, ['mmda', 'caloocan', 'las-pinas', 'makati', 'mandaluyong', 'manila', 'paranaque', 'pasay', 'pasig', 'quezon', 'san-juan', 'valenzuela', 'baguio']);
});

test('window hours: only Makati and Baguio still ban', () => {
  const coded = rules.places.filter((p) => answer('1', p.id, '2027-01-04T12:00') === 'coded').map((p) => p.id);
  assert.deepEqual(coded, ['makati', 'baguio']);
});

test('no coding on city roads in Marikina and Taguig, and no guess where the evidence conflicts or is missing', () => {
  for (const id of ['marikina', 'taguig']) assert.equal(answer('1', id, '2027-01-04T08:00'), 'clear', id);
  for (const id of ['malabon', 'muntinlupa', 'navotas', 'pateros']) assert.equal(answer('1', id, '2027-01-04T08:00'), 'unknown', id);
});

test('Christmas Eve 2026: lifted everywhere but Baguio', () => {
  for (const id of ['mmda', 'manila', 'makati']) assert.equal(answer('7', id, '2026-12-24T08:00'), 'clear', id);
  assert.equal(answer('7', 'baguio', '2026-12-24T08:00'), 'coded');
});

test('14 August 2026: the MMDA lifted coding at 10:30 AM because of the rain', () => {
  assert.equal(answer('9', 'mmda', '2026-08-14T09:00'), 'coded');
  assert.equal(answer('9', 'mmda', '2026-08-14T18:00'), 'clear');
});

test('a suspension by the MMDA does not lift the coding of Makati, which announces its own', () => {
  assert.equal(answer('9', 'makati', '2026-01-02T08:00'), 'coded');
  assert.equal(answer('9', 'manila', '2026-01-02T08:00'), 'clear');
  assert.equal(answer('1', 'makati', '2026-11-16T12:00'), 'clear');
});

test('Quezon City Day 2026: lifted in Quezon City only', () => {
  assert.equal(answer('5', 'quezon', '2026-08-19T08:00'), 'clear');
  assert.equal(answer('5', 'mmda', '2026-08-19T08:00'), 'coded');
});

test('EDSA Revolution Anniversary is a working day, so coding stays on', () => {
  assert.equal(answer('7', 'mmda', '2027-02-25T08:00'), 'coded');
});

test('Baguio lifts coding for an emergency, but not for a holiday', () => {
  assert.equal(answer('7', 'baguio', '2026-07-09T08:00'), 'coded');
  assert.equal(answer('7', 'baguio', '2026-07-09T17:00'), 'clear');
  assert.equal(answer('9', 'baguio', '2026-07-10T11:59'), 'coded');
  assert.equal(answer('9', 'baguio', '2026-07-10T12:00'), 'clear');
  assert.equal(answer('9', 'baguio', '2026-12-25T08:00'), 'coded');
});

test('the page shows places with their own hours in one row, so those hours must be the same', () => {
  const own = rules.places.filter((p) => p.status === 'own' && p.id !== 'mmda');
  assert.equal(new Set(own.map((p) => JSON.stringify(p.rules[p.rules.length - 1].hours))).size, 1);
});
