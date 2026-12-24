/**
 * Number coding in Metro Manila and Baguio: is a car banned here right now?
 *
 * check(rules, { plate, place, at }) answers "coded", "clear" or "unknown". `rules` is rules.json.
 * It says "unknown" whenever the data can't prove an answer.
 * `at` is a Date, milliseconds or text such as "2027-01-04 08:00", which means Manila time. The default is now.
 */

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MINUTE = 60000;
const DAY = 1440 * MINUTE;
/** A rule nobody has looked at for this many days is no longer trusted. */
export const STALE_DAYS = 180;

/** Milliseconds. Text without a time zone means Manila time. Other ways to write a time are refused, because each device reads them differently. */
function moment(at) {
  if (typeof at !== 'string') return +new Date(at);
  const [, date, time = '00:00', zone = '+08:00'] = at.match(/^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d[\d:.]*)(Z|[+-]\d\d:\d\d)?)?$/i) ?? [];
  if (!date) throw new Error(`Write the time like "2027-01-04 08:00", not "${at}"`);
  return +new Date(`${date}T${time}${zone}`);
}

/** Date, weekday and time in Manila, whatever the device's time zone. There is no daylight saving. */
export function manila(at = Date.now()) {
  const t = new Date(moment(at) + 8 * 60 * MINUTE);
  const iso = t.toISOString();
  return { date: iso.slice(0, 10), day: DAYS[t.getUTCDay()], time: iso.slice(11, 16) };
}

/** The digit that counts: the last one on the plate or, without a plate, on the conduction sticker. */
export function plateDigit(plate) {
  const digit = String(plate).match(/\d(?=\D*$)/);
  return digit ? Number(digit[0]) : null;
}

/** The rule a place has on a date such as "2027-01-04", or undefined. */
export const ruleOn = (place, date) => place.rules.find((r) => r.from <= date && (!r.to || date <= r.to));

/** The holiday or suspension that lifts coding at this moment, or undefined. */
function liftedBy(rules, ids, rule, { date, time }) {
  const holiday = rule.holidays === 'suspended' && rules.holidays.find((h) => h.date === date);
  const now = `${date}T${time}`;
  return holiday || rules.suspensions.find((s) => s.places.some((id) => ids.includes(id)) && s.from <= now && now <= s.to);
}

export function check(rules, { plate, place: id, at = Date.now() }) {
  const place = rules.places.find((p) => p.id === id);
  if (!place) throw new Error(`Unknown place: ${id}`);
  const digit = plateDigit(plate);
  if (digit === null) throw new Error('A plate needs at least one digit');

  const start = Math.floor(moment(at) / MINUTE) * MINUTE;
  const now = manila(start);
  const result = { digit, place: id, ...now };
  // A city without its own rule can follow the MMDA's.
  const owner = place.status === 'mmda' ? rules.places.find((p) => p.id === 'mmda') : place;

  const checked = [place.checked, owner.checked].sort()[0];
  if (Date.parse(now.date) - Date.parse(checked) > STALE_DAYS * DAY) return { ...result, answer: 'unknown', why: 'stale' };
  if (place.status === 'unknown') return { ...result, answer: 'unknown', why: 'unproven' };
  if (place.status === 'none') return { ...result, answer: 'clear', why: 'no-coding' };

  const known = ({ date }) => rules.holidayYears.includes(Number(date.slice(0, 4)));
  const ruleAt = (t) => ruleOn(owner, t.date);
  if (!known(now) || !ruleAt(now)) return { ...result, answer: 'unknown', why: 'no-calendar' };

  const codingDay = (t) => Boolean(ruleAt(t)?.days[t.day]?.includes(digit));
  const inHours = (t) => codingDay(t) && ruleAt(t).hours.some(([from, to]) => from <= t.time && t.time <= to);
  const banned = (t) => inHours(t) && !liftedBy(rules, [id, owner.id], ruleAt(t), t);
  /** The first minute from `ms` on when `test` holds, up to 30 days ahead. Other days of the week are skipped. */
  const find = (ms, test) => {
    for (let at = ms; at < ms + 30 * DAY; ) {
      const t = manila(at);
      if (!known(t)) return null;
      if (test(t)) return at;
      at = codingDay(t) ? at + MINUTE : Date.parse(`${t.date}T00:00+08:00`) + DAY;
    }
    return null;
  };
  /** The first ban from `ms` on, with its first and last minute. */
  const nextBan = (ms) => {
    const from = find(ms, banned);
    return from && { date: manila(from).date, from: manila(from).time, to: manila(find(from, (t) => !banned(t)) - MINUTE).time };
  };

  if (banned(now)) {
    const end = find(start, (t) => !banned(t));
    // Coding may be suspended on short notice, also later on the day we last looked.
    return { ...result, answer: 'coded', why: 'coding-hours', until: manila(end - MINUTE).time, unconfirmed: now.date >= rules.suspensionsChecked, next: nextBan(end) };
  }
  // A holiday lifts the whole day, so look at today's next coding hours and not only at this minute.
  const hours = find(start, inHours);
  const then = hours && manila(hours);
  const suspension = then?.date === now.date && liftedBy(rules, [id, owner.id], ruleAt(then), then);
  return {
    ...result,
    answer: 'clear',
    why: suspension ? 'suspended' : codingDay(now) ? 'outside-hours' : 'other-day',
    ...(suspension && { suspension }),
    next: nextBan(start),
  };
}
