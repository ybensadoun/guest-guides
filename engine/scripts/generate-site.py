#!/usr/bin/env python3
"""Turn a Porta onboarding submission into sites/<slug>/ (the mechanical part).

Usage:
  python3 engine/scripts/generate-site.py <submission-dir> --slug <slug> --lat <lat> --lng <lng>
      [--src en] [--translations <file.json>] [--research <dir>]

<submission-dir> holds what the onboarding page stored:
  host.json                 the hosts/<uid> document (answers, status...)
  uploads/<id>.json         one document per upload (kind, room, dataUrl or assetId)
  assets/<assetId>.<ext>    files for uploads stored as assets (fetched separately)

What it does: site.json (name, languages, modules, the colour world: answers.world, see "the
look" below), theme.css (a comment only: the world gives every colour), house.json, the house guide (message.json) from the host's own words,
arrival/extras pages, quick calls, sections.json, photos, logo and icons, and research-todo.md:
the list of researched modules (eat, markets, things to do...) still to fill by hand or by an agent.
Texts are kept in the host's language; --translations adds the other languages
({"source text": {"es": "...", "fr": "..."}}). Re-running is safe: researched content files
that already exist are never overwritten.
"""
import argparse, base64, io, json, math, os, re, sys, unicodedata
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
ENGINE_LANGS = ['en', 'es', 'fr', 'ca', 'de', 'nl']

ap = argparse.ArgumentParser()
ap.add_argument('src_dir'); ap.add_argument('--slug', required=True)
ap.add_argument('--lat', type=float, required=True); ap.add_argument('--lng', type=float, required=True)
ap.add_argument('--src', default='en'); ap.add_argument('--translations')
ap.add_argument('--research', default=None, help='folder with researched content files (emergency.json, markets.json, todo.json...) copied into the site when missing')
args = ap.parse_args()

S = Path(args.src_dir)
host = json.loads((S / 'host.json').read_text())
A = host.get('answers', host)
ups = [json.loads(p.read_text()) | {'_id': p.stem} for p in sorted((S / 'uploads').glob('*.json'))] if (S / 'uploads').exists() else []
TR = json.loads(Path(args.translations).read_text()) if args.translations else {}
SITE = ROOT / 'sites' / args.slug
for d in ['content', 'public/guide', 'public/icons', 'i18n', 'docs']: (SITE / d).mkdir(parents=True, exist_ok=True)
# No language ticked (answers from before 22 Nov 2026, or only Italian or Portuguese, which the engine does not have): the
# six, the host's own language first, as the builder ticks them for a new guide.
LANGS = [l for l in (A.get('languages') or []) if l in ENGINE_LANGS] or [args.src] + [l for l in ENGINE_LANGS if l != args.src]
if args.src not in LANGS: LANGS = [args.src] + LANGS
untranslated = set()
# The generator's own fixed lines in the six languages (engine/scripts/generator-words.json; engine/src/modules/info/README.md,
# rule 19): a line it knows is said in our words in every language of the guide, before any translations file, so a first
# draft (one language, nothing translated) never shows English, and every guide says it the same. Never marked untranslated.
# A host's language outside the six: as before (translated as any text).
GW = json.loads((ROOT / 'engine/scripts/generator-words.json').read_text())
def words(text):
    if args.src not in ENGINE_LANGS: return None
    w = GW['lines'].get(text)
    if not w:
        m = re.fullmatch(r'(.+?) (\d{1,2})', text)   # the builder's "Bedroom 2"
        if m and m.group(1) in GW['numbered']: w = {l: f"{x} {m.group(2)}" for l, x in GW['lines'][m.group(1)].items()}
    return {l: w.get(l) or w['en'] for l in LANGS} if w else None
def W(key, **vals):   # a line with a value put in (generator-words.json templates), in every language of the guide
    t = GW['templates'][key]
    return {l: (t.get(l) or t['en'] if args.src in ENGINE_LANGS else t['en']).format(**vals) for l in LANGS}

def L(text):
    """A text in every language of the site: the host's words plus translations when given."""
    text = (text or '').strip()
    w = words(text)
    if w: return w
    out = {args.src: TR.get(text, {}).get(args.src, text)}  # a host writing in another language can also translate the generator's own English lines into it
    if text and text not in TR: untranslated.add(text)      # in the source language too: a listing's words can be in another one
    for l in LANGS:
        if l == args.src: continue
        t = TR.get(text, {}).get(l)
        if t: out[l] = t
        elif text: untranslated.add(text); out[l] = out[args.src]   # shown in the host's words until translated: never an empty text
    return out

# What a place offers (engine/src/amenities.json, the builder's list): items named in six languages. am_ids turns answers
# into ids: ids stay, words the list knows (a listing's words in any of the six languages, Airbnb's own titles, the
# builder's former chips) become ids, the rest stays as the host wrote it. The same rules as the builder (onboarding-site/src/amen.js).
AM = json.loads((ROOT / 'engine/src/amenities.json').read_text())
AM_BY = {x['id']: x for x in AM['items']}
am_fold = lambda s: re.sub(r'\s+', ' ', ''.join(c for c in unicodedata.normalize('NFD', str(s or '')) if unicodedata.category(c) != 'Mn').lower().replace('’', "'")).strip()
AM_WORDS = {}
for x in AM['items']:
    for w in [*x['t'].values()] + ([] if x.get('k', '-') == '-' else x['k'].split(',')): AM_WORDS.setdefault(am_fold(w), x['id'])
AM_KINDS = {}
for x in AM['items']:
    if x.get('of'): AM_KINDS.setdefault(x['of'], []).append(x)
def am_kind(i, s):   # the one kind of an item the listing's words name ("Gas stove" is a gas hob), else the item itself
    ks = [x for x in AM_KINDS.get(i, []) if re.search(x['rx'], am_fold(s))]
    return ks[0]['id'] if len(ks) == 1 else i
am_kin = lambda i: [i] + [x['id'] for x in AM_KINDS.get(i, [])]   # an item and its kinds
def am_match(s):   # "Free washer – In unit", "Lavadora en el alojamiento (Gratis)", "50-inch HDTV": the words before the details
    full = am_fold(s); head = re.split(r':|\s[–-]\s|\(|,', full)[0].strip()
    loose = re.sub(r' (de \d+ pulgadas|en el (alojamiento|edificio)|de acero inoxidable( de .+)?)$', '', re.sub(r'^(.* )?stainless steel ', '', re.sub(r'^\d+[- ]?inch ', '', re.sub(r'^((free|private|shared|indoor|outdoor|in-unit|heated) )+', '', head))))
    i = next((AM_WORDS[w] for w in (full, head, loose) if w in AM_WORDS), '')
    return am_kind(i, full) if i else ''
am_ids = lambda xs: list(dict.fromkeys(x if x in AM_BY else (am_match(x) or x) for x in xs if x))
am_t = lambda x: {l: x['t'][l] for l in LANGS if l in x['t']}

def text_lines(t):
    return [re.sub(r'^\s*[-*•]\s*', '', x).strip() for x in (t or '').splitlines() if x.strip()]
def lines(k): return text_lines(A.get(k))

# ---------- images ----------
def load_upload(u):
    if u.get('dataUrl'):
        return Image.open(io.BytesIO(base64.b64decode(u['dataUrl'].split(',', 1)[1])))
    if u.get('assetId'):
        for p in (S / 'assets').glob(u['assetId'] + '.*'):
            return Image.open(p)
    return None

def save_jpg(img, path, maxw=1600):
    img = ImageOps.exif_transpose(img).convert('RGB')
    img.thumbnail((maxw, maxw))
    img.save(path, 'JPEG', quality=84, optimize=True)

by_kind = {}
for u in ups: by_kind.setdefault(u.get('kind'), []).append(u)

# The host's logo, when they gave one (the guide's icons, and its colours when the host picked "From your logo").
logo_up = (by_kind.get('logo') or [None])[0]
logo_im = load_upload(logo_up) if logo_up else None
def on_white_bg(im):   # a transparent logo is read on white, not on black
    im = ImageOps.exif_transpose(im).convert('RGBA'); bg = Image.new('RGBA', im.size, (255, 255, 255, 255)); bg.alpha_composite(im); return bg.convert('RGB')
# Colours from the host's logo or cover picture, in older answers (answers.colorsFrom, before the colour worlds).
CF = str(A.get('colorsFrom') or '').lower()
COLORS_FROM = 'logo' if 'logo' in CF else 'cover' if ('cover' in CF or 'photo' in CF or 'picture' in CF) else 'look'
def cover_im():
    cv = (by_kind.get('cover') or [None])[0]
    im = load_upload(cv) if cv else None
    url = str(A.get('coverUrl') or '').split('?')[0]
    if not im and url.startswith('https://a0.muscache.com/'):
        try: im = Image.open(io.BytesIO(urllib.request.urlopen(urllib.request.Request(url + '?im_w=720', headers={'User-Agent': 'Mozilla/5.0'}), timeout=20).read()))
        except Exception as e: print('cover for the colours not downloaded:', e)
    return im
import urllib.request
# ---------- the look: a colour world ----------
# A guide's colours come from a colour world (engine/src/worlds.js; Yohann, 10 Nov 2026: a host picks a colour world
# instead of a layout), the maker's answers.world: one of the six worlds, or 'cover' / 'logo', "From your picture", with
# answers.worldOwn, the world the maker made from that picture in the browser and showed the host (engine/src/
# picture-world.js), kept as it is. Older answers have no world: colorsFrom naming the logo or the cover picture is that
# choice; anything else is the world Bauhaus summer. The old layouts (answers.mood: soft, minimal, mediterranean, rural)
# were removed on 14 Nov 2026: mood is no longer read.
WORLD_IDS = ['bauhaus', 'sea', 'country', 'tropical', 'night', 'stone']   # engine/src/worlds.js WORLDS
_asked = A.get('world')
if isinstance(_asked, str) and (_asked in WORLD_IDS or _asked in ('cover', 'logo')): CHOICE = _asked
elif COLORS_FROM in ('cover', 'logo'): CHOICE = COLORS_FROM
else: CHOICE = 'bauhaus'
# The colour world gives every colour (worlds.js worldTokens, through engine/scripts/world-of.mjs, the
# engine's own rule; Python keeps no copy of it). theme.css sets no colour, and the world's own fonts are added by the
# engine (site.config.js siteFonts), so theme.fonts lists none.
ROLES = ('deep', 'strong', 'fresh', 'light', 'warm')
def own_world(w):   # a world with colours of its own, as engine/site.config.js siteWorld accepts it, nothing more
    return (isinstance(w, dict) and isinstance(w.get('base'), str) and w['base'] in WORLD_IDS
            and all(k == 'base' or (k in ROLES and isinstance(v, str) and re.fullmatch(r'#[0-9a-fA-F]{6}', v)) for k, v in w.items()))
def world_of(ask):   # {world} or {pixels}: {world, tokens}; a failure stops the build
    import shutil, subprocess
    node, script = shutil.which('node'), ROOT / 'engine/scripts/world-of.mjs'
    if not node: sys.exit(f'generate-site: node is not on the PATH, and the colour world needs it ({script.relative_to(ROOT)})')
    try: r = subprocess.run([node, str(script)], input=json.dumps(ask), capture_output=True, text=True, timeout=60)
    except Exception as e: sys.exit(f'generate-site: {script.relative_to(ROOT)} could not be run: {e}')
    if r.returncode != 0: sys.exit(f'generate-site: {script.relative_to(ROOT)} failed (exit {r.returncode}): {(r.stderr or r.stdout).strip()}')
    return json.loads(r.stdout)
FROM_PICTURE = {'cover': "the host's cover picture", 'logo': "the host's logo"}
picked = None   # the picture the world was made from: 'cover' or 'logo'
if CHOICE in ('cover', 'logo'):
    own = A.get('worldOwn')
    if own_world(own): WO, picked = world_of({'world': own}), CHOICE   # the look the maker showed, as it is
    else:
        if own is not None: print('worldOwn is not a colour world, made again from the picture:', json.dumps(own)[:200])
        # The picture as the maker reads it: on white (a transparent logo reads as on paper), 96 x 96, its RGB bytes.
        try:
            im = (logo_im if CHOICE == 'logo' else cover_im())
            px = on_white_bg(im).resize((96, 96)).tobytes() if im else None
        except Exception as e:
            print(f'{FROM_PICTURE[CHOICE]} could not be read:', e); px = None
        if px: WO, picked = world_of({'pixels': base64.b64encode(px).decode()}), CHOICE
        else:
            print(f'colours from {FROM_PICTURE[CHOICE]}: no picture to read, the guide is in the world "bauhaus"')
            WO = world_of({'world': 'bauhaus'})
