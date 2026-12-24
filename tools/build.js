/**
 * Checks everything in data/ and writes rules.json.
 * `node tools/build.js --check` only checks, and fails if rules.json is out of date.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const problems = [];
const expect = (ok, message) => ok || problems.push(message);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
/** A day someone looked. One day of slack, because the day starts earlier in Manila than on GitHub. */
const isPast = (s) => isDate(s) && Date.parse(s) <= Date.now() + 86400000;
const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const WEEK = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const isMinute = (s) => /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(s);

function checkSource(source, where) {
  for (const key of ['publisher', 'url', 'quote']) expect(source?.[key], `${where}: a source needs a ${key}`);
  expect(source?.url?.startsWith('https://'), `${where}: the source link must start with https://`);
}

function checkRule(rule, where) {
  expect(isDate(rule.from) && (rule.to === null || isDate(rule.to)), `${where}: a rule needs a from date`);
  expect(['suspended', 'applies'].includes(rule.holidays), `${where}: holidays must be "suspended" or "applies"`);
  for (const day of Object.keys(rule.days)) expect(WEEK.includes(day), `${where}: unknown day "${day}", use ${WEEK.join(', ')}`);
  const digits = Object.values(rule.days).flat();
  expect(digits.every(Number.isInteger) && [...digits].sort().join('') === '0123456789', `${where}: every digit needs exactly one day, as a number, got ${JSON.stringify(digits)}`);
  expect(rule.hours.length > 0, `${where}: a rule needs hours`);
  for (const [from, to] of rule.hours) expect(isTime(from) && isTime(to) && from < to, `${where}: bad hours "${from}" to "${to}", write them like "07:00"`);
}

const files = readdirSync(new URL('data/places/', root)).filter((f) => f.endsWith('.json'));
const places = files.map((file) => {
  const p = read(`data/places/${file}`);
  expect(`${p.id}.json` === file, `${file}: the id must match the file name`);
  expect(['own', 'mmda', 'none', 'unknown'].includes(p.status), `${p.id}: unknown status ${p.status}`);
  expect(['high', 'medium', 'low'].includes(p.confidence), `${p.id}: unknown confidence ${p.confidence}`);
  expect(isPast(p.checked), `${p.id}: checked must be a date that is not in the future`);
  expect(p.text?.en && p.text?.fil, `${p.id}: needs English and Filipino text`);
  expect((p.status === 'own') === Array.isArray(p.rules), `${p.id}: only a place with its own rule has rules`);
  p.rules?.forEach((rule) => checkRule(rule, p.id));
  p.rules?.slice(1).forEach((rule, i) => expect(p.rules[i].to && p.rules[i].to < rule.from, `${p.id}: the rule before ${rule.from} must end before that day`));
  p.sources.forEach((source) => checkSource(source, p.id));
  if (p.ncap.source) checkSource(p.ncap.source, `${p.id} ncap`);
  // Telling someone "no coding" or "coding" needs more than a news story.
  expect(p.status === 'unknown' || p.sources.some((s) => s.type !== 'news'), `${p.id}: needs a law or an official statement`);
  return p;
});
const order = (p) => ({ mmda: 0, baguio: 2 })[p.id] ?? 1;
places.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name, 'en'));

const calendar = read('data/calendar/holidays.json');
const holidays = Object.entries(calendar.years).flatMap(([year, days]) =>
  days.map(([date, name, proclamation]) => {
    expect(isDate(date) && date.startsWith(year), `holidays: ${date} is not a date in ${year}`);
    expect(calendar.sources[proclamation], `holidays: no source for proclamation ${proclamation}`);
    return { date, name, proclamation, source: calendar.sources[proclamation] };
  }),
);

const { suspensions, checked } = read('data/calendar/suspensions.json');
expect(isPast(checked), 'suspensions: checked must be a date that is not in the future');
for (const s of suspensions) {
  expect(isMinute(s.from) && isMinute(s.to) && s.from < s.to, `suspensions: bad times ${s.from} to ${s.to}`);
  expect(s.name && s.places.length > 0, `suspension ${s.from}: needs a name and at least one place`);
  for (const id of s.places) expect(places.some((p) => p.id === id), `suspensions: unknown place ${id}`);
  checkSource(s.source, `suspension ${s.from}`);
}

const exemptions = read('data/exemptions.json');
for (const e of [...exemptions.exempt, ...exemptions.notExempt, ...exemptions.cities, exemptions.sticker]) {
  expect(e.en && e.fil, 'exemptions: needs English and Filipino text');
  expect(e.sources?.length > 0, `exemption "${e.en}": needs a source`);
  e.sources?.forEach((source) => checkSource(source, `exemption "${e.en}"`));
}
for (const { place } of exemptions.cities) expect(places.some((p) => p.id === place), `exemptions: unknown place ${place}`);

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
const license = "Data: CC BY 4.0, ph-number-coding contributors. Quotes belong to their publishers.";
const rules = { license, places, holidayYears: Object.keys(calendar.years).map(Number), holidays, holidaysMissing: calendar.missing, suspensionsChecked: checked, suspensions, exemptions };
const text = `${JSON.stringify(rules, null, 1)}\n`;
const target = new URL('rules.json', root);
if (process.argv.includes('--check')) {
  if (readFileSync(target, 'utf8') !== text) {
    console.error('rules.json is out of date. Run: npm run build');
    process.exit(1);
  }
} else {
  writeFileSync(target, text);
}
console.log(`${places.length} places, ${holidays.length} holidays, ${suspensions.length} suspensions: all good`);
