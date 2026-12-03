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
| 5 | A bin that goes out every evening is a kind collected on all seven mornings, whatever its id, and a guide may have several. Each is always with tonight's bins, last. The week list does not repeat them on every row: they are said once above the list, and a row with nothing else says so ("red bin only"). | First version; confirmed by Yohann, 13 Nov 2026 ("the red is every day"). Read from the days, not from the id `sanitary`, since 3 Dec 2026 (main conversation, the gaps to close before the original site can stop, Yohann's 'Move to the gaps', 3 Dec 2026) |
| 6 | Until 20:00 the page names the bins collected that morning, to bring back in. | First version |
| 7 | A house with street containers only (no collection days) has no evening and no week: the page says where the containers are, the widget is one line. | Maker, Oct 2026 |
| 8 | Real or nothing: a bin the guide gives no name shows only what goes in it, never a name with nothing in it; a sentence that needs the collection hour is left out when the guide has none; a daily bin is named only as the guide names it (its bin, else its kind). | Yohann, 13 Nov 2026 ("we need to show the end user real information, or we just don't show anything") |
| 9 | The texts the maker gives a house (`engine/scripts/garbage-defaults.json`: the kinds' names, what goes in each, the steps, a missed day) are in the six languages and true for any house: no colour of a bin or a container (it is not known), no place, no village, du in German and je in Dutch. A step never names the collection hour: the week on the page says it. A kind with no collection day says what to do when the street has no container for it (organic). | The ordered list of fixes, `08.1`, Yohann's "Go" of 17 Nov 2026. Before: steps and the missed day in four languages (Catalan and Dutch guests read English), Catalan and Dutch examples copied from Ca La Kimberly ("the green container next to the house"), "Packaging (yellow)", "Sie" |
| 10 | A kind with no collection day says "Any time" only when the guide says where it goes: a house with street containers only, a container the host listed that takes it (one with nothing ticked takes everything), or its point on the guide's map. Else the card names the kind and what goes in it, and no more (`anyTime` in `plan.js`). | `08.3`, 17 Nov 2026. Before: "General waste, Any time" in a house collected at the door, with nowhere to take it |
| 11 | The header's words never touch the yellow corner, in any state, language or width: they wrap beside it, in lines of even length. The UX check measures it (`#s/garbage`, the circle itself). | `08.4`, decided by recommendation in the ordered list, Yohann's "Go" of 17 Nov 2026 (he may still say no). It moves Ca La Kimberly's page: a title of two lines where one ran under the shape. Before, only the empty evening was kept clear (13 Nov) |
| 12 | No word of the rubbish page is cut in two by the browser, in any language: lines wrap between words, or at a soft hyphen of the content; a word wider than its line still wraps, as a last resort, so nothing runs off the page. | Yohann's rule for every project ("no word breaks mid-word"), asked of Rubbish by the main conversation on 21 Nov 2026 after Home (8c226f1) and the lists' rows. Before: 6 to 20 words cut per language at 360 px ("Papierserviet-ten") |
| 13 | The Rubbish step is always in the editor. A guide built without a rubbish page (the host skipped the question in the builder) shows the step under "Needs you" with the builder's one question, how rubbish is collected; the answer makes the file, its section (first of the house's) and its switch, exactly what the generator writes for that answer with no day ticked, from the same default texts. Guests get the tile and the page once the host publishes; before the answer there is no tile and no page. Bins at the house with no day ticked keeps the step under "Needs you", with a line saying guests are sent to the street containers until then. | The Sunday analysis, H5, asked by the main conversation on 22 Nov 2026 for Wednesday's test. One way with Getting around and Nightlife: the module's own ensure function (`cmRubEnsure` in `onboarding-site/src/editor.js`); Guide sections lists a section only once it exists. Before: no step, so a skipped rubbish question could never be answered |
| 14 | "Where the containers are": a place's card reads the host's words first, then the kinds it takes in a row under them (never a column at the far right with a hole beside it), then its pin on a small map, in the look of the lists' maps and credited as they are, close up with the pin in the middle; a tap opens the pin in the guest's maps app. A place with a Google link and no known position keeps its "Map" button; with neither, no map and no hole. From 360 px to a laptop. | Yohann, 1 Dec 2026, with a photo of a built guide on a laptop: "The trash section doesn't show the map, and [...] we should be able to pinpoint where the containers are using the map rather than asking for a Google URL" |
| 15 | The host points where the containers are on a map in the maker; no Google link is asked. The pin is the containers', never the house's: nothing of the house's position is stored with it. A link saved before still works (its position when the link holds one, else the button); a pin placed beside an old link wins and the link is left out. A guide built before 1 Dec 2026 keeps what it has until it is built again or its host places a pin in the editor. The map is the guides' own (MapLibre with OpenFreeMap, credited on the map), opened around the house with no mark for the house; a tap puts the pin, the pin can be dragged, and without a mouse the arrow keys move the map and "Put the pin in the middle of the map" places it. With no position known for the house, or no map to load, there is no map and the host's words say where, as before. A pin placed in the editor shows on the rubbish page's small map at once; the guide's big map gets its point at the next build. | Yohann, 27 Nov 2026: "on the container, we ask for a google url. It's a bit complexe. Why not show a map and ask people to point it" |
| 16 | Words free of grammar: the page never puts an article before a bin's name or makes a word agree with it (a host's own bin name may be of any gender, in six languages). A daily bin is "Every evening: red bin (sanitary textiles)", its bin's name with its kinds in brackets, or the kind's own name when the guide names no bin ("Every evening: Nappies"); a row of the week with nothing else is "red bin only"; under a bin's picture, the bin's name alone ("Small brown bin"), with ", every evening" for a daily one. Keys `gDailyNote`, `gDailyOnly`, `gBinDaily` (`gRedNote`, `gRedOnly`, `gInEvery`, `gIn` removed); a kind's name inside a sentence starts small except in German (`plan.js` `inSentence`). | main conversation, the gaps to close before the original site can stop, Yohann's 'Move to the gaps', 3 Dec 2026. Before: "The red bin (sanitary textiles) goes out every evening.", "in the {bin}", "en el {bin}" |
| 17 | When every kind collected at the house goes out every evening, the week is that one line: no seven equal rows. | main conversation, the gaps to close before the original site can stop, Yohann's 'Move to the gaps', 3 Dec 2026 |
| 18 | A kind kept in the house (`inside: true`) never goes out: not tonight, not in the week, no day; its card has no bin picture and the line under its name is where it is kept, its bin's name with a capital ("In the kitchen"). Colours: a kind may carry `color`, one of the palette in `colors.js` (brown, yellow, blue, green, grey, black, red, orange); without it, the id's colour as before (`--w-<id>`), else grey (`colorOf`, used by the page and the widget, pasted into the maker). | main conversation, the gaps to close before the original site can stop, Yohann's 'Move to the gaps', 3 Dec 2026. Before: the bin `kitchen` and the word `gKitchen`; colours for seven ids only |
| 19 | Places of the guide's map (`items`): a place whose id is a kind's id is that kind's (its card's "On the map", and "Any time", rule 10), for any kind; a place tied to no kind (a recycling centre) is a row with its hours at the end of the page, for any such place; a point that is a listed container's own pin is said by "Where the containers are" and is neither. The paragraph on the recycling centre is `centre`. | main conversation, the gaps to close before the original site can stop, Yohann's 'Move to the gaps', 3 Dec 2026. Before: the ids `glass` and `deixalleria`, the paragraph `deixalleria` |
| 20 | Ca La Kimberly's page is the target and reads as it always did: a guide may say a bin with its article. Beside a bin's name (`bins`, no article, rule 16), two optional sets of words by the same keys: `binsIn`, where a kind goes ("in the small brown bin"), and `binsThe`, the bin with its article ("the red bin"). With them, tonight's bins say "in the small brown bin" and "in the red bin, every evening" under a kind's name; when every daily bin has its article, the week's line is a full sentence per bin, "The red bin (sanitary textiles) goes out every evening."; a day with nothing else says "Solo el cubo rojo" (English and French keep the name: "Red bin only", "Bac rouge seulement"). Without them, the plain words of rule 16, so no sentence is ever wrong in a language. In the maker the host types the bin's name once, with its article ("the small brown bin"): the editor keeps the three ways from it by one rule (`words.js` `binForms`, pasted into the maker as `RUB_WORDS`: the article taken off, "in" put before, Catalan's al and als, German's accusative and strong endings), in the language typed; the other languages get theirs by the translation, as any text. Typed with no article, only the name is kept. | Yohann, 3 Dec 2026: "Ça La kimberly is the target. Remember I do not want it to look different, if anything we need to change the maker to ensure it can support a site like Ça La kimberly". The sentences of rule 16 had changed three lines of its page that morning; they are back, the same to the pixel in six languages |