else: WO = world_of({'world': CHOICE})
WORLD, T = WO['world'], WO['tokens']
# The world's colours wherever a colour is needed below (the icons' tile, the maskable icon's paper, the manifest):
# accents in the old order, blue, red, yellow, orange, green, the roles after the contrast rule.
palette = {'paper': T['--paper'], 'ink': T['--ink'], 'accents': [T['--blue'], T['--red'], T['--yellow'], T['--orange'], T['--green']]}
a = palette['accents'] + palette['accents']
_which = f'the colour world "{WORLD}"' if isinstance(WORLD, str) else f'the colour world "{WORLD["base"]}" with colours of its own'
_tc = SITE / 'theme.css'
if _tc.exists() and _tc.read_text().lstrip().startswith('/* designed:'):
    print('theme.css was designed by hand: kept as is')   # the design pass owns it once it starts with "/* designed:"
else:
    _tc.write_text(f"""/* {A.get('guideName') or A.get('placeName')}: {_which}{', from ' + FROM_PICTURE[picked] if picked else ''} (engine/src/worlds.js, theme.world in site.json) gives every colour and the titles' font: this file sets none.
   Edit freely: tokens here sit on top of the engine look and the world. */
""")

# ---------- photos, cover, logo, icons ----------
# Cover photo: the host's own upload wins; otherwise the listing's cover photo is saved below (house.jpg), and the host
# can choose a cover drawn from the theme colours instead (answers.coverChoice = 'drawn').
cover = (by_kind.get('cover') or [None])[0]
own_cover = bool(cover and (im := load_upload(cover)))
if own_cover: save_jpg(im, SITE / 'public/house.jpg', 1800)

ROOM_KEY = {'Living room': 'living', 'Kitchen': 'kitchen', 'Bedroom': 'bedrooms', 'Bathroom': 'bathrooms', 'Pool': 'pool', 'Garden': 'outside',
            'Terrace': 'outside', 'Outside': 'outside', 'Office': 'office', 'Laundry': 'laundry', 'View': 'outside', 'Other': 'other', '': 'other'}
room_photos, tour = {}, {}   # by kind of room, for the house guide; by the room's own name ("Bedroom 2"), for the house page
# A small copy of every room photo, guide/s/<name>, for the rows of small pictures (the house page's photo tour): a guest's
# phone loads those first and a large one only when a photo is opened (engine/src/modules/house/README.md, rule 19).
SMALL_W = 480
# A photo's name is its place in the host's list within its kind of room ("bedrooms-3"), counted whether or not the
# picture could be read that day (room_slot, taken before the picture is opened): a first draft and its Finish, or two
# builds, then give the same picture the same name even when a download failed in one of them (2 Dec 2026: before, the
# later photos took the missing one's name, and a host's arrangement of photos could show other pictures).
room_n = {}
def room_slot(u):
    key = ROOM_KEY.get(u.get('room', ''), 'other'); room_n[key] = room_n.get(key, 0) + 1
    return key, room_n[key]
def keep_room_photo(im, u, slot):
    key, n = slot; room_photos.setdefault(key, [])
    f = f'guide/{key}-{n}.jpg'
    save_jpg(im, SITE / 'public' / f)
    (SITE / 'public/guide/s').mkdir(parents=True, exist_ok=True)
    sm = ImageOps.exif_transpose(im).convert('RGB'); sm.thumbnail((SMALL_W, SMALL_W)); sm.save(SITE / 'public/guide/s' / f'{key}-{n}.jpg', 'JPEG', quality=72, optimize=True)
    room_photos[key].append(f)
    label = str(u.get('label') or u.get('room') or '').strip()
    if label and label != 'Other': tour.setdefault(label.lower(), {'n': label, 'c': u.get('room', ''), 'photos': []})['photos'].append(f)
for i, u in enumerate(by_kind.get('photo', [])):
    slot = room_slot(u); im = load_upload(u)
    if not im: continue
    keep_room_photo(im, u, slot)

# Photos taken from the host's listing arrive as links (the listing_photos form field), with the room the host confirmed.
def _listing_photos():
    raw = host.get('listing_photos') or A.get('listing_photos') or []
    if isinstance(raw, str):
        try: raw = json.loads(raw or '[]')
        except Exception: raw = []
    if not raw and (S / 'listing_photos.json').exists():
        try: raw = json.loads((S / 'listing_photos.json').read_text())
        except Exception: raw = []
    return [x for x in raw if isinstance(x, dict) and str(x.get('url', '')).startswith('https://a0.muscache.com/')]
import urllib.request
from concurrent.futures import ThreadPoolExecutor
# Fetched eight at a time (a listing brings up to 60 photos since 1 Dec 2026: one after the other, a slow one held the
# whole build), kept in the listing's order. A copy saved next to the submission (listing_photos/00.img, in the same
# order) wins over the download.
def _fetch_listing_photo(job):
    idx, x = job
    local = next(iter((S / 'listing_photos').glob(f'{idx:02d}.*')), None) if (S / 'listing_photos').exists() else None
    try:
        if local: return local.read_bytes()
        req = urllib.request.Request(x['url'] + '?im_w=1200', headers={'User-Agent': 'Mozilla/5.0'})
        return urllib.request.urlopen(req, timeout=20).read()
    except Exception as e:
        return e
_lp = _listing_photos()
with ThreadPoolExecutor(max_workers=8) as _pool: _lp_bytes = list(_pool.map(_fetch_listing_photo, enumerate(_lp)))
for idx, x in enumerate(_lp):
    slot = room_slot(x)
    try:
        if isinstance(_lp_bytes[idx], Exception): raise _lp_bytes[idx]
        im = Image.open(io.BytesIO(_lp_bytes[idx])); im.load()
    except Exception as e:
        print('listing photo not downloaded:', x['url'], e); continue
    if not cover and str(A.get('coverUrl', '')).split('?')[0] == x['url']: save_jpg(im, SITE / 'public/house.jpg', 1800)   # the listing's own cover photo
    keep_room_photo(im, x, slot)

# The cover the host picked among the listing photos, when it is not one of the photos kept for the house guide
_cu = str(A.get('coverUrl') or '').split('?')[0]
if not cover and not (SITE / 'public/house.jpg').exists() and _cu.startswith('https://a0.muscache.com/'):
    try:
        req = urllib.request.Request(_cu + '?im_w=1440', headers={'User-Agent': 'Mozilla/5.0'})
        save_jpg(Image.open(io.BytesIO(urllib.request.urlopen(req, timeout=20).read())), SITE / 'public/house.jpg', 1800)
    except Exception as e: print('cover photo not downloaded:', _cu, e)

def square(im, size):
    im = ImageOps.exif_transpose(im).convert('RGBA')
    return ImageOps.fit(im, (size, size), Image.LANCZOS)
# The logo only when the host gave one: no made-up logo (decided 28 Oct 2026), the guide then shows none. The phone and
# browser icons come from the logo, else from the house photo or the first room photo, else Hello House Guide's mark on a
# paper square (hello-house-icon-512.png beside this script, since 8 Dec 2026; a plain tile in the first accent before).
# Only the icons: the mark is never the guide's logo.
if logo_im: square(logo_im, 256).save(SITE / 'public/logo-head.png')
house_jpg = SITE / 'public/house.jpg'
first_room = next((SITE / 'public' / f for fs in room_photos.values() for f in fs), None)
HH_ICON = Path(__file__).resolve().parent / 'hello-house-icon-512.png'
icon_im = logo_im or (Image.open(house_jpg) if house_jpg.exists() else Image.open(first_room) if first_room else Image.open(HH_ICON))
for fn, sz in [('favicon.png', 64), ('apple-touch-icon.png', 180), ('icons/icon-192.png', 192), ('icons/icon-512.png', 512)]:
    square(icon_im, sz).save(SITE / 'public' / fn)
mask = Image.new('RGBA', (512, 512), palette['paper']); mask.alpha_composite(square(icon_im, 410), (51, 51)); mask.save(SITE / 'public/icons/icon-maskable-512.png')

# ---------- researched content (done outside this script: web research) ----------
# Research is written in one language: every text goes through L() like the host's own words, so it is translated
# (second pass with --translations) and never left empty in another language of the guide.
def localize(x):
    if isinstance(x, list): return [localize(v) for v in x]
    if not isinstance(x, dict): return x
    if x and all(k in ENGINE_LANGS for k in x) and all(isinstance(v, str) for v in x.values()):
        out = L(x.get(args.src) or x.get('en') or next(iter(x.values())))
        for l in LANGS:
            if (x.get(l) or '').strip(): out[l] = x[l]
        return out
    return {k: localize(v) for k, v in x.items()}
# A researched market without fixed weekly hours (monthly, seasonal, unconfirmed) keeps an empty schedule and says when it
# runs in words: occasional_when, or its hours text when that is all the research gave.
# The monthly check's note for the host on a place (worker/check-guides.mjs), in every list it looks at. Never shown to guests.
LOOK_DOC = " look: {at, why, ok?}, the monthly check's note for the host (worker/check-guides.mjs), never shown to guests: why is 'site' (its own website no longer answers) and/or 'directory' (our open directory marks it closed, or no longer lists it); at the day it was first seen; ok the day the host looked (the editor). It goes when the signal goes; the place itself is never changed."
with_look = lambda doc: (doc or '') + ('' if LOOK_DOC in (doc or '') else LOOK_DOC)
def fix_markets(d):
    d['_doc'] = with_look(d.get('_doc'))
    for m in d.get('markets') or []:
        if not m.get('schedule'): m['schedule'] = []
        if not m['schedule'] and not m.get('occasional_when') and m.get('hours'):
            h = m.pop('hours'); m['occasional_when'] = h if isinstance(h, dict) else {'en': str(h)}
    return d
if args.research:
    for f in sorted(Path(args.research).glob('*.json')):
        dst = SITE / 'content' / f.name
        prev = json.loads(dst.read_text()) if dst.exists() else None
        if prev is None or prev.get('_research'):   # never overwrite a file someone wrote by hand
            d = json.loads(f.read_text())
            if f.name == 'markets.json': d = fix_markets(d)
            dst.write_text(json.dumps({'_research': 'copied from research by generate-site.py', **localize(d)}, ensure_ascii=False, indent=1)); print('research copied:', f.name)

# ---------- modules ----------
M = A.get('modules') or {}
on = lambda k, default=True: M.get(k, default)
# Emergencies is never empty or "soon" (engine/src/modules/contacts/README.md, rule 10): with no researched contacts (the
# day's research spent, a search that failed, a file with no contact in it) the guide gets what needs no search, the
# module's own minimum (112), so the page is live and the host has the step Contacts for the hospital and the pharmacy.
# Marked _research, so that a later research replaces it; a file someone wrote, or one with contacts, is left alone.
EMERGENCY = SITE / 'content/emergency.json'
_em = json.loads(EMERGENCY.read_text()) if EMERGENCY.exists() else None
if on('emergency') and (_em is None or (_em.get('_research') and not any(g.get('items') for g in _em.get('groups') or []))):
    def _mine(x):   # the guide's languages only
        if isinstance(x, list): return [_mine(v) for v in x]
        if not isinstance(x, dict): return x
        if x and all(k in ENGINE_LANGS for k in x): return {l: x[l] for l in LANGS if l in x}
        return {k: _mine(v) for k, v in x.items()}
    _min = json.loads((ROOT / 'engine/src/modules/contacts/minimum.json').read_text())
    EMERGENCY.write_text(json.dumps({'_research': 'the minimum, written by generate-site.py: no researched contacts', **_mine({k: v for k, v in _min.items() if k != '_doc'})}, ensure_ascii=False, indent=1))   # nothing printed: what this script prints last is read as JSON by its callers
name = (A.get('guideName') or A.get('placeName') or args.slug).strip()
place = (A.get('placeName') or name).strip()
town = (A.get('town') or '').strip()

