/**
 * Finds what needs a person's attention, and fails if there is anything:
 * - places nobody has rechecked for 45 days (after 180 days their answer becomes "unknown")
 * - sources that are gone or no longer contain their quote
 * Some government sites block scripts, and scanned PDFs have no text. Those are only listed, as "by hand".
 */
import { readFileSync } from 'node:fs';

const rules = JSON.parse(readFileSync(new URL('../rules.json', import.meta.url), 'utf8'));
const sources = [
  ...rules.places.flatMap((p) => [...p.sources, p.ncap.source].filter(Boolean).map((s) => ({ ...s, where: p.id }))),
  ...rules.suspensions.map((s) => ({ ...s.source, where: `suspension ${s.from}` })),
  ...[...rules.exemptions.exempt, ...rules.exemptions.notExempt, ...rules.exemptions.cities, rules.exemptions.sticker].flatMap((e) => e.sources.map((s) => ({ ...s, where: 'exemptions' }))),
];
const plain = (html) =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>|<[^>]+>/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(code))
    .replace(/&(quot|ldquo|rdquo);/g, '"')
    .replace(/&(rsquo|lsquo|apos);/g, "'")
    .replace(/&ndash;/g, '–')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s+/g, ' ');

async function look({ url, quote, via }) {
  if (via) return `by hand: read through a ${via}`;
  const post = /^https:\/\/x\.com\/\w+\/status\/\d+$/.test(url);
  const address = post ? `https://publish.twitter.com/oembed?omit_script=1&url=${encodeURIComponent(url)}` : url;
  const response = await fetch(address, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(40000) });
  if (response.status === 404 || response.status === 410) return 'gone';
  if (!response.ok) return `by hand: the site answered ${response.status}`;
  if (/pdf/.test(response.headers.get('content-type'))) return 'by hand: PDF';
  const text = plain(post ? (await response.json()).html : await response.text());
  if (text.includes(plain(quote).trim())) return 'ok';
  // Some sites sometimes show a script a short page, such as "are you human?", instead of the real one.
  if (!post && (/\.pdf$/i.test(url) || text.length < 1000 || /captcha|just a moment|checking your browser/.test(text))) return 'by hand: the site showed another page';
  return 'quote not found';
}

const count = {};
let bad = 0;
for (const { id, checked } of [...rules.places, { id: 'suspensions', checked: rules.suspensionsChecked }]) {
  if (Date.now() - Date.parse(checked) < 45 * 86400000) continue;
  bad += 1;
  console.log(`not rechecked since ${checked} | ${id}`);
}
const queue = [...sources];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let s = queue.shift(); s; s = queue.shift()) {
      const result = await look(s).catch((error) => `by hand: ${error.name}`);
      const kind = result.split(':')[0];
      count[kind] = (count[kind] ?? 0) + 1;
      if (kind === 'gone' || kind === 'quote not found') bad += 1;
      if (kind !== 'ok') console.log(`${result} | ${s.where} | ${s.url}`);
    }
  }),
);
console.log(count);
process.exitCode = bad ? 1 : 0;
