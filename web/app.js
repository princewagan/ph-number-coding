import { check, manila, ruleOn } from './coding.js';
import { words } from './words.js';

const $ = (id) => document.getElementById(id);
const load = (file) => fetch(file).then((r) => { if (!r.ok) throw new Error(`${file}: ${r.status}`); return r.json(); });
let rules;
let mmda;
let loaded;
async function loadRules() {
  rules = await load('rules.json');
  mmda = rules.places.find((p) => p.id === 'mmda');
  loaded = Date.now();
}
await loadRules();
let map; // The answer doesn't wait for it, and works without it.
load('map.geojson').then((data) => { map = data; drawMap(); }, () => { $('map').parentElement.style.display = 'none'; });
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];

/** Text always goes in as text, never as markup. */
function make(space, tag, attributes = {}, ...children) {
  const node = document.createElementNS(space, tag);
  for (const [key, value] of Object.entries(attributes)) if (value !== undefined) node.setAttribute(key, value);
  node.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}
const html = (...rest) => make('http://www.w3.org/1999/xhtml', ...rest);
const svg = (...rest) => make('http://www.w3.org/2000/svg', ...rest);
const link = (text, href) => html('a', { href }, text);

const memory = {
  get: (key) => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode */ } },
};
const state = { lang: memory.get('lang') === 'fil' ? 'fil' : 'en', digit: memory.get('digit'), at: null, open: location.hash.slice(1) };
if (!/^\d$/.test(state.digit)) state.digit = null;

const say = () => words[state.lang];
const time = () => state.at ?? Date.now();
const midnight = () => `${manila(time()).date}T00:00`;
/** Bans count from now or, on a day someone picked, from its start, because people often leave the time as it is. */
const since = () => (state.at === null ? time() : midnight());
/** The rule a place has on the chosen day. */
const rule = (place) => ruleOn(place, manila(time()).date) ?? place.rules[0];
const ask = (plate, place, at = time()) => check(rules, { plate, place: place.id, at });
const day = (date, style) => new Intl.DateTimeFormat(say().locale, { timeZone: 'UTC', ...style }).format(new Date(`${date}T00:00Z`));
const longDay = (date) => day(date, { weekday: 'long', month: 'long', day: 'numeric' });
const shortDay = (date) => day(date, { weekday: 'short', month: 'short', day: 'numeric' });
const fullDate = (date) => (date.length === 10 ? day(date, { month: 'short', day: 'numeric', year: 'numeric' }) : date);
const clock = (t) => `${Number(t.slice(0, 2)) % 12 || 12}:${t.slice(3)}\u00a0${t < '12' ? 'AM' : 'PM'}`;
const hour = (t) => clock(t).replace(':00', '');
/** Such as "7–10 AM". The invisible joiners keep it on one line. */
const hours = ([from, to]) => `${(from < '12') === (to < '12') ? hour(from).slice(0, -3) : hour(from)}\u2060–\u2060${hour(to)}`;

const SIGNS = {
  coded: () => [svg('circle', { cx: 50, cy: 50, r: 50, fill: '#fff' }), svg('circle', { cx: 50, cy: 50, r: 45, fill: '#c4122f' }), svg('path', { d: 'M20 50h60', stroke: '#fff', 'stroke-width': 17 })],
  clear: () => [svg('circle', { cx: 50, cy: 50, r: 50, fill: '#fff' }), svg('path', { d: 'M25 52l18 18 33-38', fill: 'none', stroke: '#14479e', 'stroke-width': 13 })],
};
const sign = (name) => svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, SIGNS[name]());

/** The bans of a day at one place from `at` on, as [from, to]. A ban that is on at that minute starts there. */
function bansFrom(at, plate, place) {
  const first = ask(plate, place, at);
  const bans = first.answer === 'coded' ? [[first.time, first.until]] : [];
  for (let { next } = first; next?.date === first.date; { next } = ask(plate, place, `${next.date}T${next.from}`)) bans.push([next.from, next.to]);
  return bans;
}
/** For every place: what check() says at the chosen moment, and the bans of that day. */
const answers = () => Object.fromEntries(rules.places.map((p) => [p.id, state.digit === null ? null : { ...ask(state.digit, p), bans: bansFrom(since(), state.digit, p) }]));
const names = (places) => say().join(places.map((p) => p.name));

