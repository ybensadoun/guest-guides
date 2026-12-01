# Rubbish (module `garbage`)

What a guest needs to know about rubbish at the house: what to take out this evening, how sorting works, the week, what
goes in which bin, what to do after a missed day. On Home it is one widget: tonight's bins.

This is the first part of the guide kept as a module of its own (Yohann, 13 Nov 2026: "think of everything module by
module"). Read this page before changing how the module behaves, and write a changed rule here with its date.

The look and the behaviour of Ca La Kimberly's rubbish widget and page are the reference (Yohann, 13 Nov 2026: "exactly
how we had it before, I think this module was working very well [...] the look and feel was quite good"). A change to
this module is checked against them pixel for pixel, before and after.

## The rules

| # | Rule | Decided |
|---|---|---|
| 1 | Collection is in the morning, so the guide speaks of the evening before: "Friday evening, collected Saturday morning". The host ticks collection days; the guide never asks a guest to work out the evening. | First version of the guide |
| 2 | The widget and the page's header show only what goes out this evening, which is what is collected the next morning. Nothing about later days: the week list on the page is for that. | Yohann, 13 Nov 2026: "let's only show what they need to take out on this evening, which means that it will be collected in the next morning" |
| 3 | An evening with nothing to take out says "Nothing tonight" and no more. Never the word "Tonight" over an empty list. | Yohann, 13 Nov 2026 ("the whole point of this widget is that it should show what is on tonight, not just tonight"; then "Only Nothing tonight") |
| 4 | Before the collection hour, when this morning has a collection, its bins are still to go out: "Before 6:00", with the guide's own hour. With no hour in the guide, or nothing this morning, the day reads as its evening. | First version; the guide's own hour since 13 Nov 2026 |
| 5 | A bin that goes out every evening (Ca La Kimberly's red bin) is always with tonight's bins, last. The week list does not repeat it on every row: it is said once above the list, and a row with nothing else says "red bin only". | First version; confirmed by Yohann, 13 Nov 2026 ("the red is every day") |
| 6 | Until 20:00 the page names the bins collected that morning, to bring back in. | First version |
| 7 | A house with street containers only (no collection days) has no evening and no week: the page says where the containers are, the widget is one line. | Maker, Oct 2026 |
| 8 | Real or nothing: a bin the guide gives no name shows only what goes in it, never "in the" with nothing after; a sentence that needs the collection hour is left out when the guide has none; "red bin only" is only said in a guide that has that bin. | Yohann, 13 Nov 2026 ("we need to show the end user real information, or we just don't show anything") |
| 9 | The texts the maker gives a house (`engine/scripts/garbage-defaults.json`: the kinds' names, what goes in each, the steps, a missed day) are in the six languages and true for any house: no colour of a bin or a container (it is not known), no place, no village, du in German and je in Dutch. A step never names the collection hour: the week on the page says it. A kind with no collection day says what to do when the street has no container for it (organic). | The ordered list of fixes, `08.1`, Yohann's "Go" of 17 Nov 2026. Before: steps and the missed day in four languages (Catalan and Dutch guests read English), Catalan and Dutch examples copied from Ca La Kimberly ("the green container next to the house"), "Packaging (yellow)", "Sie" |
| 10 | A kind with no collection day says "Any time" only when the guide says where it goes: a house with street containers only, a container the host listed that takes it (one with nothing ticked takes everything), or its point on the guide's map. Else the card names the kind and what goes in it, and no more (`anyTime` in `plan.js`). | `08.3`, 17 Nov 2026. Before: "General waste, Any time" in a house collected at the door, with nowhere to take it |
| 11 | The header's words never touch the yellow corner, in any state, language or width: they wrap beside it, in lines of even length. The UX check measures it (`#s/garbage`, the circle itself). | `08.4`, decided by recommendation in the ordered list, Yohann's "Go" of 17 Nov 2026 (he may still say no). It moves Ca La Kimberly's page: a title of two lines where one ran under the shape. Before, only the empty evening was kept clear (13 Nov) |
| 12 | No word of the rubbish page is cut in two by the browser, in any language: lines wrap between words, or at a soft hyphen of the content; a word wider than its line still wraps, as a last resort, so nothing runs off the page. | Yohann's rule for every project ("no word breaks mid-word"), asked of Rubbish by the main conversation on 21 Nov 2026 after Home (8c226f1) and the lists' rows. Before: 6 to 20 words cut per language at 360 px ("Papierserviet-ten") |
| 13 | The Rubbish step is always in the editor. A guide built without a rubbish page (the host skipped the question in the builder) shows the step under "Needs you" with the builder's one question, how rubbish is collected; the answer makes the file, its section (first of the house's) and its switch, exactly what the generator writes for that answer with no day ticked, from the same default texts. Guests get the tile and the page once the host publishes; before the answer there is no tile and no page. Bins at the house with no day ticked keeps the step under "Needs you", with a line saying guests are sent to the street containers until then. | The Sunday analysis, H5, asked by the main conversation on 22 Nov 2026 for Wednesday's test. One way with Getting around and Nightlife: the module's own ensure function (`cmRubEnsure` in `onboarding-site/src/editor.js`); Guide sections lists a section only once it exists. Before: no step, so a skipped rubbish question could never be answered |
| 14 | "Where the containers are": a place's card reads the host's words first, then the kinds it takes in a row under them (never a column at the far right with a hole beside it), then its pin on a small map, in the look of the lists' maps and credited as they are, close up with the pin in the middle; a tap opens the pin in the guest's maps app. A place with a Google link and no known position keeps its "Map" button; with neither, no map and no hole. From 360 px to a laptop. | Yohann, 1 Dec 2026, with a photo of a built guide on a laptop: "The trash section doesn't show the map, and [...] we should be able to pinpoint where the containers are using the map rather than asking for a Google URL" |
| 15 | The host points where the containers are on a map in the maker; no Google link is asked. The pin is the containers', never the house's: nothing of the house's position is stored with it. A link saved before still works (its position when the link holds one, else the button); a pin placed beside an old link wins and the link is left out. A guide built before 1 Dec 2026 keeps what it has until it is built again or its host places a pin in the editor. The map is the guides' own (MapLibre with OpenFreeMap, credited on the map), opened around the house with no mark for the house; a tap puts the pin, the pin can be dragged, and without a mouse the arrow keys move the map and "Put the pin in the middle of the map" places it. With no position known for the house, or no map to load, there is no map and the host's words say where, as before. A pin placed in the editor shows on the rubbish page's small map at once; the guide's big map gets its point at the next build. | Yohann, 27 Nov 2026: "on the container, we ask for a google url. It's a bit complexe. Why not show a map and ask people to point it" |

## Its data

One file per guide, `content/garbage.json` (its `_doc` describes the fields):

- `collectionTime`: the hour collection starts ("06:00"), or empty.
- `fractions`: what is sorted (organic, packaging, paper, rest, glass, and in Ca La Kimberly sanitary and kitchen), each
  with its collection mornings (`days`), its name and examples in six languages, and the bin it goes in (`bin`).
- `bins`: the bins' names ("small brown bin"). Empty in a guide the maker builds: a colour is not known.
- `steps`, `missed`: how it works at the house, and what to do after a missed day.
- `containers`: street containers the host listed: `where` (the host's words, six languages), `takes` (the kinds' ids),
  `lat` and `lng` (the containers' pin: the host's, from the maker's map, or read from a long Google Maps link at the
  build), `map` (a Google Maps link pasted before 1 Dec 2026; left out when there is a pin of the host's).
- `items`: points for the guide's map (a glass container, the recycling centre).

Where it comes from: the host. Nothing is researched and no outside service is asked, so there are no terms to respect
here. In the maker the host says how rubbish is collected, ticks the collection days of each bin, gives the hour bins
must be out by, lists containers and adds notes; the generator turns that into the file, with default sentences from
`engine/scripts/garbage-defaults.json`.

## Its look

The page, top to bottom: the header card (tonight's bins, or "Nothing tonight"), "How it works at the house", "Where the
containers are", "The week" (seven rows, the evening first, this evening marked), "What goes where" (one card per
fraction), "Missed the day?".

On Home, one wide widget in three states:

| State | What it shows |
|---|---|
| Bins go out this evening | "Tonight" (or "Before 6:00" in the early morning), then each bin with its name |
| Nothing goes out this evening | The short tile, with the one line "Nothing tonight" |
| Street containers only | The short tile, with the one line "Street containers, any time" |

## Where its code is

| Part | Where | In the module? |
|---|---|---|
| The rules, pure and tested | `plan.js` (tests: `engine/scripts/garbage-plan.test.mjs`) | Yes |
| The guide's data, read once | `data.js` | Yes |
| The page | `page.js` | Yes |
| The Home widget | `widget.js` | Yes |
| What it offers on Home: its live tile, wide only (Yohann, 14 Nov 2026) | `offers.js` (read by the frame, `../README.md`) | Yes |
| What Home and the section view call | `index.js`, listed in `../index.js` | Yes |
| Its styles | `engine/src/styles/app.css` (classes starting `.g`, `.gt-tonight`, `.gt[data-k="garbage"]`, colours `--w-*`) | Not yet: they move when the one tile system (plan, proposal 4) rewrites the tiles, so the look is touched once |
| Its words | `engine/src/i18n/<lang>.json`, keys starting `g` (`gTonight`, `gWeek`, ...) and `garbage` | Not yet |
| From the host's answers to the file | `engine/scripts/generate-site.py` (the rubbish part), `engine/scripts/garbage-defaults.json` | Not yet |
| The maker's step and its preview | `onboarding-site/src/src.html` (the fields `rubbish...`), `start.js` (the containers' rows, `containersHTML`, and the pin's map, `pinMapHTML` and `PINMAP`), `editor.js` (`cmRubbish`, `cmRubEnsure`, `cmRubPin`), `preview.js`; its check: the group `rubbish` of `onboarding-site/test/check.mjs` | Not yet |

## Still Ca La Kimberly's own

Things the code or the data hold that a guide the maker builds cannot have, or that are written for one house. Each is a
decision to take, one at a time:

- The bin that goes out every evening is known by its name in the data (`sanitary`), and the words say "red bin
  (sanitary textiles)". The maker has no such bin to offer.
- Named bins and their colours, the "used oil and batteries" card in the kitchen, the recycling centre with its hours:
  only in Ca La Kimberly's file, written by hand.
