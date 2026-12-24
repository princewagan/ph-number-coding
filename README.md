# Coding ba ako?

Number coding rules in Metro Manila and Baguio as open data, with a source and a date for every one.

**The page: https://princewagan.github.io/ph-number-coding/** (in English and Filipino). Tap the last digit of your plate and see if you are banned right now, and where.

Number coding keeps a car off the road during set hours one weekday a week, by the last digit of its plate: 1 and 2 on Monday, 3 and 4 on Tuesday, 5 and 6 on Wednesday, 7 and 8 on Thursday, 9 and 0 on Friday. The confusing part is where:

| Roads | Rule |
| --- | --- |
| Main roads run by the MMDA: EDSA, C5, Roxas Boulevard, Commonwealth and others | 7–10 AM and 5–8 PM |
| City roads in Caloocan, Las Piñas, Mandaluyong, Manila, Parañaque, Pasay, Pasig, Quezon City, San Juan and Valenzuela | same as the MMDA |
| City roads in Makati | 7 AM–7 PM, no window hours |
| City roads in Marikina and Taguig | no coding, but the main roads that pass through still have it |
| City roads in Malabon, Muntinlupa, Navotas and Pateros | not confirmed |
| Baguio's city center | 7 AM–7 PM, no window hours, also on holidays |

As of December 24, 2026. Each file in [`data/places`](data/places) has the quotes, how sure we are and, where we found one, the ordinance number. `mainRoads` are the MMDA roads that have coding inside a city with a different rule, `fine` is in pesos, and `ncap` is about traffic cameras.

## What it does

- **It counts holidays and the suspensions we know about.** We add suspensions by hand, so a new one can be missing for a while. On December 24, 2026 the MMDA had lifted coding, but three of the four "coding today" pages we opened still said plates 7 and 8 were coded.
- **It says "unknown" instead of guessing.** That happens when official sources are missing or disagree, or when nobody has rechecked a rule for 180 days.
- **It keeps city roads and main roads apart.** Taguig has no coding, but C5 inside Taguig does.

## Use it in your app

[`rules.json`](rules.json) has everything in one file. [`src/coding.js`](src/coding.js) reads it, in about 100 lines and without dependencies:

```js
import { check } from './src/coding.js';

const rules = await (await fetch('https://princewagan.github.io/ph-number-coding/rules.json')).json();
check(rules, { plate: 'NAB 1231', place: 'mmda', at: '2027-01-04T08:00' });
// { digit: 1, place: 'mmda', date: '2027-01-04', day: 'mon', time: '08:00',
//   answer: 'coded', why: 'coding-hours', until: '10:00', unconfirmed: true,
//   next: { date: '2027-01-04', from: '17:00', to: '20:00' } }
```

Load the file each time instead of keeping a copy, because a copy misses new suspensions. `place` is a file name in `data/places`. `at` is a Date, milliseconds, or text such as `2027-01-04T08:00` or `2027-01-04 08:00`, which means Manila time unless it has a time zone. Other ways to write a time are refused. Always give a time: a date alone means midnight, when nobody is banned. `answer` is `coded`, `clear` or `unknown`, and `next` is the first ban after this one.

`unconfirmed: true` means we haven't seen all the advisories of that day, so coding may have been lifted. There is no official feed for those. When a storm comes, look at [the MMDA's Facebook page](https://www.facebook.com/MMDAPH) first. Makati and Baguio announce their own.

## Something wrong or missing?

[Open an issue](https://github.com/princewagan/ph-number-coding/issues/new/choose) with a link to the ordinance or official post, or edit a file in `data/` and run:

```sh
npm run build                 # checks the data and writes rules.json
npm test
node tools/check-sources.js   # looks for each quote at its source, and lists what to check by hand
node tools/site.js --serve    # the page, on http://localhost:4700
```

What we need most: the 2023 traffic ordinances of Malabon, Navotas and Pateros, and a clear statement from Muntinlupa.

## Licenses

- Code: [MIT](LICENSE)
- Data: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), credit "ph-number-coding". Quotes belong to their publishers.
- `data/map.geojson`: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL](https://opendatacommons.org/licenses/odbl/1-0/)
- Fonts in `web/fonts`: SIL Open Font License

This is not an MMDA or government project, and it is not legal advice. It was built with [Claude Code](https://claude.com/claude-code).