/** Without a digit: which plates have coding on this day, and where it stays on when the MMDA lifts it. */
function today() {
  const w = say();
  const t = manila(time());
  const digits = rule(mmda).days[t.day];
  if (!digits) return w.weekend;
  // After the last coding hour nothing is left to lift, so look at the whole day too.
  for (const at of [since(), midnight()]) {
    const { suspension } = ask(digits[0], mmda, at);
    if (!suspension || bansFrom(at, digits[0], mmda).length) continue;
    const still = names(rules.places.filter((p) => bansFrom(since(), digits[0], p).length));
    return w.lifted(suspension.name) + (still && w.except(still));
  }
  return w.today(t.date === manila().date ? null : day(t.date, { weekday: 'long' }), w.join(digits.map(String)));
}

/** The big answer: which sign, the words on it, and the lines under it. */
function verdict(all) {
  const w = say();
  const t = manila(time());
  const picked = state.at !== null;
  const askMmda = [link(w.facebook, 'https://www.facebook.com/MMDAPH'), w.hotline];
  const main = all.mmda ?? ask(0, mmda);
  if (main.answer === 'unknown') return { sign: null, title: w.cantSay, lines: [main.why === 'no-calendar' ? w.noCalendar : time() > Date.now() ? w.tooFar : w.stale, askMmda] };
  if (state.digit === null) return { sign: null, title: today(), lines: [w.tap] };

  const { bans } = main;
  const yours = bans.length > 0 && w.later(bans.map((ban) => ban.map(clock)));
  // Places whose bans on this day differ from the MMDA's, grouped by those bans.
  const groups = new Map();
  for (const p of rules.places) {
    const key = JSON.stringify(all[p.id].bans);
    if (key !== '[]' && key !== JSON.stringify(bans)) groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const also = [...groups].flatMap(([key, places]) => JSON.parse(key).map(([from, to], i) => (
    !picked && i === 0 && all[places[0].id].answer === 'coded' ? w.bannedIn(names(places), clock(to)) : w.laterIn(names(places), clock(from), clock(to)))));
  const { days } = rule(mmda);
  const codingDay = DAYS.find((d) => days[d]?.includes(main.digit));
  const unknown = names(rules.places.filter((p) => all[p.id].answer === 'unknown'));
  const unsure = t.day === codingDay && unknown && w.unsure(unknown);

  if (main.answer === 'coded') {
    const free = names(rules.places.filter((p) => p.status === 'none' && all[p.id].answer === 'clear'));
    const storm = [`${w.storm(day(rules.suspensionsChecked, { month: 'long', day: 'numeric' }))} `, ...askMmda];
    return { sign: 'coded', title: w.coded(clock(main.until)), lines: [w.banned, ...(picked ? [yours] : bans.slice(1).map((ban) => w.again(...ban.map(clock)))), ...also, free && w.freeIn(free), unsure, storm] };
  }

  const over = main.why === 'outside-hours' && !bans.length && bansFrom(midnight(), state.digit, mmda).length > 0;
  const lifted = !over && (main.suspension ?? ask(state.digit, mmda, midnight()).suspension);
  const claim = picked && yours ? w.clearAt(clock(t.time)) : yours ? w.clearUntil(clock(bans[0][0])) : over ? w.clearAgain : w.clearDay(t.date === manila().date);
  // Where this claim is wrong: a ban is on, or starts before the claim stops being true.
  const except = names(rules.places.filter((p) => (picked && yours ? all[p.id].answer === 'coded' : all[p.id].bans[0]?.[0] < (bans[0]?.[0] ?? '24:00'))));
  const [next] = rules.places.map((p) => p.id !== 'baguio' && all[p.id].next).filter((n) => n && n.date > t.date).sort((a, b) => (a.date + a.from < b.date + b.from ? -1 : 1));
  const clear = claim + (except && w.except(except));
  // No "go" sign for a coding day that someone picked: the time in the box may just be the one it is now.
  const wholeDay = picked && yours;
  return {
    sign: wholeDay ? null : 'clear',
    title: wholeDay ? w.codingOn(day(t.date, { weekday: 'long' })) : clear,
    lines: [
      lifted && (yours ? w.liftedPartly(lifted.name) : `${w.lifted(lifted.name)}.`),
      main.why === 'other-day' ? w.yourDay(day(`2027-01-0${4 + DAYS.indexOf(codingDay)}`, { weekday: 'long' })) : over ? w.over : yours,
      ...also,
      wholeDay && `${clear}.`,
      lifted && !rules.holidays.some((h) => h.date === t.date) && groups.size > 0 && w.cityToo,
      unsure,
      !yours && next && w.next(`${longDay(next.date)}, ${clock(next.from)}`),
    ],
  };
}

function drawAnswer(all) {
  const { sign: which, title, lines } = verdict(all);
  const t = manila(time());
  $('answer').className = which ?? '';
  const nodes = [
    which && sign(which),
    state.at !== null && html('p', {}, `${day(t.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}, ${clock(t.time)}`),
    html('strong', {}, title),
    ...lines.filter(Boolean).map((line) => html('p', {}, line)),
  ].filter(Boolean);
  // Screen readers read this out whenever it is replaced, so leave it alone when it says the same.
  if ($('answer').innerHTML !== nodes.map((node) => node.outerHTML).join('')) $('answer').replaceChildren(...nodes);
}

let keypad = '';
/** One column per weekday, with the digits of that day. Built again only if a new rule changes the days. */
function drawPlate() {
  const { days } = rule(mmda);
  if (keypad !== JSON.stringify(days)) {
    keypad = JSON.stringify(days);
    const keys = [0, 1].flatMap((row) => DAYS.map((d) => {
      const digit = String(days[d][row]);
      const input = html('input', { type: 'radio', name: 'digit', id: `digit-${digit}`, value: digit, 'aria-label': digit });
      input.checked = digit === state.digit;
      input.addEventListener('change', () => { state.digit = digit; memory.set('digit', digit); draw(); });
      return html('label', {}, input, html('span', { class: 'digit' }, digit));
    }));
    $('plate').replaceChildren($('plate').querySelector('legend'), html('div', { class: 'keys' }, DAYS.map(() => html('b')), keys));
  }
  $('plate').querySelectorAll('b').forEach((node, i) => { node.textContent = say().week[i]; });
}

/** The kind of area decides its color on the map and its row in the list. */
const kind = (place) => (place === mmda ? 'roads' : place.status);

/** The hours that apply in a place, in a few words. */
function ruleText(place) {
  const w = say();
  if (place.status === 'none' || place.status === 'unknown') return w[place.status];
  const { hours: list } = rule(place.status === 'mmda' ? mmda : place);
  return w.during(list.length > 1 ? w.join(list.map(hours)) : `${hours(list[0])}, ${w.noWindow}`);
}

/** One line per different answer. The names are only there when the places in a row differ. */
function statusLines(places, all) {
  const w = say();
  const text = (p) => {
    const a = all[p.id];
    if (!a || p.status === 'unknown') return null;
    if (a.answer === 'unknown') return w.unknown;
    if (a.answer === 'coded') return w.until(clock(a.until));
    if (!a.bans.length) return w.ok;
    return state.at === null ? w.okUntil(clock(a.bans[0][0])) : w.okAt(clock(a.time));
  };
  return [...new Set(places.map(text))].filter(Boolean).map((line, _, lines) => {
    const same = places.filter((p) => text(p) === line);
    return html('span', { class: `status ${all[same[0].id].answer}` }, lines.length > 1 ? `${w.join(same.map((p) => p.name))}: ${line}` : line);
  });
}

function detail(place) {
  const w = say();
  const source = (s) => html('li', {}, link([s.publisher, s.date && fullDate(s.date), s.via === 'search engine' && w.via].filter(Boolean).join(', '), s.url), html('q', {}, s.quote));
  return html('div', { class: 'detail', id: 'detail' },
    html('b', {}, place.name),
    html('p', {}, place.text[state.lang]),
    place.ncap.status !== 'not-checked' && html('p', {}, place.ncap[state.lang] ?? w.noCameras),
    html('p', { class: 'small' }, `${w.sure[place.confidence]}, ${w.checked(fullDate(place.checked))}. ${place.law ? `${w.basis(place.law)}.` : ''}`),
    html('ul', { class: 'small' }, [...place.sources, place.ncap.source].filter(Boolean).map(source)));
}

function drawAreas(all) {
  const w = say();
  const row = (which, note) => {
    const places = rules.places.filter((p) => kind(p) === which);
    const button = (p) => {
      const node = html('button', { type: 'button', id: `place-${p.id}`, 'aria-expanded': String(state.open === p.id) }, p === mmda ? w.mainMore : p.name);
      node.addEventListener('click', () => open(state.open === p.id ? '' : p.id));
      return node;
    };
    const chosen = places.find((p) => p.id === state.open);
    return html('div', { class: 'area' }, html('i', { class: `swatch ${which}` }), html('b', {}, ruleText(places[0])),
      statusLines(places, all), note && html('p', {}, note), html('div', { class: 'names' }, places.map(button)), chosen && detail(chosen));
  };
  $('areas').replaceChildren(html('h3', {}, w.main), row('roads', w.mainNote), html('h3', {}, w.city), row('mmda'), row('own'), row('none', w.noneNote(w.join(rules.places.filter((p) => p.status === 'none').flatMap((p) => p.mainRoads)))), row('unknown', w.unknownNote));
}

/** Shows the details of a place, or closes them. */
function open(id) {
  state.open = id;
  history.replaceState(null, '', id ? `#${id}` : location.pathname);
  draw();
}

/** Better spots for some labels, as longitude and latitude. `line` joins a label outside its city to the city. */
const SPOTS = {
  navotas: { at: [120.931, 14.648], line: true },
  pateros: { at: [121.113, 14.548], line: true },
  pasay: { at: [120.962, 14.53], line: true },
  quezon: { at: [121.046, 14.69] },
  marikina: { at: [121.0985, 14.652] },
  pasig: { at: [121.0955, 14.581] },
  mandaluyong: { at: [121.0365, 14.581] },
  'las-pinas': { at: [120.991, 14.4625] },
  taguig: { at: [121.0535, 14.4935] },
};
const ROAD_NAMES = {
  EDSA: [121.012, 14.6625],
  C5: [121.09, 14.598],
  C6: [121.103, 14.522],
  Commonwealth: [121.094, 14.711],
  'Roxas Blvd': [120.957, 14.562],
  'Marcos Hwy': [121.108, 14.6125],
  'Alabang-Zapote': [120.953, 14.446],
};

/** What stands on a city on the map. */
function cityLabel(place) {
  if (place.status === 'own') return [place.name, hours(rule(place).hours[0])];
  if (place.status === 'none') return [place.name, say().onMap];
  return [place.status === 'unknown' ? `${place.name} ?` : place.name];
}

function drawMap() {
  const w = say();
  const width = Math.min($('map').parentElement.clientWidth, 480);
  if (!map || width < 100) return;
  const cities = map.features.filter((f) => f.properties.id);
  const points = cities.flatMap((f) => f.geometry.coordinates.flat(f.geometry.type === 'Polygon' ? 1 : 2));
  const [west, east] = [Math.min(...points.map((p) => p[0])), Math.max(...points.map((p) => p[0]))];
  const [south, north] = [Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1]))];
  const squeeze = Math.cos((14.58 * Math.PI) / 180);
  const scale = (width - 4) / ((east - west) * squeeze);
  const xy = ([lon, lat]) => [2 + (lon - west) * squeeze * scale, 2 + (north - lat) * scale];
  const path = (line) => `M${line.map((p) => xy(p).map((n) => n.toFixed(1)).join(' ')).join('L')}`;
  const outline = ({ type, coordinates }) => (type === 'Polygon' ? [coordinates] : coordinates).flat().map((ring) => `${path(ring)}Z`).join('');
  const lines = ({ type, coordinates }) => (type === 'LineString' ? [coordinates] : coordinates).map(path).join('');
  const label = (at, names, name) => names.map((text, i) => svg('text', { x: at[0], y: at[1] + 5 + (i - (names.length - 1) / 2) * 15, class: name }, text));

  const parts = [svg('defs', {}, svg('pattern', { id: 'hatch', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, svg('rect', { width: 7, height: 7, class: 'none' }), svg('rect', { width: 3, height: 7, class: 'mmda' })))];
  const labels = [];
  const of = (which) => ruleText(rules.places.find((p) => kind(p) === which));
  const key = { roads: `${w.mainKey}: ${of('roads')}`, mmda: of('mmda'), own: of('own'), none: w.none, unknown: w.unknown };
  $('key').replaceChildren(...Object.entries(key).map(([which, text]) => html('li', {}, html('i', { class: `swatch ${which}` }), text)));
  for (const f of cities) {
    const place = rules.places.find((p) => p.id === f.properties.id);
    const shape = svg('path', { d: outline(f.geometry), class: `lgu ${kind(place)}${state.open === place.id ? ' open' : ''}` });
    parts.push(shape);
    const spot = SPOTS[place.id];
    if (spot?.line) labels.push(svg('path', { d: `M${xy(f.properties.label)}L${xy(spot.at)}`, class: 'leader' }));
    const texts = label(xy(spot?.at ?? f.properties.label), cityLabel(place), 'city');
    for (const node of [shape, ...texts]) node.addEventListener('click', () => { open(place.id); $('detail').scrollIntoView({ block: 'nearest' }); });
    labels.push(...texts);
  }
  const roads = map.features.filter((f) => f.properties.road);
  for (const layer of ['casing', 'road']) parts.push(...roads.map((f) => svg('path', { d: lines(f.geometry), class: layer })));
  for (const [name, spot] of Object.entries(ROAD_NAMES)) labels.push(...label(xy(spot), [name], 'road-name'));
  $('map').setAttribute('viewBox', `0 0 ${width} ${((north - south) * scale + 4).toFixed(0)}`);
  $('map').replaceChildren(...parts, ...labels);
}