# Wi-Fi: the name and the password; the guide draws the QR code itself (engine/src/modules/house/wifi.js).
wifi = None
if A.get('wifiName') and on('wifi'):
    wifi = {'password': (A.get('wifiPassword') or '').strip(), 'networks': [{'ssid': A['wifiName'].strip()}]}   # no note: one network needs none, the host adds one in the editor

house = {'_doc': 'lat/lng: an approximate area point, never the address.', 'name': place, 'lat': args.lat, 'lng': args.lng,
         'photoPos': '50% 55%', 'checkout': (A.get('checkOut') or '')[:5]}   # no time given: none shown, never one we made up
if (A.get('checkIn') or '').strip(): house['checkin'] = A['checkIn'].strip()[:5]   # the times of the stay live here, once: Home's fact and the house guide's Check-out part both read them (engine/src/modules/info/README.md, rule 14)
HAS_PHOTO = (SITE / 'public/house.jpg').exists()
if HAS_PHOTO: house['photo'] = 'house.jpg'
elif first_room: house['photo'] = str(first_room.relative_to(SITE / 'public'))
# Cover: the host's own photo, else the listing's cover photo (the default, shown in the Look step), else drawn from the colours.
house['cover'] = 'photo' if own_cover or (HAS_PHOTO and A.get('coverChoice') != 'drawn') else 'themed'
if wifi:   # the Wi-Fi password never goes in tracked files: private/wifi.json is git-ignored (the engine merges it into house.wifi)
    (SITE / 'private').mkdir(exist_ok=True)
    (SITE / 'private/wifi.json').write_text(json.dumps(wifi, ensure_ascii=False, indent=2))
if A.get('listingUrl'): house['listing'] = A['listingUrl']
# The point is Google's town search (the listing gave none, and GeoNames has no town of that name near it: worker build):
# dated like a place's, so the weekly renewal (worker/renew-positions.mjs) keeps it within Google's 30 days.
_pos = A.get('pos') if isinstance(A.get('pos'), dict) else {}
if _pos.get('from') == 'google' and re.match(r'^\d{4}-\d{2}-\d{2}$', str(_pos.get('at') or '')): house['pos'] = {'from': 'google', 'at': _pos['at']}
# The house's country, for the launch desk's rule (engine/src/modules/available.js: what is on in which country): the
# builder's own answer when it was read from this same position, else read here from the position with our outlines file
# (engine/scripts/country-of.mjs; Python keeps no copy of the rule). Not known (a border, the open sea, node missing): no
# field, and nothing is cut for the house.
def country_of(lat, lng):
    import shutil, subprocess
    node, script = shutil.which('node'), ROOT / 'engine/scripts/country-of.mjs'
    if not node: return ''
    try: r = subprocess.run([node, str(script)], input=json.dumps({'lat': lat, 'lng': lng}), capture_output=True, text=True, timeout=60)
    except Exception as e: print('country: not read:', e, file=sys.stderr); return ''
    try: cc = str(json.loads(r.stdout or '{}').get('country') or '')
    except Exception: cc = ''
    return cc if re.match(r'^[A-Z]{2}\Z', cc) else ''
_cc = str(A.get('country') or '') if A.get('_countryAt') == '%.3f,%.3f' % (args.lat, args.lng) else ''
if not re.match(r'^[A-Z]{2}\Z', _cc): _cc = country_of(args.lat, args.lng)
# What is on for that country (the launch desk: engine/src/modules/available.js through engine/scripts/available-of.mjs).
# The worker hands the owner's word and the country it worked with in launch.json, beside host.json; with no such file
# the code's list alone decides. part_on() is True whenever anything is not known: nothing is cut unless we are sure,
# except a part the list puts in no country yet (available.js avNowhere: Eat and drink's food delivery apps).
_launch = None
if (S / 'launch.json').exists():
    try:
        _lj = json.loads((S / 'launch.json').read_text()); _launch = _lj.get('launch')
        if not _cc and re.match(r'^[A-Z]{2}\Z', str(_lj.get('country') or '')): _cc = _lj['country']
    except Exception as e: print('launch.json: not read:', e, file=sys.stderr)
def parts_of(cc, launch):
    import shutil, subprocess
    node, script = shutil.which('node'), ROOT / 'engine/scripts/available-of.mjs'
    if not node: return {}   # no country: asked all the same, so that a part on in no country (empty where) stays off
    try: r = subprocess.run([node, str(script)], input=json.dumps({'country': cc or '', 'launch': launch}), capture_output=True, text=True, timeout=60)
    except Exception as e: print('available-of: not run:', e, file=sys.stderr); return {}
    try: p = json.loads(r.stdout or '{}').get('parts')
    except Exception: p = None
    return p if isinstance(p, dict) else {}
PARTS = parts_of(_cc, _launch)
part_on = lambda k: PARTS.get(k, True) is not False
if _cc: house['country'] = _cc
# National contacts that need no research (engine/scripts/contacts-national.json, 3 Dec 2026: Spain's poison line), added to
# their group of the generator's own Emergencies file when the house is in that country and no contact has that number yet;
# a file without the _research mark (written by hand) is never touched. The group is made, in the engine's order
# (contacts/plan.js GROUPS), when the file has none.
def _digits(p):   # a number as digits, Spain's +34 or 0034 dropped: "+34 915 620 420" is "91 562 04 20"
    d = re.sub(r'\D', '', str(p or ''))
    for cc in ('0034', '34'):
        if d.startswith(cc) and len(d) == len(cc) + 9: return d[len(cc):]
    return d
if on('emergency') and _cc and EMERGENCY.exists():
    _em = json.loads(EMERGENCY.read_text())
    _nat = json.loads((Path(__file__).parent / 'contacts-national.json').read_text()).get(_cc) or {}
    if _em.get('_research') and _nat:
        _groups = _em.setdefault('groups', [])
        _have = {_digits(it.get('phone')) for g in _groups for it in (g.get('items') or []) if isinstance(it, dict) and it.get('phone')}
        _order = ['urgent', 'health', 'police', 'town']
        for gid, items in _nat.items():
            for it in items:
                if _digits(it.get('phone')) in _have: continue
                g = next((x for x in _groups if x.get('id') == gid), None)
                if g is None:
                    rank = lambda x: _order.index(x) if x in _order else len(_order)
                    at = next((i for i, x in enumerate(_groups) if rank(x.get('id')) > rank(gid)), len(_groups))
                    g = {'id': gid, 'items': []}; _groups.insert(at, g)
                mine = {k: ({l: v[l] for l in LANGS if l in v} if isinstance(v, dict) and v and all(k2 in ENGINE_LANGS for k2 in v) else v) for k, v in it.items()}
                g.setdefault('items', []).append(mine); _have.add(_digits(it.get('phone')))
        EMERGENCY.write_text(json.dumps(_em, ensure_ascii=False, indent=1))
(SITE / 'content/house.json').write_text(json.dumps(house, ensure_ascii=False, indent=1))

# The rooms as the host ordered them (answers.rooms: [{n: name, c: kind of room, t: what guests should know there}]), then
# any other room a photo names. This one order is the house page's and the house guide's.
rooms = [r for r in (A.get('rooms') or []) if isinstance(r, dict) and str(r.get('n') or '').strip()]
rooms += [{'n': d['n'], 'c': d['c']} for k, d in tour.items() if k not in {str(r['n']).strip().lower() for r in rooms}]
room_kind = lambda r: ROOM_KEY.get(r.get('c') or '', 'other')
HOUSE_PAGE = bool(on('house') and (HAS_PHOTO or room_photos))
LISTING_URL = (A.get('listingUrl') or '').strip()
LISTING_SRC = next((n for k, n in (('airbnb', 'Airbnb'), ('booking.com', 'Booking.com'), ('vrbo', 'Vrbo')) if k in LISTING_URL.lower()), '')

# House guide: rooms from the photos, each how-to line in the room it talks about.
KW = {'kitchen': r'coffee|oven|hob|stove|dishwasher|fridge|freezer|kettle|microwave|kitchen|cocina|cuina|nespresso|toaster',
      'living': r'\btv\b|television|sofa|living|netflix|speaker|fireplace|chimenea|heating|calefacci',
      'bedrooms': r'bed|sheet|linen|blanket|pillow|wardrobe|bedroom',
      'bathrooms': r'shower|bath|towel|hot water|boiler|toilet|hairdryer|water heater',
      'pool': r'pool|piscina|swim|sunbed|cover',
      'outside': r'bbq|barbecue|garden|terrace|patio|hammock|outdoor|plants|watering|grill|shutter|persiana|awning',
      'laundry': r'wash|dryer|iron|laundry|detergent|lavadora',
      'office': r'desk|office|printer|workspace|monitor'}
# The house guide's known parts, each its icon, tone and title (engine/scripts/house-guide-parts.json, also the maker's
# '+ Add a part'): ROOM, the rooms the lines are filed into, in that order; PART, every known part by its id.
_PARTS = json.loads((ROOT / 'engine/scripts/house-guide-parts.json').read_text())['parts']
PART = {x['id']: (x['icon'], x['tone'], x['title']) for x in _PARTS}
ROOM = {x['id']: PART[x['id']] for x in _PARTS if x.get('room')}
# A thing of the house (a listing's word for it and our own name) and the room it is in: what is outdoors goes outside,
# the pool stays the pool's, a safety item goes to "Good to know"; None when no room is known for it.
AM_KW = {'kitchen': KW['kitchen'] + r'|refrigerator|fridge|cooking basics|pots and pans|dishes|plates|cutlery|silverware|wine glass|baking|dining table|blender|rice cooker|spices|bread maker',
         'living': KW['living'] + r'|sound system|books|board games|game console|games console|piano|record player|ethernet',
         'bedrooms': KW['bedrooms'] + r'|hangers|clothing storage|room-darkening|blackout|crib|travel cot',
         'bathrooms': KW['bathrooms'] + r'|hair dryer|shampoo|conditioner|body soap|shower gel|bidet|bathtub',
         'pool': KW['pool'] + r'|hot tub',
         'outside': KW['outside'] + r'|balcony|backyard|outdoor furniture|outdoor dining|sun lounger|fire pit|beach essentials',
         'laundry': KW['laundry'] + r'|drying rack|clothes drying',
         'office': KW['office'] + r'|dedicated workspace'}
SAFE = r'first aid|fire extinguisher|smoke alarm|carbon monoxide'
def thing_room(words):
    if re.search(r'outdoor|outside', words, re.I) and not re.search(AM_KW['pool'], words, re.I): return 'outside'
    return next((r for r, rx in AM_KW.items() if re.search(rx, words, re.I)), 'other' if re.search(SAFE, words, re.I) else None)
items = {k: [] for k in ROOM}
# The words after a thing's colon, read by rules in the six languages (engine/src/modules/info/README.md, rule 25; Yohann,
# 8 Dec 2026: "I would have expected you to interpret it"). flat: a text as small words, no accents, no punctuation.
# ART: the small words before a room's name ("in the", "en el", "dans la") that say nothing about which room.
flat = lambda s: re.sub(r'[\W_]+', ' ', am_fold(s)).strip()
ART = {'the', 'a', 'an', 'our', 'my', 'in', 'at', 'on', 'el', 'la', 'los', 'las', 'l', 'els', 'les', 'le', 'un', 'una', 'une', 'en', 'dans', 'al', 'au', 'aux', 'del', 'du', 'des',
       'der', 'die', 'das', 'den', 'dem', 'im', 'ins', 'de', 'het', 'nuestro', 'nuestra', 'notre', 'nostra', 'nostre', 'unser', 'unserem', 'onze'}
def bare(s):   # a flat text without the small words in front
    ws = flat(s).split()
    while ws and ws[0] in ART: ws = ws[1:]
    return ' '.join(ws)
EVERYWHERE = {bare(x) for x in GW['everywhere']} - {''}
ROOM_WORDS = {bare(w): k for k, ws in GW['roomWords'].items() for w in ws if bare(w)}
QUAL = '|'.join(re.escape(flat(q)) for q in sorted(GW['roomQualifiers'], key=len, reverse=True) if flat(q))
HOUSE_ROOMS = {}   # the house's own rooms by their name ("main bedroom", "attic"): the card each is filed in
for r in rooms: HOUSE_ROOMS.setdefault(bare(r['n']), room_kind(r))
def room_of(part):   # one piece of the words: the card of the room it names, else None
    s = re.sub(r' \d+$', '', bare(part))   # "bedroom 2"
    if not s: return None
    if s in HOUSE_ROOMS: return HOUSE_ROOMS[s]
    # A kind of room, alone or with one word that only tells which ("main bedroom", "dormitorio principal"): never a room
    # inside a longer phrase ("kitchen drawer", "the remote is in the living room"), which is a tip.
    s = re.sub(rf'^({QUAL}) | ({QUAL})$', '', s) if QUAL else s
    return ROOM_WORDS.get(s)
