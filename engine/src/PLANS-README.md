# The plans: which plan a house is on, and what each plan includes

Yohann, 11 Dec 2026: "I want it to be built in a way that if at some point I decide that we had certain functionality
for certain payment tier and we switch them around because we decide to change that something moves to basic or
something is included in basic or not, that's easy to do, that not everything is hard-coded."

So there is one table, and one question.

- **The table**: `engine/src/plans.json`. The plans (cheapest first, the free one first, prices in cents with VAT) and
  one row per feature, saying for each plan `true` (included), `false` (not included) or a number (up to that many).
- **The question**: `engine/src/plans.js`. "Does this house have this feature?" Pure code, no plan named in it.
- **No code outside the table names a plan.** Code asks about a feature by its key (`planHas('nightlife')`), never
  "is this house on plan X". A test fails on any line that does (`engine/scripts/plans.test.mjs`).

Nothing is on for hosts: the master switch is off (and the database part is not applied yet), so every house has
everything and no host sees a price, a lock or a payment screen. Turning it on is Yohann's decision alone.

## To move a feature to another plan, or change a price

1. Change the one value in `engine/src/plans.json` (a feature's `in`, a plan's `price`).
2. Rebuild what carries the table: `cd onboarding-site/src && python3 build.py`, copy `src/index.html` up one level,
   then `npm run build-viewer` from the repo's folder. The worker reads the file itself.
3. `node --test engine/scripts/plans.test.mjs worker/test/plans.test.mjs`, then the picture walk (below).
4. Keep in step: `../PLANS.md` (the notes, what was decided and when) and the price page, when there is one.

No other file changes: the guide, the maker and the worker all read the table.

A new plan: one more entry in `plans` (in price order) and its value in every feature's `in`. A new feature: one more
row with a new `key`; if it switches a section, limits a list or gates a job of the worker, say so in the row
(`sections`, `lists`, `jobs`) and nothing else is needed; if it needs code of its own, the code asks `planHas('<key>')`
(the maker), `plHas(T, house, '<key>')` (the guide) or `P.has('<key>')` (the worker), and a test fails if the key is not
in the table.

## The table's words

| In a feature's row | What it means |
|---|---|
| `key` | The name the code asks by. Never renamed lightly: the code and the tests use it. |
| `name` | For people (the price page later). |
| `in` | Each plan's value: `true`, `false`, or a whole number (a limit). Every row is written as something a host gains, so more is better (`noBadge`, not `badge`). |
| `sections` | Sections of the guide that are not shown without the feature (their tile, page and map pins, and their step in the maker). |
| `lists` | Lists of places that share the feature's number, in this order: the first ones stay. |
| `jobs` | Paid work of the worker that is not done without the feature. A job named by several features runs if the house has one of them. |
| `built: false` | Decided, has its key, but the feature itself does not exist yet: nothing reads it. |

`trialDays` and each plan's `trial` are for Payments (the free month). What a partner earns, who the partners are and
any host's payment data are never in this repo.

## Which plan a house is on