function drawDays() {
  const w = say();
  const { date } = manila(time());
  const weekday = (d) => ![0, 6].includes(new Date(d).getUTCDay());
  const coming = rules.holidays.filter((h) => h.date >= date && weekday(h.date)).slice(0, 12);
  /** Puts the year above the first day of each year. */
  const byYear = (list, date, row) => list.flatMap((item, i) => [i && date(list[i - 1]).slice(0, 4) === date(item).slice(0, 4) ? null : html('li', { class: 'year' }, date(item).slice(0, 4)), row(item)].filter(Boolean));
  $('holidays').replaceChildren(...byYear(coming, (h) => h.date, (h) => html('li', {}, html('b', {}, shortDay(h.date)), link(h.name, h.source))));
  const [year, names] = Object.entries(rules.holidaysMissing)[0] ?? [];
  $('missing').textContent = names ? w.missing(w.join(names), year) : '';
  $('suspensions').replaceChildren(...byYear([...rules.suspensions].reverse(), (s) => s.from, (s) => {
    const [from, start, to, end] = [s.from.slice(0, 10), s.from.slice(11), s.to.slice(0, 10), s.to.slice(11)];
    const when = end !== '23:59' ? `${clock(start)}–${clock(end)}` : start === '00:00' ? w.allDay : w.from(clock(start));
    const where = w.join(s.places.map((id) => (id === 'mmda' ? 'MMDA' : rules.places.find((p) => p.id === id).name)));
    return html('li', {}, html('b', {}, from === to ? shortDay(from) : `${shortDay(from)} – ${shortDay(to)}`), link(`${where}, ${when}`, s.source.url), html('small', {}, s.name));
  }));
  const item = (e) => {
    // The Traffic Code is a very big PDF, so it is linked only once, under the lists.
    const links = e.sources.filter((s) => !s.url.startsWith('https://naro.law.upd.edu.ph/')).map((s) => link(`${s.publisher}, ${s.date.slice(0, 4)}`, s.url));
    return html('li', {}, e[state.lang], links.length > 0 && html('small', {}, links.flatMap((node, i) => (i ? [' ·\u00a0 ', node] : [node]))));
  };
  $('exempt').replaceChildren(...rules.exemptions.exempt.map(item));
  $('not-exempt').replaceChildren(...rules.exemptions.notExempt.map(item));
  $('city-exempt').replaceChildren(...rules.exemptions.cities.map(item));
  const { sticker } = rules.exemptions;
  const [question, answer] = sticker[state.lang].split('? ');
  $('sticker').replaceChildren(link(`${question}?`, sticker.sources[0].url), ` ${answer}`);
}