AND = {'and', 'y', 'e', 'et', 'i', 'und', 'en'}
def parts_of_words(t):   # "Main bedroom, Living room and attic": ["main bedroom", "living room", "attic"]
    out = []
    for chunk in re.split(r'[,;/&+]', t):
        cur = []
        for w in flat(chunk).split():
            if w in AND:
                if cur: out.append(' '.join(cur))
                cur = []
            else: cur.append(w)
        if cur: out.append(' '.join(cur))
    return out
base_of = lambda it: it.get('of') or it['id']   # a gas hob is a hob: one thing
host_things = {k: [] for k in ROOM}   # things the host filed in rooms ("TV: Main bedroom, Living room and attic"): said as the room's things
host_said = {k: set() for k in ROOM}  # things the host wrote a tip about in a room: not listed again there from the listing
said_all = set()                      # things the host placed (rooms or the whole house): not listed anywhere from the listing
EVERY_ROOM = GW['templates']['{thing} in every room']
# How things work, one tip a line. A tip that starts with a thing of the house, as the builder offers them ("Heating: ...",
# "Chauffage : ...", in any of the six languages), is read by the words after its colon: only rooms of the house ("TV:
# Main bedroom, Living room and attic"): the thing is one of each room's things, no line; only the whole house ("Heating:
# all rooms", "partout"): one line in our words, in "Good to know"; anything else is a tip, in the room its words name
# ("TV: attic, remote in the drawer"), else in the thing's room. A tip with no such start is filed by its own words. A line
# start nobody finished ("Heating:") says nothing and is left out (engine/src/modules/info/README.md, rules 17 and 25).
for ln in lines('howTos'):
    if re.search(r':\s*$', ln): continue
    head, tail = (ln.split(':', 1) + [''])[:2] if ':' in ln else (ln, '')
    it = AM_BY.get(am_match(head)) if ':' in ln else None
    parts = parts_of_words(tail) if ':' in ln else []
    named = [room_of(p) for p in parts]
    if it and args.src in ENGINE_LANGS:
        if bare(tail) in EVERYWHERE:
            items['other'].append({l: (EVERY_ROOM.get(l) or EVERY_ROOM['en']).format(thing=it['t'].get(l) or it['t']['en']) for l in LANGS})
            said_all.add(base_of(it)); continue
        if named and all(named):
            for k in dict.fromkeys(named):
                if all(base_of(x) != base_of(it) for x in host_things[k]): host_things[k].append(it)
            said_all.add(base_of(it)); continue
    k = next((x for x in named if x), None) or (it and thing_room(it['t']['en'])) or next((r for r, rx in KW.items() if re.search(rx, ln, re.I)), 'other')
    items[k].append(ln)
    if it: host_said[k].add(base_of(it))
# What the host wrote in a room's own card goes with that room; a kitchen has one card, bedrooms may have several.
# Several rooms of a kind: the room's name before the line, the name said in our words when the builder gave it ("Bedroom 2",
# generator-words.json) and the line as the host wrote it, each translated on its own (rule 19). Never the card's own title
# in front of a line ("Living room: spacious" in the card Living room; rule 25).
def named_line(n, ln):
    if args.src not in ENGINE_LANGS: return f"{n}: {ln}"   # as before
    rn, tx = L(n), L(ln)
    return {l: f"{rn[l]}: {tx[l]}" for l in LANGS}
def is_title(r):   # the room's name is its card's title, in one of the six languages
    t = ROOM[room_kind(r)][2]
    return flat(r['n']) in {flat(x) for x in [t, *(GW['lines'].get(t) or {}).values()]}
for r in rooms:
    shared = sum(room_kind(x) == room_kind(r) for x in rooms) > 1
    for ln in text_lines(r.get('t')):
        items[room_kind(r)].append(named_line(r['n'].strip(), ln) if shared and not is_title(r) else ln)
if not HOUSE_PAGE: items['bedrooms'] = lines('sleeping') + items['bedrooms']   # sleeping arrangements as the listing states them; the house page has them otherwise
# The ready-made tips the host ticked in the builder (answers.howTips: ids of engine/src/modules/info/tips.json; rule 18):
# each into its room, after the host's own lines, in every language of the guide as the file holds it, so nothing waits
# for a translation. A tip whose thing the house does not have (the pool was unticked since) is left out.
_tips_on = set(str(x) for x in (A.get('howTips') or [])) if isinstance(A.get('howTips'), list) else set()
if _tips_on:
    _house_has = set(am_ids([str(x).strip() for x in (A.get('amenities') or []) if str(x).strip()]))
    for tp in json.loads((ROOT / 'engine/src/modules/info/tips.json').read_text())['tips']:
        if tp['id'] in _tips_on and (not tp['needs'] or _house_has & set(tp['needs'])) and tp['room'] in items:
            items[tp['room']].append({l: tp['t'].get(l) or tp['t']['en'] for l in LANGS})
# The listing's own equipment list (answers.listingAmenities, as the page states it), sorted into the rooms: each room
# gets a short line under its title and "Also in the kitchen: ...", like Ca La Kimberly's house guide. Said in our own
# names (engine/src/amenities.json, six languages), never in the listing's raw words ("Free washer – In unit"): a thing
# our list does not know is left out (engine/src/modules/info/README.md, rule 13). Safety items go to "Good to know";
# Wi-Fi, parking and generic lines are left out (they have their own places); what is outdoors goes outside.
JUST_ROOM = r'(kitchen|cocina|cuina|cuisine|pool|piscina|piscine)'   # the listing's "Kitchen" says nothing inside the Kitchen
am_room = {k: [] for k in ROOM}
for x in [str(v).strip() for v in (A.get('listingAmenities') or []) if str(v).strip()]:
    it = AM_BY.get(x) or AM_BY.get(am_match(x))
    if not it: continue
    ours = it['t']['en']
    if it.get('g') == 'views': continue   # a view is not a thing in a room
    if (re.search(r'^(wifi|wi-fi|essentials|tv)$', x, re.I) or re.search(r'parking|wifi', x + ' | ' + ours, re.I)) and not re.search(r'smart tv', x, re.I): continue
    if re.fullmatch(JUST_ROOM, x, re.I) or re.fullmatch(JUST_ROOM, ours, re.I): continue
    k = thing_room(x + ' | ' + ours)
    if k and it not in am_room[k]: am_room[k].append(it)
# What the host said about a thing wins over the listing (rule 25): a thing the host placed in rooms or in the whole house
# is not listed from the listing anywhere, a thing the host wrote a tip about is not listed again in that tip's room; the
# things the host placed in a room come first among its things (they named them on purpose), then the listing's.
for k in am_room:
    am_room[k] = [x for x in host_things[k]] + [x for x in am_room[k] if base_of(x) not in said_all and base_of(x) not in host_said[k] and all(base_of(y) != base_of(x) for y in host_things[k])]
low = lambda x: x[:1].lower() + x[1:] if x[1:2].islower() else x
# Several things said in one line, in each language of the guide: the first as it is named, the next ones in small
# letters, except in German, whose nouns keep their capital.
am_say = lambda its, l: ', '.join((n if i == 0 or l == 'de' else low(n)) for i, n in enumerate(x['t'].get(l) or x['t']['en'] for x in its))
ALSO = {'living': {'en': 'Also in the living room', 'es': 'En el salón también hay', 'fr': 'Dans le salon, il y a aussi', 'ca': 'A la sala també hi ha', 'de': 'Außerdem im Wohnzimmer', 'nl': 'Verder in de woonkamer'},
        'kitchen': {'en': 'Also in the kitchen', 'es': 'En la cocina también hay', 'fr': 'Dans la cuisine, il y a aussi', 'ca': 'A la cuina també hi ha', 'de': 'Außerdem in der Küche', 'nl': 'Verder in de keuken'},
        'bedrooms': {'en': 'Also in the bedrooms', 'es': 'En los dormitorios también hay', 'fr': 'Dans les chambres, il y a aussi', 'ca': 'A les habitacions també hi ha', 'de': 'Außerdem in den Schlafzimmern', 'nl': 'Verder in de slaapkamers'},
        'bathrooms': {'en': 'Also in the bathrooms', 'es': 'En los baños también hay', 'fr': 'Dans les salles de bain, il y a aussi', 'ca': 'Als banys també hi ha', 'de': 'Außerdem in den Bädern', 'nl': 'Verder in de badkamers'},
        'pool': {'en': 'Also by the pool', 'es': 'En la piscina también hay', 'fr': 'À la piscine, il y a aussi', 'ca': 'A la piscina també hi ha', 'de': 'Außerdem am Pool', 'nl': 'Verder bij het zwembad'},
        'outside': {'en': 'Also outside', 'es': 'Fuera también hay', 'fr': 'Dehors, il y a aussi', 'ca': 'A fora també hi ha', 'de': 'Außerdem draußen', 'nl': 'Verder buiten'},
        'laundry': {'en': 'Also in the laundry', 'es': 'En la lavandería también hay', 'fr': 'Dans la buanderie, il y a aussi', 'ca': 'A la bugaderia també hi ha', 'de': 'Außerdem in der Waschküche', 'nl': 'Verder in de wasruimte'},
        'office': {'en': 'Also in the office', 'es': 'En el despacho también hay', 'fr': 'Dans le bureau, il y a aussi', 'ca': 'Al despatx també hi ha', 'de': 'Außerdem im Büro', 'nl': 'Verder in het kantoor'},
        'other': {'en': 'Also in the house', 'es': 'En la casa también hay', 'fr': 'Dans la maison, il y a aussi', 'ca': 'A la casa també hi ha', 'de': 'Außerdem im Haus', 'nl': 'Verder in huis'}}
def am_also(k, l):   # "Also in the kitchen: kettle, toaster.": only what the line under the title does not say (rule 25)
    said = am_say(am_room[k][3:], l)
    return f"{ALSO[k].get(l) or ALSO[k]['en']}{chr(160) if l == 'fr' else ''}: {said if l == 'de' else low(said)}."
blocks = []
first = [k for k in dict.fromkeys(room_kind(r) for r in rooms) if k != 'other']   # "Good to know" stays last
for k in first + [k for k in ROOM if k not in first]:
    icon, tone, title = ROOM[k]
    if not items[k] and not room_photos.get(k) and not am_room[k]: continue
    b = {'id': k, 'icon': icon, 'tone': tone, 'title': L(title)}
    if am_room[k]:
        b['sub'] = {l: am_say(am_room[k][:3], l) for l in LANGS}
        if len(am_room[k]) > 3: b['body'] = {l: am_also(k, l) for l in LANGS}   # up to three are all in the line under the title, the rest in "Also in ..."
    if room_photos.get(k): b['photos'] = room_photos[k]
    if items[k]: b['items'] = [x if isinstance(x, dict) else L(x) for x in items[k]]   # a ready-made tip comes written in every language
    blocks.append(b)
# No Wi-Fi block here: Wi-Fi is the first thing on Home (its card opens the network, password and QR code), as in Ca La Kimberly.
# The host's photos that help find the place or the key (the builder's "Only you know"): shown in "Getting here" (rule 15).
arrival_photos = []
for u in by_kind.get('arrivalPhoto', []):
    im = load_upload(u)
    if not im: continue
    arrival_photos.append(f'guide/arrival-{len(arrival_photos) + 1}.jpg'); save_jpg(im, SITE / 'public' / arrival_photos[-1])
if lines('arrival') or arrival_photos:
    blocks.insert(0, {'id': 'arrival', 'icon': PART['arrival'][0], 'tone': PART['arrival'][1], 'title': L(PART['arrival'][2]), **({'photos': arrival_photos} if arrival_photos else {}),
                      **({'items': [L(x) for x in lines('arrival')]} if lines('arrival') else {})})
if lines('localTips'):
    blocks.append({'id': 'tips', 'icon': PART['tips'][0], 'tone': PART['tips'][1], 'title': L(PART['tips'][2]), 'items': [L(x) for x in lines('localTips')]})
