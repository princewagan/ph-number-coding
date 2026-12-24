import assert from 'node:assert/strict';
import { test } from 'node:test';
import { check, manila, plateDigit } from '../src/coding.js';

// A small made-up rule book, so these tests don't change when the real rules do.
const mmda = { days: { mon: [1, 2], tue: [3, 4], wed: [5, 6], thu: [7, 8], fri: [9, 0] }, hours: [['07:00', '10:00'], ['17:00', '20:00']], holidays: 'suspended' };
const rules = {
  holidayYears: [2026, 2027],
  holidays: [{ date: '2026-12-24', name: 'Christmas Eve' }],
  suspensions: [
    { places: ['mmda'], from: '2027-03-01T12:00', to: '2027-03-02T23:59', name: 'Storm' },
    { places: ['mmda'], from: '2027-03-08T08:00', to: '2027-03-08T08:59', name: 'Drill' },
    { places: ['follows'], from: '2027-03-15T00:00', to: '2027-03-15T23:59', name: 'City Day' },
  ],
  suspensionsChecked: '2027-03-31',
  places: [
    { id: 'mmda', status: 'own', checked: '2026-12-24', sources: [], rules: [{ from: '2022-08-15', to: null, ...mmda }] },
    { id: 'follows', status: 'mmda', checked: '2026-12-24', sources: [] },
    { id: 'all-day', status: 'own', checked: '2026-12-24', sources: [], rules: [{ from: '2020-01-01', to: null, ...mmda, hours: [['07:00', '19:00']] }] },
    { id: 'holidays-too', status: 'own', checked: '2026-12-24', sources: [], rules: [{ from: '2020-01-01', to: null, ...mmda, holidays: 'applies' }] },
    { id: 'free', status: 'none', checked: '2026-12-24', sources: [] },
    { id: 'unsure', status: 'unknown', checked: '2026-12-24', sources: [] },
  ],
};
const at = (text) => new Date(`${text}+08:00`);
const ask = (plate, place, when) => check(rules, { plate, place, at: at(when) });

test('the last digit counts, also on a conduction sticker that ends in a letter', () => {
  assert.equal(plateDigit('NDA 1234'), 4);
  assert.equal(plateDigit('abc 120'), 0);
  assert.equal(plateDigit('A1B 23C'), 3);
  assert.equal(plateDigit('PILIPINAS'), null);
});

test('the clock is Manila time on any device', () => {
  assert.deepEqual(manila(new Date('2026-12-27T23:30:00Z')), { date: '2026-12-28', day: 'mon', time: '07:30' });
});

test('banned from 7:00 to 10:00 and 17:00 to 20:00, last minute included', () => {
  for (const [time, answer] of [['06:59', 'clear'], ['07:00', 'coded'], ['10:00', 'coded'], ['10:01', 'clear'], ['16:59', 'clear'], ['17:00', 'coded'], ['20:00', 'coded'], ['20:01', 'clear']]) {
    assert.equal(ask('XYZ 1231', 'mmda', `2027-01-04T${time}:00`).answer, answer, time);
  }
});

test('says until when, and when the next ban starts', () => {
  assert.equal(ask('XYZ 1231', 'mmda', '2027-01-04T07:30:00').until, '10:00');
  assert.deepEqual(ask('XYZ 1231', 'mmda', '2027-01-04T12:00:00').next, { date: '2027-01-04', from: '17:00', to: '20:00' });
  assert.deepEqual(ask('XYZ 1231', 'mmda', '2027-01-04T21:00:00').next, { date: '2027-01-11', from: '07:00', to: '10:00' });
});

test('each weekday bans its own two digits, and weekends none', () => {
  const week = { '2027-01-04': '12', '2027-01-05': '34', '2027-01-06': '56', '2027-01-07': '78', '2027-01-08': '90', '2027-01-09': '', '2027-01-10': '' };
  for (const [date, digits] of Object.entries(week)) for (const d of '0123456789') assert.equal(ask(d, 'mmda', `${date}T08:00:00`).answer === 'coded', digits.includes(d), `${date} ${d}`);
});

test('lifted on holidays, except where the city says coding stays on', () => {
  const eve = ask('7', 'mmda', '2026-12-24T08:00:00');
  assert.equal(eve.answer, 'clear');
  assert.equal(eve.why, 'suspended');
  assert.equal(eve.suspension.name, 'Christmas Eve');
  for (const time of ['05:00', '12:00', '19:59']) assert.equal(ask('7', 'mmda', `2026-12-24T${time}:00`).why, 'suspended', time);
  assert.equal(ask('7', 'mmda', '2026-12-24T20:01:00').why, 'outside-hours');
  assert.equal(ask('1', 'mmda', '2026-12-24T08:00:00').why, 'other-day');
  assert.equal(ask('7', 'holidays-too', '2026-12-24T08:00:00').answer, 'coded');
});