A house stores four things, in its row of `guides` (`worker/plans.sql`): `plan` (an id of the table), `plan_until`
(its end), `plan_how` (trial, paid or gift) and `plan_test` (one of the owner's test houses). Never a list of features.
The database hands them to the code as one object, `house_plan`: `{ on, plan, how, until }`.

| Rule | Decided |
|---|---|
| The plans apply to a house only when the master switch is on, or the house is one of the owner's test houses. Otherwise it has everything. | Brief, 11 Dec 2026: "until he says otherwise every house has every feature" |
| No plan, an unknown plan, or a plan past its end: the free plan (the table's first), by itself, with no job to run at that hour. | Asked by Payments, 12 Dec 2026 |
| `how: gift` (a house free for good): the highest plan of the table that day (its last), whatever `plan` says. | `../PLANS.md` reading 12 |
| A host cannot write these columns: a trigger puts back what was there on any change made through the site. | Brief, 11 Dec 2026 |
| A plan is written only by `set_house_plan(guide, plan, until, how)` and `set_host_plan(owner, plan, until, how)`, for the server's key. Payments calls these and writes the columns in no other way. `set_host_plan` gives every house of a host the same plan, but the houses free for good and the test houses. | `../PLANS.md` reading 15: one plan for all of a host's houses |
| The master switch is one row, `plans_switch.is_on`, read by everybody, changed by the owner alone. | Brief, 11 Dec 2026 |
| A feature the table does not name is never cut: the rule only takes away what it is sure of. | Built so, 12 Dec 2026 |

## Where each feature is switched

One place cuts what guests see, one helper answers the maker, one answers the worker.

**The guide** (`engine/src/viewer.js`, with `plShow`): the database says the house's plan with the guide
(`get_published_guide`'s `plan`; for the host, the row's `house_plan`), and the guide is cut before anything is drawn,
so the maker's phone (the same viewer, `?preview`) shows the same. The copy a phone keeps for offline use is the whole
guide with its plan, cut again at each opening. The data is never changed: a host who moves up a plan gets back
everything they had.

| Feature | What a guide without it shows |
|---|---|
| `markets`, `events`, `transport`, `nightlife` | The section is off, as when a host switches it off. |
| `ownPlaces` | The first places, counted over Eat and drink, Things to do, Nightlife in that order; a list that is not shown takes none of the number. |
| `languages` | The language the host built the guide in when the guide says it (`site.hostLang`), then the guide's own order, up to the number. |
| `homeArrange` | Home as it comes (the host's arrangement is not read). |
| `coloursFromPhoto` | The ready-made colours the picture's colours started from. |
| `coverDrawn` | The host's photo again (their upload, else the cover the guide was built with, else the first photo of the house page); with no photo at all, the cover drawn from the colours, which every plan has. |

**The maker** (`onboarding-site/src/plans.js`, pasted with the rule and the table's values by `build.py` as `PLN`;
prices and names are not pasted): `planHas`, `planLimit`, `planSection`, `planJob`, `planRoom`. In the editor
(`editor.js`): a section the plan leaves out has no step and its row in Guide sections cannot be switched; Home page is
a step only with `homeArrange`; no language more to tick past the number; no place more to add past the number (the
button, the decks, Find more); Find more and the deck of found places only where their job is in the plan; the
artistic cover and the colours from the picture only where the plan has them. Where something is not included the host
reads one line, "Not included in your plan.", with no price and no plan's name.

**The worker** (`worker/plans.mjs`): the job loop asks before any job (`P.job(kind)`), the monthly events refresh and
the monthly Find more ask too. A job refused says so in its row.

Not switched, on purpose or not yet:

- The old builder steps (the fall-back for a first draft that fails): every new house takes the first draft.
- The first research of a new house (the worker's `research` job and the area research before there is a house), the
  first draft and the build: not jobs of the table. Whether a house on the free plan gets them is Yohann's to decide.
- The translation job: the maker limits the ticks; a guide already over its number keeps its translations.
- Food delivery apps in Eat and drink use the `find-transport` job: not searched where `transport` is not in the plan.
- The link preview (`onboarding-site/netlify/edge-functions/guide-preview.js`) reads the guide's name, words and
  picture whole: a drawn cover shows in a shared link's preview on a plan without it.

## Decided, with a key, not built yet

`eventsTwice` (events refreshed twice a month), `noBadge` (no "Made with Hello House Guide" badge: the badge itself does
not exist), `ownDomain` (the guide at the host's own web address), `qrPoster` (a printable poster with the QR code),
`visitsTotal` and `visitsReport` (how often the guide is opened), `copyGuide` (copy a guide to a new house).

Not in the table because not decided (`../PLANS.md`): Open now and places checked monthly, the number of Find more
searches, the ready-made colour worlds, reading the listing again, levels of help.

## To see a plan

- A guide as a plan shows it, for one visit: `hellohouse.guide/<slug>?plan=<id>`. It can only take away: a plan above
  the house's own is ignored.
- The owner's test houses: `hellohouse.guide/?plan=<id>` in the maker puts the house in hand on that plan
  (`?plan=none` takes it off), through the database's `set_test_plan`, which refuses anybody but the owner and any house
  with a real plan. The guide and the maker then show that plan while the master switch stays off.
- The picture walk, nothing real asked or written: `WALK=1 WALK_FILE=./plans-walk.mjs node onboarding-site/test/check.mjs`
  checks and pictures the maker (1280 px and 360 px, French) and the guide (360 px, German and French) with the plans
  off and on each plan of the table, into `onboarding-site/test/shots/plans/`.

## Checks

| Command | What it proves |
|---|---|
| `node --test engine/scripts/plans.test.mjs` | The table is well made; the question; the cut; moving a feature is one change of the table; every key the code asks about is in the table; no code names a plan. |
| `node --test worker/test/plans.test.mjs` | The worker asks before paid work; no answer from the database never stops work. |
| `PGLITE=<folder> node --test worker/test/plans-sql.test.mjs` | The database part on a Postgres in memory: a host cannot give their house a plan, the server's key can, the owner alone turns the plans on and marks a test house. Needs `@electric-sql/pglite` (skipped without it, and says so). |
| The picture walk (above) | The maker and the guide show each plan's column, nothing overlaps or leaves the screen. |