if lines('houseRules'):
    blocks.append({'id': 'rules', 'icon': PART['rules'][0], 'tone': PART['rules'][1], 'title': L(PART['rules'][2]), 'items': [L(x) for x in lines('houseRules')]})
# Check-in and check-out: the part holds what to do before leaving. The times are not written here a second time: the
# guide draws them at the top of this part from house.json (checkin, checkout), the one place they live (rule 14).
co = lines('checkoutTasks')
if co or house['checkout'] or house.get('checkin'):
    blocks.append({'id': 'checkout', 'icon': PART['checkout'][0], 'tone': PART['checkout'][1], 'title': L(PART['checkout'][2]), **({'items': [L(x) for x in co]} if co else {})})
(SITE / 'content/message.json').write_text(json.dumps({'_doc': 'House guide by room, from the host’s onboarding answers.', 'blocks': blocks}, ensure_ascii=False, indent=1))

def _num(x):
    try: return float(str(x).replace(',', '.'))
    except Exception: return None
# The house page (#s/house), the same page as Ca La Kimberly's: photos, the key facts, the description, the rooms in the
# host's order, the beds, what the place offers, the reviews.
if HOUSE_PAGE:
    in_en = lambda x: TR.get(x, {}).get('en', x).lower()
    # The facts line, made from the numbers in every language of the guide with our own words (engine/src/modules/house/
    # facts.json), never by the translation: a first draft, in one language and with nothing translated yet, says it in the
    # host's language (2 Dec 2026: a Spanish first draft said "House · 8 guests"). A kind of place the list does not know
    # is the host's own word, translated as any text; "Other" says nothing. A host's language outside the six: as before.
    FW = json.loads((ROOT / 'engine/src/modules/house/facts.json').read_text())
    _ty = str(A.get('propertyType') or '').strip()
    _ty_own = L(_ty) if _ty and _ty != 'Other' and _ty not in FW['types'] else {}
    def facts_in(l):
        w = FW['counts'] if l in ENGINE_LANGS else None
        out = ['' if _ty == 'Other' else FW['types'][_ty].get(l, _ty) if _ty in FW['types'] else _ty_own.get(l, _ty)]
        for k in ('sleeps', 'bedrooms', 'beds', 'bathrooms'):
            n = str(A.get(k) or '').strip()
            if n and n != '0': out.append(f"{n if l == 'en' else n.replace('.', ',')} {w[k][l][0 if n == '1' else 1]}")
        return ' · '.join(x for x in out if x)
    if args.src in ENGINE_LANGS: summary = {l: facts_in(l) for l in LANGS}
    else:
        facts = [_ty if _ty != 'Other' else ''] + [f'{n} {one if n == "1" else many}' for k, one, many in (('sleeps', 'guest', 'guests'), ('bedrooms', 'bedroom', 'bedrooms'), ('beds', 'bed', 'beds'), ('bathrooms', 'bathroom', 'bathrooms')) if (n := str(A.get(k) or '').strip()) and n != '0']
        summary = L(' · '.join(x for x in facts if x))
    # In the host's order: each room with its photos; the gallery on top starts with the cover, then one photo of each room.
    by_name = [tour[str(r['n']).strip().lower()] for r in rooms if str(r['n']).strip().lower() in tour]
    leads, rest = [d['photos'][0] for d in by_name], [f for d in by_name for f in d['photos'][1:]]
    leads += [f for fs in room_photos.values() for f in fs if f not in leads and f not in rest]
    # A few big things on top, in the listing's own words when it says them ("Private pool: open all year"), else the host's tick.
    said = [str(x).strip() for x in (A.get('listingAmenities') or []) if str(x).strip()]
    # What the place offers: ids of engine/src/amenities.json (named in six languages), plus the host's own words. Older
    # answers held the builder's English chips and the listing's words apart: those are matched to the list too, and a
    # listing word the list does not know is left out (it would repeat a ticked one in other words).
    ticked = [str(x).strip() for x in (A.get('amenities') or []) if str(x).strip()]
    offers = am_ids(ticked if any(x in AM_BY for x in ticked) else ticked + [x for x in said if am_match(x)])
    highlights = []
    for icon, rx, ids in (('pool', r'pool|piscin', ['pool']), ('flame', r'bbq|barbecue|barbacoa|grill', am_kin('bbq')), ('view', r'\bviews?\b|vistas?\b|\bvues?\b', [i for i in offers if AM_BY.get(i, {}).get('g') == 'views']), ('desk', r'workspace|work area|zona para trabajar', ['workspace'])):
        x, own = next((v for v in said if re.search(rx, v, re.I)), None), next((i for i in ids if i in offers), None)
        parts = re.split(r':|\s[–-]\s', x or '', maxsplit=1); t, more = parts[0].strip(), (parts[1:] or [''])[0]
        if x and ((own and more.strip()) or not any(i in AM_BY for i in offers)):   # the listing's words say more ("Private pool: open all year"), if the host kept it
            highlights.append({'icon': icon, 't': L(t), **({'s': L(more.strip())} if more.strip() else {})})
        elif own: highlights.append({'icon': icon, 't': am_t(AM_BY[own])})
    page = {'_doc': 'The house page (#s/house), from the listing and the host\'s rooms. photos: the gallery on top, every photo, the first of each room first. tour: the rooms in the host\'s order, each with all its photos. small: the folder of the small copies (guide/s/<name> for guide/<name>), shown in the photo tour; the large one opens. amenities: by group of engine/src/amenities.json. amenFirst: how many show before "Show all"; amenTop: the most asked for, shown first while still in the list.',
            'summary': summary, 'photos': (['house.jpg'] if HAS_PHOTO else []) + leads + rest, 'highlights': highlights, 'beds': [L(x) for x in lines('sleeping')]}
    if A.get('welcome'): page['description'] = L(A['welcome'])
    if _num(A.get('ratingAvg')): page['rating'] = {'stars': _num(A.get('ratingAvg')), 'count': int(_num(A.get('ratingCount')) or 0) or None}
    if by_name: page['tour'] = [{'room': L(d['n']), 'photos': d['photos']} for d in by_name]
    if by_name: page['small'] = 'guide/s/'
    if offers:   # by group, in the list's order; the host's own at the end of their group; the most asked for shown first (amenTop)
        # The host's own words go into the group they were added in (answers.amenIn, { words: group id }), else into "Also".
        own_in = A.get('amenIn') if isinstance(A.get('amenIn'), dict) else {}
        own_g = lambda x: own_in.get(x) if any(g['id'] == own_in.get(x) for g in AM['groups']) else 'other'
        groups = [{'t': am_t(g), 'items': [am_t(x) for x in AM['items'] if x['g'] == g['id'] and x['id'] in offers] + [L(x) for x in offers if x not in AM_BY and own_g(x) == g['id']]} for g in AM['groups']]
        top = sorted((AM_BY[x] for x in offers if AM_BY.get(x, {}).get('top')), key=lambda x: x['top'])
        page.update({'amenities': [g for g in groups if g['items']], 'amenFirst': 8, 'amenTop': [am_t(x) for x in top[:8]]})
    if LISTING_URL: page['url'] = LISTING_URL
    m = re.match(r'(https?://[^/]*airbnb\.[^/]+/rooms/\d+)', LISTING_URL)
    if m: page['photosUrl'] = m.group(1) + '/photos'
    (SITE / 'content/house-page.json').write_text(json.dumps(page, ensure_ascii=False, indent=1))

# Ratings and reviews (optional section the host switched on). Data contract for the guide: content/reviews.json.
# Live, not curated: the guide shows the listing's own rating and latest reviews as they are, with a link. The values here are a
# snapshot taken at onboarding (the fallback). The engine shows it on the house page, or at the end of the house guide when there is no house page.
if M.get('reviews') and (A.get('listingUrl') or A.get('ratingAvg')):
    (SITE / 'content/reviews.json').write_text(json.dumps({
        '_doc': 'Ratings and reviews. Live from the listing, never curated by hand. rating and count: a snapshot from onboarding. quotes: the listing latest reviews as they are, [{name, date: YYYY-MM, text, lang}]. updated: YYYY-MM-DD last read, or null.',
        'mode': 'live', 'rating': _num(A.get('ratingAvg')), 'count': int(_num(A.get('ratingCount')) or 0) or None,
        'source': LISTING_SRC or 'the listing', 'url': LISTING_URL, 'quotes': [], 'updated': None}, ensure_ascii=False, indent=1))

def info(fid, title_key_text, paras, icon='car', tone='blue'):
    (SITE / f'content/{fid}.json').write_text(json.dumps({'blocks': [
        {'id': fid, 'icon': icon, 'tone': tone, 'title': L(title_key_text), 'items': [L(p) for p in paras]}]}, ensure_ascii=False, indent=1))

# Home tiles start empty (the host pins places in the editor). The taxi they trust goes to Getting around (section
# "transport", content/transport.json) with a one-tap tile on Home. The train stations near the house come from our file of
# Spain's stations (onboarding-site/stations-es.json, Renfe's open timetables), picked by the module's one rule
# (engine/src/modules/transport/pick.js) through engine/scripts/stations-of.mjs: Python keeps no copy of it. With
# stations and no taxi, the section has no card (tile null): Home shows its entry tile, which the frame places like any
# other (engine/src/modules/README.md). Bus stops and other stations are added in the editor.
quick = []
# The taxis, asked once of the module's own rule (engine/src/modules/transport/taxis.js, through
# engine/scripts/taxis-of.mjs; Python keeps no copy of it):
# - the taxi the host typed as "name and number" (answers.taxi), read by the rule the builder uses as the host types
#   (txTyped, 22 Nov 2026: a number written with dots, dashes, brackets or a country code gave no taxi at all, or a wrong
#   number); no number that can be read: no taxi, which the builder has told the host;
# - then the taxis of our open directory: answers.taxis is what the host approved in the builder (a list, even empty, is
#   their choice); absent (the host never saw it), the nearest of answers._taxisFound (what the worker found), alone.
#   Never the typed one's number twice; no words of the host's (what empty), credited to the directory (src).
def taxis_of():
    import shutil, subprocess, datetime
    node, script = shutil.which('node'), ROOT / 'engine/scripts/taxis-of.mjs'
    typed = A.get('taxi') if isinstance(A.get('taxi'), str) and A.get('taxi').strip() else None
    approved = A.get('taxis') if isinstance(A.get('taxis'), list) else None
    found = A.get('_taxisFound') if isinstance(A.get('_taxisFound'), list) else []
    if not typed and approved is None and not found: return None, []
    if not node: print(f'generate-site: node is not on the PATH: no taxis ({script.relative_to(ROOT)})', file=sys.stderr); return None, []
    ask = {'typed': typed, 'approved': approved, 'found': found, 'house': {'lat': args.lat, 'lng': args.lng}, 'langs': LANGS, 'have': [], 'at': datetime.date.today().isoformat()}
    try: r = subprocess.run([node, str(script)], input=json.dumps(ask), capture_output=True, text=True, timeout=60)
    except Exception as e: print(f'generate-site: {script.relative_to(ROOT)} could not be run: {e}: no taxis', file=sys.stderr); return None, []
    if r.returncode != 0: print(f'generate-site: {script.relative_to(ROOT)} failed: {(r.stderr or r.stdout).strip()}: no taxis', file=sys.stderr); return None, []
    out = json.loads(r.stdout)
    if typed and not out.get('typed'): print('generate-site: no phone number could be read in the taxi the host typed: not written', file=sys.stderr)
    return out.get('typed'), out.get('taxis') or []
typed_taxi, found_taxis = taxis_of()
taxis = []
if typed_taxi:
    taxis.append({'id': 'taxi', 'name': L(typed_taxi.get('name') or 'Taxi'), 'phone': typed_taxi['phone'], 'what': L('The taxi we use and trust.')})
def stations_of(lat, lng):   # the house's stations as transport.json holds them; none when the script fails (said on stderr)
    import shutil, subprocess
    node, script = shutil.which('node'), ROOT / 'engine/scripts/stations-of.mjs'
    if not node: print(f'generate-site: node is not on the PATH: no train stations ({script.relative_to(ROOT)})', file=sys.stderr); return []
    try: r = subprocess.run([node, str(script)], input=json.dumps({'lat': lat, 'lng': lng, 'langs': LANGS}), capture_output=True, text=True, timeout=60)
    except Exception as e: print(f'generate-site: {script.relative_to(ROOT)} could not be run: {e}: no train stations', file=sys.stderr); return []
    if r.returncode != 0: print(f'generate-site: {script.relative_to(ROOT)} failed: {(r.stderr or r.stdout).strip()}: no train stations', file=sys.stderr); return []
    return json.loads(r.stdout).get('stations') or []