## Its data

One file per guide, `content/garbage.json` (its `_doc` describes the fields):

- `collectionTime`: the hour collection starts ("06:00"), or empty.
- `fractions`: what is sorted, each with its collection mornings (`days`: all seven, it goes out every evening), its name
  and examples in six languages, the bin it goes in (`bin`, a key of `bins`), `inside: true` for a kind kept in the house
  (its bin's name then says where: "in the kitchen"), and `color` (optional, one of `colors.js`).
- `bins`: the bins' names ("small brown bin"), typed by the host in the editor; kinds may share one. Empty in a guide the
  generator builds: a colour is not known.
- `steps`, `missed`: how it works at the house, and what to do after a missed day.
- `containers`: street containers the host listed: `where` (the host's words, six languages), `takes` (the kinds' ids),
  `lat` and `lng` (the containers' pin: the host's, from the maker's map, or read from a long Google Maps link at the
  build), `map` (a Google Maps link pasted before 1 Dec 2026; left out when there is a pin of the host's).
- `items`: places of the guide's map (rule 19): one with a kind's id is that kind's; any other (a recycling centre, made in
  the editor with its name, a few words, its pin and its hours) is a row at the end of the page. On the guide's big map at
  once (the shared viewer reads them from the guide's content), as utilities: shown when zoomed in.
- `binsIn`, `binsThe` (optional, rule 20): by the keys of `bins`, a bin said in a sentence, six languages: where a kind goes
  ("in the small brown bin") and the bin with its article ("the red bin"). Made by the editor from the bin typed with its
  article (`words.js`); Ca La Kimberly's are its page's own words from before the rule.
- `centre`: a paragraph on the recycling centre, nothing shown while empty.

Where it comes from: the host. Nothing is researched and no outside service is asked, so there are no terms to respect
here. In the maker the host says how rubbish is collected, ticks the collection days of each bin, gives the hour bins
must be out by, lists containers and adds notes; the generator turns that into the file, with default sentences from
`engine/scripts/garbage-defaults.json`. In the editor (`cmRubbish`) the host adds kinds from a short list of ready ones
(`ready` in the same file, with their words) or typed ("Something else"), says how each leaves the house (collected,
street container, kept inside), ticks Every day, names and colours its bin (kinds may share one), deletes a kind, writes
the `centre` paragraph, and adds a recycling centre or another place (name, words, pin, hours, the one kind it takes).
A rebuild from the answers writes the file again from the answers only: what was made in the editor is lost then, as
every editor change is (`docs/plan-single-editor.md`), except through a first draft's Finish my guide, which merges
`garbage/fractions` and `garbage/items` by id.

## Its look

The page, top to bottom: the header card (tonight's bins, or "Nothing tonight"), "How it works at the house", "Where the
containers are", "The week" (the daily bins said once, then seven rows, the evening first, this evening marked; only the daily line when
every kind is daily), "What goes where" (one card per fraction), "Missed the day?" (the `centre` paragraph, then each
place tied to no kind with its hours).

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
| The bins' colours, pasted into the maker as `RUB_COLORS` | `colors.js` | Yes |
| The guide's data, read once | `data.js` | Yes |
| The page | `page.js` | Yes |
| The Home widget | `widget.js` | Yes |
| What it offers on Home: its live tile, wide only (Yohann, 14 Nov 2026) | `offers.js` (read by the frame, `../README.md`) | Yes |
| What Home and the section view call | `index.js`, listed in `../index.js` | Yes |
| Its styles | `engine/src/styles/app.css` (classes starting `.g`, `.gt-tonight`, `.gt[data-k="garbage"]`, colours `--w-*`) | Not yet: they move when the one tile system (plan, proposal 4) rewrites the tiles, so the look is touched once |
| Its words | `engine/src/i18n/<lang>.json`, keys starting `g` (`gTonight`, `gWeek`, ...) and `garbage` | Not yet |
| From the host's answers to the file | `engine/scripts/generate-site.py` (the rubbish part), `engine/scripts/garbage-defaults.json` | Not yet |
| The maker's step and its preview | `onboarding-site/src/src.html` (the fields `rubbish...`), `start.js` (the containers' rows, `containersHTML`, and the pin's map, `pinMapHTML` and `PINMAP`), `editor.js` (`cmRubbish`, `cmRubEnsure`, `cmRubPin`, `rubKindCard`, `rubPlaceCard`, `rubAddKind`), `preview.js`; its check: the group `rubbish` of `onboarding-site/test/check.mjs` | Not yet |

## Still Ca La Kimberly's own

Nothing in the code or in the rules (3 Dec 2026): the daily bin, named bins and their colours, the kind kept in the
kitchen, the recycling centre with its hours are all things the maker's editor makes. Ca La Kimberly's own data was moved
to this shape on 3 Dec 2026 (`inside: true` on its kitchen kind, `centre` for its paragraph) and the bridge that read its
old shape is gone: its page was compared before and after, the same in six languages.
