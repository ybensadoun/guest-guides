# Counting visits: which parts of a guide guests open

Decided by Yohann on 2 Dec 2026: a third party first (Umami Cloud, the tool Market Market already uses), ours maybe later; and "module-based, not URL-based": Markets is Markets in every guide, so we see from which countries people open which part of a guide and what they open next. Kept by the Analytics conversation; the business numbers themselves are in the private notes, never here.

## What is sent
- One page view each time the part shown changes, named by the part: `/guide/home`, `/guide/markets`, `/guide/emergencies`, `/guide/house-guide`, `/guide/house-page`, `/guide/rubbish`, `/guide/getting-around`, `/guide/eat-and-drink`, `/guide/things-to-do`, `/guide/nightlife`, `/guide/events`, `/guide/map`, `/guide/home-card` (a white card of Home opened as a page), `/guide/more`, `/guide/credits`. A section the list does not know is `/guide/other-<its kind>`.
- Never the guide's own address, a filter, a day or a pin: changing those inside a part sends nothing.
- The guide's name as Umami's tag, to count per guide.
- Once a visit, the event `guide-open` with the guide's language and whether it was opened from the home screen.
- Umami adds what the request itself tells it: country, browser, device, the browser's language. From the first page only, the address of the site the guest came from.
- Nothing that names a guest: no cookie, nothing kept on the phone, no network address kept (Umami's terms and data processing agreement, read 2 Dec 2026; data in the EU).

## Who is not counted
The maker's phone preview (`?embed`), a host's preview (`?preview`), a look at a colour world (`?world`), a host signed in on the device, a check script or another automated browser, any address that is not live (localhost, a test copy), a build with no id. Our own phones and computers: type `localStorage.setItem('umami.disabled', 1)` once in the browser's console on each live address (Umami's own switch).

## Rules
1. One file knows Umami: `engine/src/track.js`. `main.js` calls `seen(route)` and nothing else. Another counter later means changing that file only.
2. A new part of the guide gets its name in `NAMES` or `VIEWS` there, in plain English, the same in every guide and language. Never a guide's address, a place's name or a host's words.
3. Nothing personal is ever sent: no email, no name, no Wi-Fi, no position, nothing a guest typed.
4. The script is asked for only on the live addresses (`HOSTS`), and only when the build has the website's id (`WEBSITE`). Empty id: nothing is loaded.
   The id is the one website of Umami's free plan, shared with Market Market (Yohann, 8 Dec 2026: free, not Pro). In Umami, a guide's pages are the ones whose hostname is hellohouse.guide; their path always starts with `/guide/`, which Market Market never uses. The free plan: 100,000 events a month for both, counting pauses above it until the next month; 6 months kept.
5. What guests and hosts are told changes in the same commit as what is sent: the guide's credits page (`crCount`, six languages) and the maker's privacy page (`onboarding-site/privacy/index.html`).
6. Counting never breaks the guide: offline or blocked, the script does not load and the guide works the same.

## Check
`node engine/scripts/track-check.mjs <site>` must print "Track check OK": a faked Umami, never a real call (one page per part, the names, who is not counted, the script failing, the credits line at 360 px in de and fr). Same one-time Playwright setup as `ux-check.mjs`.

## Not done yet
The maker's own steps (where hosts stop in the builder) are not counted: next piece, with the main conversation, which owns the maker's page.