test('a suspension can start at noon, or lift only part of the ban', () => {
  assert.equal(ask('1', 'mmda', '2027-03-01T08:00:00').answer, 'coded');
  assert.equal(ask('1', 'mmda', '2027-03-01T18:00:00').answer, 'clear');
  assert.equal(ask('3', 'mmda', '2027-03-02T08:00:00').suspension.name, 'Storm');
  assert.deepEqual(ask('1', 'mmda', '2027-03-01T10:30:00').next, { date: '2027-03-08', from: '07:00', to: '07:59' });
  assert.equal(ask('1', 'mmda', '2027-03-01T10:30:00').why, 'suspended');
  assert.equal(ask('1', 'mmda', '2027-03-08T07:30:00').until, '07:59');
  assert.equal(ask('1', 'mmda', '2027-03-08T08:30:00').why, 'suspended');
  assert.equal(ask('1', 'mmda', '2027-03-08T12:00:00').why, 'outside-hours');
  assert.deepEqual(ask('1', 'mmda', '2027-03-08T08:30:00').next, { date: '2027-03-08', from: '09:00', to: '10:00' });
});

test('a city can lift coding on its own roads only', () => {
  assert.equal(ask('1', 'follows', '2027-03-15T08:00:00').suspension.name, 'City Day');
  assert.equal(ask('1', 'mmda', '2027-03-15T08:00:00').answer, 'coded');
  assert.equal(ask('3', 'follows', '2027-03-02T08:00:00').suspension.name, 'Storm');
});

test('a city can follow the MMDA, have its own hours, or have none', () => {
  assert.equal(ask('1', 'follows', '2027-01-04T08:00:00').answer, 'coded');
  assert.equal(ask('1', 'follows', '2027-01-04T12:00:00').answer, 'clear');
  assert.equal(ask('1', 'all-day', '2027-01-04T12:00:00').answer, 'coded');
  assert.equal(ask('1', 'free', '2027-01-04T08:00:00').answer, 'clear');
});

test('never guesses: unproven, old, or outside the holiday calendar is unknown', () => {
  assert.equal(ask('1', 'unsure', '2027-01-04T08:00:00').answer, 'unknown');
  assert.equal(ask('1', 'mmda', '2027-06-28T08:00:00').why, 'stale');
  assert.equal(ask('1', 'free', '2027-06-28T08:00:00').why, 'stale');
  const later = { ...rules, places: rules.places.map((p) => ({ ...p, checked: '2027-12-30' })) };
  assert.equal(check(later, { plate: '1', place: 'mmda', at: at('2028-01-03T08:00:00') }).why, 'no-calendar');
});

test('next has the right end and date, also when two coding days in a row are lifted', () => {
  const holidays = ['2027-01-14', '2027-01-21'].map((date) => ({ date, name: 'Holiday' }));
  const next = (when) => check({ ...rules, holidays }, { plate: '7', place: 'mmda', at: at(when) }).next;
  for (const when of ['2027-01-07T20:01:00', '2027-01-13T09:59:00', '2027-01-14T08:00:00']) assert.deepEqual(next(when), { date: '2027-01-28', from: '07:00', to: '10:00' }, when);
});

test('says when the ban comes back later that day', () => {
  assert.deepEqual(ask('1', 'mmda', '2027-01-04T08:00:00').next, { date: '2027-01-04', from: '17:00', to: '20:00' });
});

test('text without a time zone means Manila time', () => {
  for (const at of ['2027-01-04T08:00', '2027-01-04 08:00']) assert.equal(check(rules, { plate: '1', place: 'mmda', at }).time, '08:00', at);
  assert.equal(manila('2027-01-04').time, '00:00');
  assert.equal(manila('2027-01-04T00:00Z').time, '08:00');
  assert.equal(manila('2027-01-04T08:00:30.5+08:00').time, '08:00');
  for (const at of ['1/4/2027, 8:00:00 AM', '2027-01-04 08:00 AM', 'January 4, 2027 8:00 AM', '2027-1-4 08:00', '']) assert.throws(() => manila(at), /Write the time like/, at);
});

test('warns when nobody has looked for a suspension that late', () => {
  assert.equal(ask('1', 'mmda', '2027-01-04T08:00:00').unconfirmed, false);
  assert.equal(ask('5', 'mmda', '2027-03-31T08:00:00').unconfirmed, true);
  assert.equal(ask('5', 'mmda', '2027-04-07T08:00:00').unconfirmed, true);
});

test('refuses a plate without digits and a place it does not know', () => {
  assert.throws(() => ask('ABC', 'mmda', '2027-01-04T08:00:00'), /digit/);
  assert.throws(() => ask('1', 'atlantis', '2027-01-04T08:00:00'), /Unknown place/);
});