let drawn = '';
/** Draws again only when something changed, so the page doesn't move under a reader every minute. */
function draw(force = true) {
  const t = manila(time());
  if (state.at === null && document.activeElement !== $('at')) $('at').value = `${t.date}T${t.time}`;
  const all = answers();
  const key = JSON.stringify([t.date, state.digit === null ? verdict(all).title : all.mmda.why, Object.values(all).map((a) => a && [a.answer, a.until, a.next])]);
  if (!force && key === drawn) return;
  drawn = key;
  document.documentElement.lang = state.lang;
  [$('lang').lang, $('lang').textContent] = say().other;
  // The list is new after this, so give the focus back to the place someone was at.
  const reading = document.activeElement?.closest('#areas') && (document.activeElement.id || `place-${state.open}`);
  drawPlate();
  drawAnswer(all);
  drawAreas(all);
  if (reading) $(reading)?.focus({ preventScroll: true });
  drawMap();
  drawDays();
}

$('lang').addEventListener('click', () => { [state.lang] = say().other; memory.set('lang', state.lang); draw(); });
$('at').addEventListener('change', () => { const ms = Date.parse(`${$('at').value}:00+08:00`); state.at = Number.isNaN(ms) ? null : ms; draw(); });
$('now').addEventListener('click', () => { state.at = null; $('at').blur(); draw(); });
new ResizeObserver(drawMap).observe($('map').parentElement);
setInterval(() => draw(false), 20000);
// A phone that wakes up must not show the old answer until the next tick, and old rules miss new suspensions.
document.addEventListener('visibilitychange', () => {
  draw(false);
  if (!document.hidden && Date.now() - loaded > 600000) loadRules().then(() => draw(), () => {});
});
draw();
if (state.open) $('detail')?.scrollIntoView();