stations = stations_of(args.lat, args.lng) if part_on('transport/trains') else []
# The public transport stops near the house (metro, tram, bus: engine/src/modules/transport/stops.js through
# engine/scripts/stops-of.mjs, from STOPS_DIR or STOPS_BASE), after the train stations; none where no feed of ours reaches.
def stops_of(lat, lng):
    import shutil, subprocess
    node, script = shutil.which('node'), ROOT / 'engine/scripts/stops-of.mjs'
    if not node: return []
    try: r = subprocess.run([node, str(script)], input=json.dumps({'lat': lat, 'lng': lng, 'langs': LANGS}), capture_output=True, text=True, timeout=60)
    except Exception as e: print(f'generate-site: {script.relative_to(ROOT)} could not be run: {e}: no stops', file=sys.stderr); return []
    if r.returncode != 0: print(f'generate-site: {script.relative_to(ROOT)} failed: {(r.stderr or r.stdout).strip()}: no stops', file=sys.stderr); return []
    return json.loads(r.stdout).get('stops') or []
if part_on('transport/stops'): stations += stops_of(args.lat, args.lng)
# The host's own choices among those, made in the builder's step Getting around, which shows the same stations and stops
# by the same rules before the build (onboarding-site/src/start.js tfBoxHTML; 1 Dec 2026): answers.transit =
# { off: [ids left out], tips: { id: the host's words on when to use it } }. A station or stop the host unticked is not
# written; a tip is its line ("tag") in place of the automatic "Closest", "Faster", "High speed", in the host's words and
# translated as any host text. No answers.transit, or an id the build does not have: nothing changes.
TRANSIT = A.get('transit') if isinstance(A.get('transit'), dict) else {}
_off = {str(x) for x in (TRANSIT.get('off') if isinstance(TRANSIT.get('off'), list) else [])}
_tips = TRANSIT.get('tips') if isinstance(TRANSIT.get('tips'), dict) else {}
stations = [s for s in stations if str(s.get('id')) not in _off]
for s in stations:
    tip = _tips.get(str(s.get('id')))
    if isinstance(tip, str) and tip.strip(): s['tag'] = L(tip.strip()[:80])
taxis += found_taxis   # the directory's, after the typed one (taxis_of, above)
# The ride apps (engine/src/modules/transport/apps.js through engine/scripts/apps-of.mjs): answers.apps (the ids the host
# approved) when present, even empty, else the ones found near the house (answers._appsFound), by themselves.
# The food delivery apps of Eat and drink (engine/src/modules/places/delivery.js, the same script with kind "delivery"):
# answers.delivery (the ids the host approved) when present, even empty, else answers._deliveryFound, by themselves.
def found_apps(kind='rides'):
    import shutil, subprocess, datetime
    node, script = shutil.which('node'), ROOT / 'engine/scripts/apps-of.mjs'
    own, fk, what = ('delivery', '_deliveryFound', 'delivery apps') if kind == 'delivery' else ('apps', '_appsFound', 'ride apps')
    approved = A.get(own) if isinstance(A.get(own), list) else None
    found = A.get(fk) if isinstance(A.get(fk), list) else []
    if not node or (approved is None and not found): return []
    try: r = subprocess.run([node, str(script)], input=json.dumps({**({'kind': kind} if kind != 'rides' else {}), 'approved': approved, 'found': found, 'at': datetime.date.today().isoformat()}), capture_output=True, text=True, timeout=60)
    except Exception as e: print(f'generate-site: {script.relative_to(ROOT)} could not be run: {e}: no {what}', file=sys.stderr); return []
    if r.returncode != 0: print(f'generate-site: {script.relative_to(ROOT)} failed: {(r.stderr or r.stdout).strip()}: no {what}', file=sys.stderr); return []
    return json.loads(r.stdout).get('apps') or []
apps = found_apps() if part_on('transport/apps') else []
(SITE / 'content/quick.json').write_text(json.dumps({'items': quick}, ensure_ascii=False, indent=1))
# The card on Home ("tile"): only with a taxi, and only while the builder's tick "Quick calls" is on. Its words say what the
# page has for this house (the nearest station or stop and its minutes, the other kinds, "Taxi"), by the module's rule
# (engine/src/modules/transport/plan.js cardWords through engine/scripts/card-of.mjs; 24 Nov 2026: it said "Taxi" and the
# taxi's name, nothing of the trains and stops). The script failing: the section's own tile, no card.
def card_of():
    import shutil, subprocess
    node, script = shutil.which('node'), ROOT / 'engine/scripts/card-of.mjs'
    if not node: print(f'generate-site: node is not on the PATH: no card on Home for Getting around ({script.relative_to(ROOT)})', file=sys.stderr); return None
    try: r = subprocess.run([node, str(script)], input=json.dumps({'transport': {'taxis': taxis, 'apps': apps, 'stations': stations}, 'langs': LANGS}), capture_output=True, text=True, timeout=60)
    except Exception as e: print(f'generate-site: {script.relative_to(ROOT)} could not be run: {e}: no card on Home for Getting around', file=sys.stderr); return None
    if r.returncode != 0: print(f'generate-site: {script.relative_to(ROOT)} failed: {(r.stderr or r.stdout).strip()}: no card on Home for Getting around', file=sys.stderr); return None
    return json.loads(r.stdout).get('tile') or None
if taxis or stations or apps:
    (SITE / 'content/transport.json').write_text(json.dumps({'_doc': 'Getting around: taxis and stations or stops, on their own page; tile = a one-tap tile on Home (null: the section\'s own tile). Written by generate-site.py: the taxi the host typed, the taxis of our open directory they approved or the nearest (src: {from: overture, id, at}), apps: [{id, name, link, src}] the ride apps approved or found near the house, the train stations from onboarding-site/stations-es.json (Renfe, src: {from, at}) by engine/src/modules/transport/pick.js.',
        'taxis': taxis, **({'apps': apps} if apps else {}), 'stations': stations, 'tile': card_of() if taxis and on('quick', True) else None}, ensure_ascii=False, indent=1))


# ---------- host-supplied content: how rubbish works, and the places the host recommends ----------
# Neither is researched: only the host knows them. Rubbish comes from the plan they ticked; places from their own list.
GD = json.loads((Path(__file__).parent / 'garbage-defaults.json').read_text())
# Every default text is in the six languages (worker/test/generate-filled.test.mjs holds it to that), so no guest reads English for another language.
def gl(obj): return {l: (obj.get(l) or obj.get('en')) for l in LANGS}
rmode = A.get('rubbishMode') or ''
rplan = A.get('rubbishPlan') or {}
# Containers the host listed: where (their words), what each takes (fraction ids), an optional Google Maps link (a point on the map when it has coordinates).
def coords_of(url):
    m = re.search(r'!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)', url or '') or re.search(r'@(-?\d+\.\d+),(-?\d+\.\d+)', url or '') or re.search(r'[?&](?:q|query|ll)=(-?\d+\.\d+),(-?\d+\.\d+)', url or '')
    return (float(m.group(1)), float(m.group(2))) if m else None
# The host's own pin for a place with containers (the maker's map, since 1 Dec 2026: "lat" and "lng" on the row), else None.
def spot_pin(r):
    try: la, ln = float(r.get('lat')), float(r.get('lng'))
    except (TypeError, ValueError): return None
    return (round(la, 6), round(ln, 6)) if (la or ln) and abs(la) <= 90 and abs(ln) <= 180 else None
spots = [r for r in (A.get('rubbishSpots') or []) if isinstance(r, dict) and ((r.get('w') or '').strip() or r.get('t') or (r.get('m') or '').strip() or spot_pin(r))]
if not spots and (A.get('rubbishWhere') or '').strip(): spots = [{'w': A['rubbishWhere'].strip(), 't': [], 'm': ''}]
if spots and not rmode: rmode = 'Shared containers in the street'
r_home = bool(re.search('house|mix', rmode, re.I)); r_cont = bool(re.search('container|mix', rmode, re.I))
if rmode:
    fr = []
    for fid in ['organic', 'packaging', 'paper', 'glass', 'rest']:
        days = [d for d in (rplan.get(fid) or [])] if r_home else []
        binn = 'street' if not days else ('brown' if fid == 'organic' else 'grey')
        # A kind with no collection day goes to a container in the street: it may have words of its own for that.
        ex = (GD['examples_street'].get(fid) if not days else None) or GD['examples'][fid]
        fr.append({'id': fid, 'bin': binn, 'days': days, 'name': gl(GD['names'][fid]), 'examples': gl(ex)})
    t = (A.get('rubbishTime') or '')[:5]
    steps = []
    steps += [gl(x) for x in (GD['steps_containers'] if (r_cont and not r_home) else GD['steps_home'])]
    if (A.get('rubbishNotes') or '').strip(): steps += [L(x) for x in lines('rubbishNotes')]
    containers, g_items = [], []
    for n, r in enumerate(spots, 1):
        takes = [x for x in (r.get('t') or []) if x in ('organic', 'packaging', 'paper', 'glass', 'rest')]
        c = {'where': L((r.get('w') or '').strip()) if (r.get('w') or '').strip() else {}, 'takes': takes}
        link = (r.get('m') or '').strip()
        pin = spot_pin(r)   # the pin wins over a link pasted before there was a map: the link is then left out
        if link.startswith('http') and not pin: c['map'] = link
        pt = pin or coords_of(link)
        if pt: c['lat'], c['lng'] = pt
        containers.append(c)
        if pt:   # on the guide map too; a glass-only point is the "glass" spot the rubbish page links to
            g_items.append({'id': 'glass' if takes == ['glass'] else f'containers-{n}', 'name': L('Containers'), 'town': town, 'lat': pt[0], 'lng': pt[1],
                            'km_from_house': None, 'description': c['where'], 'gmaps': link, 'icon': 'bin'})
    (SITE / 'content/garbage.json').write_text(json.dumps({
        '_doc': 'Generated from what the host said about rubbish. Not researched. Bins have no names (a colour is not known), so the guide names only what goes in each. In the editor the host may add: kinds (fractions; days: all seven = goes out every evening; inside: true = kept in the house, its bin naming where; bin: a key of bins; binsIn and binsThe, by the same keys: a bin typed with its article, said in a sentence; color: one of engine/src/modules/garbage/colors.js), places on the map (items: an id that is a kind\'s is that kind\'s spot, any other a row with its hours), centre (a paragraph on the recycling centre). Rules: engine/src/modules/garbage/README.md.',
        'collectionTime': t, 'bins': {}, 'fractions': fr, 'steps': steps,
        'missed': gl(GD['missed_containers'] if (r_cont and not r_home) else GD['missed_home']), 'containers': containers, 'items': g_items}, ensure_ascii=False, indent=1))

def place_name_from(p):
    p = p.strip(); m = re.search(r'google\.[a-z.]+/maps/place/([^/@?]+)', p)
    if m: return re.sub(r'\s+', ' ', re.sub(r'[+_]', ' ', __import__('urllib.parse').parse.unquote(m.group(1)))).strip()
    return p
GEO = json.loads((S / 'geocode.json').read_text()) if (S / 'geocode.json').exists() else {}
# A short Google Maps link (maps.app.goo.gl/...) says nothing by itself: one request reads where it redirects
# (the redirect is not followed), which gives the place's name and exact position.
import urllib.request, urllib.error
def resolve_short(url):
    if not re.search(r'maps\.app\.goo\.gl|goo\.gl/maps', url): return {}
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k): return None
    try:
        urllib.request.build_opener(NoRedirect).open(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=10)
        return {}
    except urllib.error.HTTPError as e:
        loc = e.headers.get('Location') or ''
    except Exception:
        return {}
    out = {}
    if re.search(r'google\.[a-z.]+/maps/place/', loc): out['name'] = place_name_from(loc)
    m = re.search(r'!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)', loc) or re.search(r'@(-?\d+\.\d+),(-?\d+\.\d+)', loc)
    if m:
        out['lat'], out['lng'] = float(m.group(1)), float(m.group(2))
        out['km'] = max(1, round(math.hypot((out['lat'] - args.lat) * 111, (out['lng'] - args.lng) * 111 * math.cos(math.radians(args.lat))) * 1.3))
    return out
# The host's own places (bars and restaurants, and Nightlife when they switched it on), each list into its own file.
# A row picked on Google with no name (the words typed to find it did not name it, and the host left it empty: psPick in
# the maker) is read like a kept card, gid:<id>, as worker/host-places.mjs placesOf keys it: named from our directory or waiting.
def host_list(key):
    return [r if (r.get('p') or '').strip() else {**r, 'p': 'gid:' + str(r['gid'])} for r in (A.get(key) or [])
            if isinstance(r, dict) and ((r.get('p') or '').strip() or (r.get('gid') and not str(r['gid']).startswith('r:')))]
# The one list of kinds (engine/src/kinds.json): a place's kind gives its icon, its type in six languages (no translation),
# and for Things to do its quick filter and "Great for kids".
KINDS = json.loads((ROOT / 'engine/src/kinds.json').read_text())
# A card or a picked row whose place has no name of ours yet is not published nameless and does not vanish either: it waits
# in its file's "unnamed" list (never read by the guide), which the editor shows under "Needs you" for the host to name it.
no_name = []
def host_items(rows, filters=False, unnamed=None):   # filters: Things to do (kinds of todo, with their filters); else the kinds of eat
    kinds, items = KINDS['todo' if filters else 'eat'], []
    for r in rows:
        key = r['p'].strip(); card = key.startswith('gid:')   # gid:<id>: a card kept in the swipe deck, or a row picked with no name: only its Google id is known
        g = GEO.get(key) or ({} if card else resolve_short(key))
        waits = card and not (g.get('name') or '').strip()
        # Our name for the place (geocode.json: the host's words tidied, or our record's for a card), else the typed words.
        nm = '' if waits else (g.get('name') or '').strip() or ((place_name_from(key) if key.startswith('http') else key))
        isurl = key.startswith('http'); ismaps = bool(re.search(r'google\.[a-z.]+/maps|maps\.app\.goo\.gl|goo\.gl/maps', key))
        kind = g.get('kind') if g.get('kind') in kinds else None; K = kinds.get(kind) or {}
        # Located by the worker (geocode.json): position, distance, town, kind and the facts we keep. Not found: no position
        # (nomap: no pin, no distance, directions by name; the house's point only satisfies the content check), no kind, no
        # warning (the host vouches for their own places), and no town: the house's would be said as the place's (Barcelona
        # in the house's village), so it is empty, and Google Maps searches for the host's words alone.
        found = bool(g.get('lat') is not None or g.get('gid'))
        gid = g.get('gid') or (key[4:] if card else None)
        it = {'id': (re.sub(r'[^a-z0-9]+', '-', nm.lower()).strip('-')[:40] if nm else 'place-' + re.sub(r'[^a-z0-9]+', '-', str(gid).lower()).strip('-')[:30]) or 'place',
              **({'name': {l: nm for l in LANGS}} if nm else {}),
              **({'type': {l: K['name'].get(l) or K['name']['en'] for l in LANGS}, 'icon': kind} if kind else {}), 'town': g.get('town') or (town if found else ''), 'place': g.get('place', ''),
              'lat': g.get('lat', args.lat), 'lng': g.get('lng', args.lng), 'km_from_house': g.get('km'),
              'tags': ['kidsfun'] if filters and K.get('kids') else [], **({'group': K['group']} if filters and K.get('group') else {}),
              'flags': [], 'hostPick': True,
              **({'gid': gid} if gid else {}), **({'pos': g['pos']} if g.get('pos') else {}), **({'always': True} if g.get('always') else {}), **({} if g.get('lat') else {'nomap': True}),
              'gmaps': g.get('gmaps') or (key if ismaps else 'https://www.google.com/maps/search/?api=1&query=' + __import__('urllib.parse').parse.quote_plus(nm or f"{args.lat},{args.lng}")
                                          + ('&query_place_id=' + __import__('urllib.parse').parse.quote_plus(gid) if gid else ''))}
        if (r.get('c') or '').strip(): it['description'] = L(r['c'].strip())   # the host's own words, always first and never marked
        # No comment: the place's one line from its own site (the worker's why, 8 Dec 2026: in the six languages already,
        # never sent to translation), marked in filled below so the editor says "Suggested for you: please check". Only when
        # it has every language of the guide; no line, no description.
        why = g.get('why')
        ours = not it.get('description') and isinstance(why, dict) and all(isinstance(why.get(l), str) and why[l].strip() for l in LANGS)
        if ours: it['description'] = {l: why[l].strip() for l in LANGS}
        if isurl and not ismaps: it['url'] = key
        elif g.get('url'): it['url'] = g['url']   # its own website, from our sources
        for k2 in ('phone', 'hours', 'schedule', 'price', 'priceNote', 'wiki'):
            if g.get(k2): it[k2] = L(g[k2]) if k2 in ('hours', 'priceNote') else g[k2]
        if g.get('book') is True: it['flags'] = ['book']   # its own site asks to book: the engine's "Book ahead"
        # Open only part of the year and no hours of ours (its own site, or the host's entry): the season, MM-DD at both ends.
        # Hours with their own season stay rows (from/to on each), so a place with hours never gets it.
        ss = next((x for x in (g.get('season'), r.get('season')) if isinstance(x, dict) and all(re.fullmatch(r'(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])', str(x.get(k) or '')) for k in ('from', 'to')) and x['from'] != x['to']), None)
        if ss and not it.get('schedule') and not it.get('always'): it['season'] = {'from': ss['from'], 'to': ss['to']}
        # Where those facts came from (the worker's filled: {at, from: {field: source}, page?}), for the editor's line under
        # "Filled in for you"; guests never see it. A website the host typed as the place is theirs, not a source's.
        if isinstance(g.get('filled'), dict):
            fl = json.loads(json.dumps(g['filled']))
            if isurl and not ismaps: (fl.get('from') or {}).pop('url', None)
            if 'season' not in it: (fl.get('from') or {}).pop('season', None)
            if not ours: (fl.get('from') or {}).pop('description', None)
            if fl.get('from'): it['filled'] = fl
        if ours:   # the line is from the place's own site, as the worker read it
            fl = it.setdefault('filled', {'at': (g.get('filled') or {}).get('at') or __import__('datetime').date.today().isoformat(), 'from': {}})
            fl.setdefault('from', {})['description'] = 'site'
        if waits:
            no_name.append(key)
            if unnamed is not None: unnamed.append(it)
            continue
        items.append(it)
    return items
# A description the generator suggested (the place's own line, filled.from.description), not the host's own words.
suggested = lambda it: bool(((it.get('filled') or {}).get('from') or {}).get('description'))
# A host's pick that the research found too: the research's item, with the host's comment when they wrote one; else the
# research's own description; else the place's line from its own site, marked as suggested.
def with_pick(twin, it):
    out = {**twin, 'hostPick': True}
    if it.get('description') and not suggested(it): out['description'] = it['description']
    elif it.get('description') and not twin.get('description'):
        out['description'] = it['description']
        fl = json.loads(json.dumps(twin.get('filled') or {'at': it['filled'].get('at')}))
        fl.setdefault('from', {})['description'] = 'site'
        if not fl.get('page') and it['filled'].get('page'): fl['page'] = it['filled']['page']
        out['filled'] = fl
    return out
DESC_DOC = ' description: the host\'s comment, else (no comment, and for Things to do no description of the research) the place\'s one line from its own site, in the guide\'s languages, with filled.from.description = "site" (the editor shows it as a suggestion to check).'
UNNAMED_DOC = ' unnamed: places the host picked or kept whose name nobody has given yet (no words of theirs, none in our directory): never shown to guests; the editor asks the host to name each one, which moves it into items.'
DELIVERY_DOC = ' delivery (Eat and drink only, optional): [{id, name, link, src: {from: search, at}}] the food delivery apps the host approved (answers.delivery) or, when the host never chose, those found delivering near the house (answers._deliveryFound), only where the launch desk\'s part restaurants/delivery is on; the guide shows them at the head of the page (engine/src/modules/places/delivery.js).'
# One place once per list (Yohann, 8 Dec 2026, after adding L'Obrador twice: "If it's the same place, it should not be
# allowed"; engine/src/modules/places/README.md, rule 38): two items are the same place when they have the same Google id,
# or, when one of them has none, the same name in plain letters. The first stays where it is, with the first comment of
# the host's that is not empty (a comment of the host's wins over a line from the place's own site). before: items of an
# earlier list (Eat and drink before Nightlife): a place already there is left out of this one.
_plain_name = lambda it: (lambda n: re.sub(r'[^a-z0-9]+', '', unicodedata.normalize('NFD', str(n.get('en') or next(iter(n.values()), '') if isinstance(n, dict) else n or '').lower()).encode('ascii', 'ignore').decode()))(it.get('name') or '')
def same_place(a, b):
    ga, gb = str(a.get('gid') or ''), str(b.get('gid') or '')
    if ga and gb: return ga == gb
    na = _plain_name(a); return bool(na) and na == _plain_name(b)
def take_comment(keep, other):   # the first comment of the host's that is not empty
    if other.get('description') and not suggested(other) and (not keep.get('description') or suggested(keep)):
        keep['description'] = other['description']
        fl = keep.get('filled')
        if isinstance(fl, dict) and isinstance(fl.get('from'), dict):
            fl['from'].pop('description', None)
            if not fl['from']: keep.pop('filled', None)
def once(items, before=()):
    out = []
    for it in items:
        m = next((x for x in out if same_place(x, it)), None)
        if m is not None: take_comment(m, it)
        elif not any(same_place(x, it) for x in before): out.append(it)
    return out
def write_host_places(rows, file, delivery=None, before=()):
    waiting = []
    items = once(host_items(rows, unnamed=waiting), before)
    waiting = [x for x in once(waiting, before) if not any(same_place(y, x) for y in items)]
    doc = {'_doc': "The host's own list, written by generate-site.py. No researched places are added here. One place is listed once (rule 38 of engine/src/modules/places/README.md). season: {from, to} as MM-DD, a place open only part of the year with no hours of ours (no schedule)." + DESC_DOC + UNNAMED_DOC + LOOK_DOC + (DELIVERY_DOC if delivery else ''), 'items': items}
    if waiting: doc['unnamed'] = waiting
    if delivery: doc['delivery'] = delivery
    (SITE / f'content/{file}.json').write_text(json.dumps(doc, ensure_ascii=False, indent=1))
    return items + waiting
fav, night = host_list('favEat'), host_list('favNight')
# The food delivery apps go with the host's list into its file (a guide with no place of the host's has no Eat and drink:
# none written, the editor's switches add them). On in no country today (available.json): nothing written.
eat_items = write_host_places(fav, 'restaurants', found_apps('delivery') if part_on('restaurants/delivery') else None) if fav else []
if night: write_host_places(night, 'nightlife', before=eat_items)   # a place already in Eat and drink is not listed again in Nightlife (the maker refuses it as it is added; one pin on the map)
# Things to do: only what the host chose, the cards they kept in the swipe game and the places they added (Yohann, 30 Oct
# 2026: nothing goes in that the host has not seen). A place the research found too keeps its description, with the host's
# comment if any. The rest of the research goes to docs/more-places.json, without the cards they turned down: the worker
# makes it cards in the editor, for them to keep or skip.
plain = lambda x: re.sub(r'[^a-z0-9]+', '', unicodedata.normalize('NFD', str(x).lower()).encode('ascii', 'ignore').decode())
en_name = lambda it: (lambda n: n.get('en') or next(iter(n.values()), '') if isinstance(n, dict) else n or '')(it.get('name'))
swipes = [s for s in (A.get('swipes') or {}).values() if isinstance(s, dict) and s.get('cat', 'todo') == 'todo']
raw_added = A.get('favDo')
added = host_list('favDo') if isinstance(raw_added, list) else [{'p': x.strip()} for x in re.split(r'[,\n]+', raw_added or '') if x.strip()]
# A card from Google: only its id is ours, so it is gid:<id> and its name comes from geocode.json. A researched card (r:)
# keeps the research's own name, which finds its place among the research's below.
kept = []
for s in swipes:
    if s.get('d') != 'yes': continue
    sid = str(s.get('id') or '')
    if sid and not sid.startswith('r:'): kept.append({'p': 'gid:' + sid, 'c': s.get('c') or ''})
    elif (s.get('name') or '').strip(): kept.append({'p': s['name'].strip(), 'c': s.get('c') or ''})
turned_down = {plain(s['name']) for s in swipes if s.get('d') == 'no' and (s.get('name') or '').strip()}
# One place is listed once (1 Dec 2026: Google's card and the research's card of the same museum, under two names): the
# Google id says it before any name. A kept card and the research's place of the same id are one item (the research's,
# with the host's comment); a card turned down takes the research's place of that id with it, whatever its swipe held.
gid_of = lambda x: str(x.get('gid') or '') if isinstance(x, dict) else ''
down_gids = {str(s.get('gid') or (s.get('id') if not str(s.get('id') or '').startswith('r:') else '') or '') for s in swipes if s.get('d') == 'no'} - {''}
todo_file = SITE / 'content/todo.json'
if todo_file.exists() or kept or added:
    todo_doc = json.loads(todo_file.read_text()) if todo_file.exists() else {'_doc': "The host's places, written by generate-site.py."}
    found, picks, waiting = [x for x in todo_doc.get('items') or [] if plain(en_name(x)) not in turned_down and gid_of(x) not in down_gids], [], []
    listed = lambda it: any(plain(en_name(x)) == plain(en_name(it)) or (gid_of(it) and gid_of(x) == gid_of(it)) for x in picks)
    for it in host_items(kept + added, True, waiting):
        key = plain(en_name(it))
        twin = next((x for x in found if gid_of(it) and gid_of(x) == gid_of(it)), None) or next((x for x in found if len(key) >= 5 and (key in plain(en_name(x)) or plain(en_name(x)) in key)), None)
        if twin:
            found.remove(twin); it = with_pick(twin, it)
        m = next((x for x in picks if plain(en_name(x)) == plain(en_name(it)) or (gid_of(it) and gid_of(x) == gid_of(it))), None)
        if m is None: picks.append(it)
        else: take_comment(m, it)   # the same place twice (rule 38): once, with the first comment of the host's
    # A kept card nobody could name that the research also found: the research's own name and words are its own, so it
    # does not wait for the host to name it. One already listed (kept twice, as Google's card and the research's) is dropped.
    for it in list(waiting):
        twin = next((x for x in found if gid_of(it) and gid_of(x) == gid_of(it)), None)
        if twin:
            found.remove(twin); it2 = with_pick(twin, it)
            if not listed(it2): picks.append(it2)
        if twin or (gid_of(it) and any(gid_of(x) == gid_of(it) for x in picks)):
            waiting.remove(it)
            if ('gid:' + gid_of(it)) in no_name: no_name.remove('gid:' + gid_of(it))
    # Nothing of Google's check goes into the guide: its note, the date it was asked, and the "check" an older research set
    # because Google called the place temporarily closed (its status is only ever shown live now, never kept).
    def ours(x):
        y = {k: v for k, v in x.items() if k not in ('_card', '_google', 'checked')}
        if str(x.get('_google') or '').startswith('Temporarily closed') and isinstance(y.get('flags'), list): y['flags'] = [fl for fl in y['flags'] if fl != 'check']
        return y
    todo_doc['items'] = [ours(x) for x in picks]
    todo_doc['_doc'] = with_look(todo_doc.get('_doc'))
    if DESC_DOC not in todo_doc['_doc']: todo_doc['_doc'] += DESC_DOC
    if waiting: todo_doc['unnamed'] = waiting; todo_doc['_doc'] = (todo_doc.get('_doc') or '') + ('' if UNNAMED_DOC in (todo_doc.get('_doc') or '') else UNNAMED_DOC)
    else: todo_doc.pop('unnamed', None)
    todo_file.write_text(json.dumps(todo_doc, ensure_ascii=False, indent=1))
    (SITE / 'docs').mkdir(parents=True, exist_ok=True)
    for x in found: x.setdefault('id', re.sub(r'[^a-z0-9]+', '-', en_name(x).lower()).strip('-')[:40] or 'place'); x.pop('_card', None)
    (SITE / 'docs/more-places.json').write_text(json.dumps(found, ensure_ascii=False, indent=1))
if no_name: print(f'{len(no_name)} places have no name yet: waiting in the editor for the host to name them')

# Sections, in Home order. Researched ones start as "soon" until their content file has items.
def has_items(f):
    p = SITE / f'content/{f}.json'
    if not p.exists(): return False
    d = json.loads(p.read_text())
    return bool(d.get('items') or d.get('blocks') or d.get('groups') or d.get('markets') or d.get('fractions') or d.get('taxis') or d.get('stations'))
# Same sections as the live Ca La Kimberly guide (sites/ca-la-kimberly/content/sections.json): house guide, garbage, emergency, markets,
# restaurants (the host's own list), things to do, events, plus the quick tiles and the map; and Nightlife (the host's own
# list too), part of the design since 29 Oct 2026 but off unless the host switches it on. Arrival and parking live inside the house guide.
# Optional extra sections for other hosts (arrival, extras, essentials, kids, day trips) come later: add them back here and in onboarding SECTIONS.
SEC = [
    ('garbage', 'house', 'garbage', 'garbage', {'color': 'glass', 'mapLabelKey': 'glassChip'}, 'rubbish'),
    ('message', 'house', 'info', 'houseGuide', {}, 'houseguide'),
    ('emergency', 'house', 'contacts', 'emergency', {}, 'emergency'),
    ('transport', 'house', 'transport', 'gettingAround', {}, 'quick'),
    ('markets', 'area', 'markets', 'markets', {}, 'markets'),
    ('restaurants', 'area', 'spots', 'barsRestaurants', {'color': 'restaurants'}, 'eat'),
    ('todo', 'area', 'spots', 'whatToDo', {'color': 'todo'}, 'todo'),
    ('nightlife', 'area', 'spots', 'nightlife', {'color': 'nightlife'}, 'nightlife'),   # optional (off unless the host switched it on)
    ('events', 'area', 'events', 'events', {'color': 'events'}, 'events'),
]
sections, modules, research = [], {'house': HOUSE_PAGE, 'quick': bool(quick) and on('quick'), 'map': on('map')}, []
if HOUSE_PAGE: sections.append({'id': 'house', 'group': 'house', 'kind': 'house', 'labelKey': 'theHouse', 'status': 'live', 'file': 'house-page'})
for sid, grp, kind, label, extra, mod in SEC:
    want = on(mod, mod in ('houseguide', 'emergency', 'todo', 'rubbish', 'markets', 'events', 'eat', 'quick'))   # on unless the host switched it off, as in the builder; rubbish and eat need the host's answer, markets need researched content: checked below
    if sid == 'garbage': want = want and bool(rmode)   # only the host can tell us: no answer, no section
    if sid == 'restaurants': want = want and bool(fav)
    if sid == 'nightlife': want = on('nightlife', False) and bool(night)
    if sid == 'transport': want = bool(taxis or stations or apps)   # what it has to show, never the builder's tick "Quick calls" (mod 'quick'), which is only the taxi's card on Home (22 Nov 2026: unticked, it took the trains and the stops away too)
    modules[sid] = bool(want)
    if not want: continue
    live = kind == 'markets' and (SITE / 'content/markets.json').exists() or has_items(sid)
    sections.append({'id': sid, 'group': grp, 'kind': kind, 'labelKey': label, 'status': 'live' if live else 'soon', **extra})
    if not live: research.append(sid)
if 'markets' not in modules or not modules['markets'] or not (SITE / 'content/markets.json').exists():
    modules['markets'] = modules.get('markets', False) and (SITE / 'content/markets.json').exists()
(SITE / 'content/sections.json').write_text(json.dumps({'_doc': 'Generated from onboarding. Order = Home order within each group.', 'sections': sections}, ensure_ascii=False, indent=1))

# Site-specific strings: the place name and area.
area = ', '.join(x for x in [town, A.get('region', '')] if x)
LISTING_WORDS = {'housePhotosSub': 'Photos, rooms and description', 'airbnbReviews': '{n} reviews',
                 'allPhotosAirbnb': f'All photos on {LISTING_SRC}' if LISTING_SRC else 'All photos'}
# "All photos on Booking.com" in every language (generator-words.json templates, rule 19); outside the six, as before.
LW = {k: (W('All photos on {src}', src=LISTING_SRC) if k == 'allPhotosAirbnb' and LISTING_SRC and args.src in ENGINE_LANGS else L(x)) for k, x in LISTING_WORDS.items()}
for l in LANGS:
    o = {'appName': name, 'houseName': place, 'brandSub': area}
    if A.get('tagline'): o['welcome'] = L(A['tagline']).get(l, A['tagline'])
    if LISTING_SRC != 'Airbnb':   # the house page's strings name Airbnb; another listing, or none, gets its own
        for k, x in LISTING_WORDS.items(): o[k] = LW[k].get(l, x)
    (SITE / f'i18n/{l}.json').write_text(json.dumps(o, ensure_ascii=False, indent=2))

site = {
    '_doc': 'Generated by engine/scripts/generate-site.py from a Porta onboarding. Safe to edit by hand.',
    'slug': args.slug, 'name': name,
    # The page's one description (search results, a shared link's preview): in the host's language (rule 19).
    'description': W('{name}, guest guide for {place}{town}: house guide, places nearby, map and directions.', name=name, place=place, town=', ' + town if town else '')[args.src],
    **({'logo': 'logo-head.png'} if logo_im else {}), 'shareImage': 'house.jpg' if HAS_PHOTO else ('logo-head.png' if logo_im else 'favicon.png'), 'languages': LANGS, 'storageKey': args.slug,
    'area': {'radiusKm': {'15 min': 15, '30 min': 30, '45 min': 45, '1 hour': 60}.get(A.get('radius'), 30)},
    'modules': modules,
    'theme': {'world': WORLD, 'paper': palette['paper'], 'manifestBackground': palette['paper'], 'manifestTheme': a[0], 'darkMode': False,
              **({'coverMade': 'ai'} if own_cover and cover.get('made') == 'ai' else {})},   # the cover-art job's drawing: the credits say it was made with AI
    'previewImages': (['logo-head.png'] if logo_im else []) + ['favicon.png'] + (['house.jpg'] if HAS_PHOTO else []),
    'onboarding': {'world': CHOICE, 'palette': palette}
}
(SITE / 'site.json').write_text(json.dumps(site, ensure_ascii=False, indent=2))

# What is left for research, with the host's own hints.
todo = [f'# Research to do for {name}', '', f'Area: {area} · radius {site["area"]["radiusKm"]} km · point {args.lat}, {args.lng}', '',
        'Fill each file in content/ (same shapes as sites/ca-la-kimberly/content), then set its section to "live" (re-running this script does it).',
        'Before researching, read docs/CURATION.md: list what a guest would not find by searching Google themselves (no groceries, no golf courses for golfers), each with a one-line reason.', '']
hints = {'todo': 'favourites', 'essentials': 'essentials'}   # rubbish and restaurants are never researched
for sid in research:
    todo.append(f'- [ ] {sid}' + (f": host notes: {A.get(hints[sid], '')!r}" if hints.get(sid) and A.get(hints[sid]) else ''))
todo += ['', f'Interests: {", ".join(A.get("interests") or [])}', f'Guests: {", ".join(A.get("guests") or [])}',
         f'Avoid: {A.get("avoidPlaces") or "-"}', f'Extra ideas from the host: {A.get("moduleIdeas") or "-"}']
(SITE / 'docs/research-todo.md').write_text('\n'.join(todo) + '\n')
(SITE / 'docs/untranslated.json').write_text(json.dumps(sorted(untranslated), ensure_ascii=False, indent=1))
nf = SITE / 'netlify.toml'
if not nf.exists():
    nf.write_text(f'# Netlify: set "Base directory" to sites/{args.slug}.\n[build]\n  command = "cd ../.. && npm ci && npm run build -- {args.slug}"\n  publish = "dist"\n\n[[headers]]\n  for = "/sw.js"\n  [headers.values]\n    Cache-Control = "no-cache"\n')

print(json.dumps({'site': str(SITE.relative_to(ROOT)), 'world': WORLD, 'palette': palette,
                  'languages': LANGS, 'sections': [(s['id'], s['status']) for s in sections], 'research': research,
                  'untranslated': len(untranslated), 'photos': {k: len(v) for k, v in room_photos.items()}, 'stations': len(stations)}, indent=1))
