L=open(__import__('os').path.join(__import__('os').path.dirname(__file__),'src.html')).read().split('\n')
T='\n'.join(L); seg1=T[:T.index('/* ---------- State ---------- */')].rstrip('\n'); views=T[T.index('/* ---------- Field rendering ---------- */'):T.index('/* ---------- After sending ---------- */')].rstrip('\n'); runtime=open(__import__('os').path.join(__import__('os').path.dirname(__file__),'runtime.js')).read()
def rep(s,a,b,n=1):
    assert s.count(a)==n,(a[:70],s.count(a)); return s.replace(a,b)
seg1=rep(seg1,'<title>Hello House Guide</title>','<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">\n<title>Hello House Guide · Build your guest guide</title>\n<meta name="description" content="Tell us about your place and we build a guest guide for your guests\' phones.">\n<meta name="robots" content="noindex">')
seg1=rep(seg1,'*{box-sizing:border-box}','html{color-scheme:light}\n:root{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}\n*{box-sizing:border-box}\nimg{max-width:100%}\n[hidden]{display:none!important}\nbody{margin:0}')
seg1=rep(seg1,'.loading{padding:40px;text-align:center;color:var(--muted)}','''.loading{padding:40px;text-align:center;color:var(--muted)}
.survey{display:flex;flex-direction:column;gap:18px;border-top:1.5px solid var(--line);padding-top:18px}
.survey h2{font-size:22px}
#sendState{margin:0;font-size:14px;color:var(--muted)}
/* Step navigation: rail on wide screens, bottom bar and list sheet everywhere */
.split{display:grid;grid-template-columns:240px minmax(0,1fr);gap:22px;align-items:start}
.col{display:flex;flex-direction:column;gap:18px;min-width:0}
.rail{position:sticky;top:calc(env(safe-area-inset-top,0px) + 14px);max-height:calc(100vh - 120px);overflow-y:auto;scrollbar-width:thin}
@media (max-width:900px){.split{grid-template-columns:minmax(0,1fr)}.rail{display:none}}
.wrap:has(.split){max-width:1120px}
.si{display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 10px;border-radius:12px;text-decoration:none;color:var(--muted);font-weight:600;font-size:14.5px}
.si:hover{background:var(--surface)}
.si[aria-current]{background:var(--surface);color:var(--ink);box-shadow:inset 3px 0 0 var(--tc,var(--ink))}
.si .st{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.si .sl{font-size:12px;font-weight:700;color:var(--faint)}
.si.s-done .sl{color:var(--ok)}.si.s-chk .sl{color:var(--warn)}
.sic{width:22px;height:22px;display:grid;place-items:center;color:var(--ink)}
.sic svg{width:18px;height:18px}
.s-done .sic{background:var(--ok);color:#fff;border-radius:50%}
.s-done .sic svg{width:13px;height:13px;stroke-width:3}
.sic .ring{width:16px;height:16px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--line)}
.sic .half{width:16px;height:16px;border-radius:50%;background:linear-gradient(90deg,var(--warn) 50%,transparent 50%);box-shadow:inset 0 0 0 2px var(--warn)}
.si.send{color:var(--ink)}
.sg{margin:14px 10px 4px;font-size:11.5px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--faint)}
#navbar{position:fixed;left:0;right:0;bottom:0;z-index:30;background:var(--surface);border-top:1.5px solid var(--line);padding:10px 16px calc(10px + env(safe-area-inset-bottom,0px))}
.nbin{max-width:1120px;margin:0 auto;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:10px}
.nbin > :first-child{justify-self:start}.nbin > :last-child{justify-self:end}
.nb{display:inline-flex;align-items:center;gap:8px;min-height:46px;padding:0 16px;border-radius:999px;border:2px solid var(--ink);background:var(--surface);color:var(--ink);font-weight:700;text-decoration:none;cursor:pointer;white-space:nowrap;max-width:100%}
.nb span{overflow:hidden;text-overflow:ellipsis}
.nb svg{width:18px;height:18px;flex:none}
.nb.primary{background:var(--ink);color:var(--paper)}
.nb.ghost{border-color:transparent;padding:0 10px 0 6px;color:var(--muted);max-width:30vw}
.nb.count{border:0;background:var(--sunk);font-weight:600;color:var(--muted);gap:6px}
.nb.count b{color:var(--ink);font-variant-numeric:proportional-nums}   /* tabular digits put a gap inside "11" ("1 1 de 14", 25 Nov 2026) */
.nb.count .chev{width:8px;height:8px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-135deg) translate(-2px,-2px)}
@media (max-width:520px){.hide-s{display:none}.nb.ghost{padding:0 8px}}
.sheet{position:fixed;inset:0;z-index:50;background:rgba(10,10,10,.5);display:flex;align-items:flex-end;justify-content:center}
.sheet-card{width:100%;max-width:520px;max-height:82vh;overflow:auto;background:var(--paper);border-radius:22px 22px 0 0;padding:10px 12px calc(16px + env(safe-area-inset-bottom,0px))}
.sheet-h{display:flex;align-items:center;justify-content:space-between;padding:8px 10px}
.sheet-h b{font:700 22px var(--display)}
.sheet-x{width:40px;height:40px;border-radius:50%;border:0;background:var(--surface);font-size:24px;cursor:pointer;color:var(--ink)}
.slugbox{display:flex;align-items:stretch;border:1.5px solid var(--line);border-radius:var(--r-s);background:var(--sunk);overflow:hidden;min-width:0}
.slugbox:focus-within{border-color:var(--ink);background:var(--surface)}
.slugbox span{display:flex;align-items:center;padding:0 2px 0 12px;color:var(--muted);font-size:15px;white-space:nowrap;flex:none;max-width:60%;overflow:hidden;text-overflow:ellipsis}
.slugbox input{border:0!important;background:none!important;padding-left:0!important;min-width:0;flex:1}
.hint.okc{color:var(--ok)}
.hint.err{color:var(--danger)}''')
seg1=rep(seg1,'''</style>

<div class="wrap">''','''</style>
</head>
<body>
<div class="wrap">''')
seg1=rep(seg1,'''    <span id="ownerSlot"></span>\n''','')
seg1=rep(seg1,"need:['placeName','town'],fields:['listingUrl','listingText','autofill','placeName'","need:['placeName','town'],fields:['listingUrl','listingText','placeName'")
seg1=rep(seg1,"lead:'Paste your listing link and description: we fill in what we can. Nothing is copied from Airbnb by us, only what you paste.',","lead:'Your listing link and the basics. Pasting your description helps us write the guide in your words.',")
seg1=rep(seg1,"need:['languages'],fields:['guideName','tagline','languages','guests','up:logo']","need:['slug','languages'],fields:['guideName','slug','languages']")
# (no Welcome line since 22 Nov 2026: guests never saw it, app.css hides .welcome; an old answer's tagline is still read by
# the generator, and the listing reader may still suggest one)
# (the step was called "Name, address, languages" until 12 Nov 2026: it has no address, only the guide's web address, so it
# keeps the editor's name, "Name and languages")
seg1=rep(seg1,"need:['upload:inspiration','mood','upload:cover'],fields:['styleBrief','up:inspiration','lookLikes','mood','up:cover','lookAvoid']",
 "need:[],fields:['up:logo','up:cover','world']")
seg1=rep(seg1,"title:'The look',sub:'Images and mood'","title:'The look',sub:'Cover, colours, what goes in'")
seg1=rep(seg1,"lead:'Upload one to three images: an artwork you love, a photo of the place, a poster, or a screenshot of a website whose style you like. Colours, shapes and layout are built from them.',",
 "lead:'Your cover picture, its colours and your logo. All optional, and you can change them later.',")
seg1=rep(seg1,"  lookAvoid:{t:'area',rows:2,label:'Anything to avoid?',opt:true,full:true,ph:'No pink, nothing too corporate…'},",
"""  lookAvoid:{t:'area',rows:2,label:'Anything to avoid?',opt:true,full:true,ph:'No pink, nothing too corporate…'},
  slug:{t:'slug',label:'Web address of your guide',hint:'The first part is ours, the last part is yours. Short and easy to type works best.'},
  refLinks:{t:'area',rows:2,label:'Apps or websites you love using',opt:true,full:true,ph:'Airbnb, Citymapper, a hotel site, a magazine…',hint:'Names or links. We read them for the overall feel, like the fonts and how round or sharp the corners are. Your guide keeps its own sections.'},
  feelWords:{t:'chips',label:'Words for the feel',opt:true,opts:['Cosy','Elegant','Playful','Modern','Rustic','Calm','Local and authentic','Luxurious','Family friendly','Colourful']},
  navStyle:{t:'radio',label:'How should guests find things?',opts:['Big tiles, like an app','A simple list','Photo-led, like a magazine','Map first','Search first','Not sure']},
  homeFirst:{t:'chips',label:'What should guests see first?',opt:true,hint:'Pick up to four.',opts:['Wi-Fi','Check-out time','House guide','How to get in','Places to eat','What\\u2019s on today','Beaches','Map','Rubbish tonight']},""")
seg1=rep(seg1,"  notes:{t:'area',rows:3,label:'Anything else?',opt:true,full:true}",
"""  notes:{t:'area',rows:3,label:'Anything else?',opt:true,full:true}""")
views=rep(views,"  if (k === 'autofill') return sample ? `<div class=\"full\"><button class=\"btn sun\" type=\"button\" id=\"autofill\"${v('listingText').length < 40 ? ' disabled' : ''}>Fill in from my listing</button> <span class=\"hint\" id=\"afState\"></span></div>` : '';\n",
"""  if (k === 'slug') return `<div class="f full"><label for="f_slug">${esc(Q.slug.label)}</label><p class="hint">${esc(Q.slug.hint)}</p><div class="slugbox"><span>${esc(GUIDES_AT)}/</span><input id="f_slug" data-k="slug" type="text" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(v('slug'))}" placeholder="villa-mar" maxlength="40"></div><div id="slugNote" aria-live="polite">${slugNoteHTML()}</div></div>`;
""")
views=rep(views,"      ${db && uid ? `<label class=\"btn small\">","      ${true ? `<label class=\"btn small\">")
views=rep(views,"  const accept = o.doc && assets ? 'image/*,application/pdf' : 'image/*';","  const accept = 'image/*';")
views=rep(views,"(o.doc && assets ? 'Photos or PDFs' : 'JPG or PNG')","'Photos or screenshots'")
views=rep(views,"""        <div class="row"><button class="btn primary" type="button" id="send\"""","""        <p id="sendState"></p>
        <div class="row"><button class="btn primary" type="button" id="send\"""")
views=rep(views,"<p>We build your guide and send you a link to try it. Every round of changes is included.</p>","<p>We build your guide from your answers and email you a link to try it. Every round of changes is included.</p>")
views=rep(views,"    case 'guide': return [v('guideName') || v('placeName'),","    case 'guide': return [v('guideName') || v('placeName'), v('slug') ? GUIDES_AT + '/' + v('slug') : '',")
a=views.index('function moduleHTML(m){'); b=views.index('function summary(m){')
import re as _re
# The engine's icons of the kinds of place (ITEM_ICON, and the Things to do icon for a place of no kind), read from
# engine/src/ui.js so the maker draws a researched card's kind with the guide's own drawings, never a second set.
_ui=open(__import__('os').path.join(__import__('os').path.dirname(__file__),'..','..','engine','src','ui.js'),encoding='utf-8').read()
_ii=_ui.index('const ITEM_ICON = {'); _ij=_ui.index('\n};',_ii)
_todo=_re.search(r"\n  todo: (P\('[^']*'\)),",_ui)
assert _todo,'engine/src/ui.js: CAT_ICON.todo not found'
ENG_ICONS=('const ENG_P = d => `<svg class="ci" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;\n'
  +_re.sub(r'\bP\(','ENG_P(',_ui[_ii:_ij+3].replace('const ITEM_ICON = {','const ENG_ICON = {'))+'\n'
  +'const ENG_TODO = '+_re.sub(r'\bP\(','ENG_P(',_todo.group(1))+';\n')
# The engine's icons of the market kinds (CAT_ICON, five categories) and of the event kinds with their colours (EVENT_ICON,
# EVENT_TONE in engine/src/modules/events/kinds.js), for the market and event cards in the editor.
_ci=_ui.index('export const CAT_ICON = {'); _cj=_ui.index('\n};',_ci)
_cat=[l for l in _ui[_ci:_cj].split('\n') if _re.match(r'\s+(covered|street|flea|antiques|events): P\(',l)]
assert len(_cat)==5,'engine/src/ui.js: the five market kinds of CAT_ICON not found'
_sec=open(__import__('os').path.join(__import__('os').path.dirname(__file__),'..','..','engine','src','modules','events','kinds.js'),encoding='utf-8').read()
_et=_re.search(r'\nconst EVENT_TONE = (\{[^\n]*\});',_sec); _ei=_sec.index('const EVENT_ICON = {'); _ej=_sec.index('\n};',_ei)
assert _et,'engine/src/modules/events/kinds.js: EVENT_TONE not found'
ENG_ICONS+=('const ENG_CAT = {\n'+_re.sub(r'\bP\(','ENG_P(','\n'.join(_cat))+'\n};\n'
  +'const ENG_EV_TONE = '+_et.group(1)+';\n'
  +_re.sub(r'\bGI\(','ENG_P(',_sec[_ei:_ej+3].replace('const EVENT_ICON = {','const ENG_EV_ICON = {'))+'\n')
# The house guide's fifteen icons (engine/src/modules/info/icons.js, GUIDE_ICON), for the editor's picker of a part's icon
# (editor.js cIconPick) and its rows: drawn as the guide draws them, never a second set.
_gsrc=open(__import__('os').path.join(__import__('os').path.dirname(__file__),'..','..','engine','src','modules','info','icons.js'),encoding='utf-8').read()
_gi=_gsrc.index('export const GUIDE_ICON = {'); _gj=_gsrc.index('\n};',_gi)
ENG_ICONS+=_re.sub(r'\bGI\(','ENG_P(',_gsrc[_gi:_gj+3].replace('export const GUIDE_ICON = {','const ENG_GUIDE_ICON = {'))+'\n'
# The icons of the house page's facts (engine/src/modules/house/icons.js, FACT_ICON: three of the house guide's and one of
# its own), for the editor's picker of a fact's icon (cmHousePage): the one table, pasted, never a second copy.
_fsrc=open(__import__('os').path.join(__import__('os').path.dirname(__file__),'..','..','engine','src','modules','house','icons.js'),encoding='utf-8').read()
_fi=_fsrc.index('export const FACT_ICON = {'); _fj=_fsrc.index('\n};',_fi)
ENG_ICONS+=_re.sub(r'\bGUIDE_ICON\.','ENG_GUIDE_ICON.',_re.sub(r'\bGI\(','ENG_P(',_fsrc[_fi:_fj+3].replace('export const FACT_ICON = {','const ENG_FACT_ICON = {')))+'\n'
# The engine's kinds of place, quick-filter groups and the guide's own words for them (labels of the groups, marks, prices and
# set menus), for the place card in the editor: pasted from engine/src so the maker never retypes them. Maker languages only.
# Also the sections' own names and "Directions": the words of a house guide part's buttons, as guests read them (editor.js hgLinksHTML).
import json as _jsn
_ES=__import__('os').path.join(__import__('os').path.dirname(__file__),'..','..','engine','src')
_eng=lambda n: {k: v for k, v in _jsn.load(open(__import__('os').path.join(_ES, n), encoding='utf-8')).items() if not k.startswith('_')}
# The words a section's row names its guest name with (labelKey, engine/scripts/generate-site.py SEC): one list, read here twice.
_SECW='theHouse|garbage|houseGuide|emergency|gettingAround|markets|barsRestaurants|whatToDo|events|nightlife'
_ENGW=_re.compile(r'^('+_SECW+r'|directions|g_[a-z]+|t_(dogs|veggie|glutenfree|terrace|seaview|kidsfun|free|rainy|fruitveg|food|cheese|deli|clothes|plants|home|secondhand|toys|meat|fish|shoes|tapas|crafts|antiques|books)|f_(book|check|holidays|octmay|older|closest|tiny)|cat_[a-z]+|nth(\d|Last)?|stalls|sm_\w+|ff_(menuDia|tasting)|perPerson)$')   # markets: kinds, what they sell, their marks, the week of the month, stalls
ENG_DATA=('const ENG_KINDS = '+_jsn.dumps(_eng('kinds.json'),ensure_ascii=False,separators=(',',':'))+';\n'
  +'const ENG_GROUPS = '+_jsn.dumps(_eng('groups.json'),ensure_ascii=False,separators=(',',':'))+';\n'
  +'const CONTACTS_MIN = '+_jsn.dumps(_eng('modules/contacts/minimum.json'),ensure_ascii=False,separators=(',',':'))+';\n'   # Emergencies with no research: 112 and the Health group (editor.js cmContactsEnsure), the generator's own file
  +'const ENG_T = '+_jsn.dumps({l: {k: v for k, v in _eng('i18n/'+l+'.json').items() if _ENGW.match(k)} for l in ('en','ca','es','fr')},ensure_ascii=False,separators=(',',':'))+';\n'
  +_re.sub(r'(?m)^export ','',open(__import__('os').path.join(_ES,'weeks.js'),encoding='utf-8').read())   # the week of the month and its word (nthKey), the guide's own rule
  +_re.sub(r'(?m)^export ','',open(__import__('os').path.join(_ES,'season.js'),encoding='utf-8').read()))   # a place's season and whether guests see it today, the guide's own rule
# The colour worlds and "From your picture" (engine/src/worlds.js, picture-world.js): the guide's own rule for its colours,
# the contrast rule included, so the maker's small phones, its big phone and the editor show what the guide will. Each file
# in a scope of its own (their many short names, hex, mix, fit, at, full..., never meet the maker's), one object out: WK.
_wsrc=open(__import__('os').path.join(_ES,'worlds.js'),encoding='utf-8').read()
_psrc=open(__import__('os').path.join(_ES,'picture-world.js'),encoding='utf-8').read()
for _need in ('export const WORLDS = {','export function worldTokens(','export function worldOf('):
    assert _need in _wsrc,'engine/src/worlds.js: '+_need+' not found'
for _need in ("import { WORLDS } from './worlds.js';\n",'export function swatches(','export function worldFromPicture('):
    assert _need in _psrc,'engine/src/picture-world.js: '+_need.strip()+' not found'
assert not _re.search(r'(?m)^import ',_psrc.replace("import { WORLDS } from './worlds.js';\n",'')),'engine/src/picture-world.js: an import the maker does not paste'
assert not _re.search(r'(?m)^import ',_wsrc),'engine/src/worlds.js: an import the maker does not paste'
# Rubbish's default texts (engine/scripts/garbage-defaults.json), for the editor's first answer in a guide built without a
# rubbish page (editor.js cmRubEnsure): the file it makes is the generator's, from the same words, never retyped.
_gd=_jsn.load(open(__import__('os').path.join(_ES,'..','scripts','garbage-defaults.json'),encoding='utf-8'))
for _need in ('names','examples','examples_street','steps_home','steps_containers','missed_home','missed_containers'): assert _need in _gd,'engine/scripts/garbage-defaults.json: '+_need+' not found'
ENG_DATA+='const RUB_DEFAULTS = '+_jsn.dumps({k: v for k, v in _gd.items() if not k.startswith('_')},ensure_ascii=False,separators=(',',':'))+';\n'
for _need in ('ready','centre_name'): assert _need in _gd,'engine/scripts/garbage-defaults.json: '+_need+' not found'
# The colours a bin may have (engine/src/modules/garbage/colors.js): the editor's swatches are the guide's own palette and
# the same rule for a kind with no colour of its own. One rule, never a second copy: RUB_COLORS.
_rsrc=open(__import__('os').path.join(_ES,'modules','garbage','colors.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_rsrc),'engine/src/modules/garbage/colors.js: an import the maker does not paste'
for _need in ('export const BIN_COLORS','export const ID_COLORS','export const colorName','export const colorOf'): assert _need in _rsrc,'engine/src/modules/garbage/colors.js: '+_need+' not found'
ENG_DATA+='const RUB_COLORS = (() => {\n'+_re.sub(r'(?m)^export ','',_rsrc)+'\nreturn { BIN_COLORS, ID_COLORS, colorName, colorOf };\n})();\n'
# A bin typed with its article, read into the ways the guide says it (engine/src/modules/garbage/words.js, rule 20): the
# editor's bin field uses the guide's own rule. One rule, never a second copy: RUB_WORDS.
_bwsrc=open(__import__('os').path.join(_ES,'modules','garbage','words.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_bwsrc),'engine/src/modules/garbage/words.js: an import the maker does not paste'
assert 'export function binForms' in _bwsrc,'engine/src/modules/garbage/words.js: binForms not found'
ENG_DATA+='const RUB_WORDS = (() => {\n'+_re.sub(r'(?m)^export ','',_bwsrc)+'\nreturn { binForms };\n})();\n'
ENG_DATA+=('const WK = (() => {\n'
  +'const W = (() => {\n'+_re.sub(r'(?m)^export ','',_wsrc)+'\nreturn { WORLDS, worldTokens, worldOf };\n})();\n'
  +'const P = (() => {\nconst { WORLDS } = W;\n'+_re.sub(r'(?m)^export ','',_psrc.replace("import { WORLDS } from './worlds.js';\n",''))+'\nreturn { swatches, worldFromPicture };\n})();\n'
  +'return { ...W, ...P };\n})();\n')
# The module frame (engine/src/modules/frame.js) and what each module offers on Home (engine/src/modules/<folder>/offers.js,
# listed by engine/src/modules/offers.js): the guide's own rule for Home's arrangement, so the maker's step Home page
# (board.js) shows what guests will see and writes what the guide reads. One rule, never a second copy: FR.
_MD=__import__('os').path.join(_ES,'modules')
_fsrc=open(__import__('os').path.join(_MD,'frame.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_fsrc),'engine/src/modules/frame.js: an import the maker does not paste'
for _need in ('export function placements(','export function resolve(','export function place(','export function check(','export function thing(','export const keyOf'):
    assert _need in _fsrc,'engine/src/modules/frame.js: '+_need+' not found'
_osrc=open(__import__('os').path.join(_MD,'offers.js'),encoding='utf-8').read()
_oimp=_re.findall(r"(?m)^import \{ widgets as (\w+) \} from '\./(\w+)/offers\.js';$",_osrc)
_olist=_re.search(r'export const OFFERS = \{ ([\w, ]+) \};',_osrc)
assert _oimp and _olist,'engine/src/modules/offers.js: its imports or OFFERS not found'
assert [x.strip() for x in _olist.group(1).split(',')]==[n for n,_ in _oimp],'engine/src/modules/offers.js: OFFERS does not list its imports in order'
_offs=[]
for _n,_d in _oimp:
    _src=open(__import__('os').path.join(_MD,_d,'offers.js'),encoding='utf-8').read()
    assert not _re.search(r'(?m)^import ',_src),'engine/src/modules/'+_d+'/offers.js: an import the maker does not paste'
    _m=_re.search(r'(?m)^export const widgets = (\{.*\});$',_src)
    assert _m,'engine/src/modules/'+_d+'/offers.js: export const widgets not found'
    _offs.append(_n+': '+_m.group(1))
ENG_DATA+=('const FR = (() => {\n'+_re.sub(r'(?m)^export ','',_fsrc)
  +'\nconst OFFERS = { '+', '.join(_offs)+' };\n'
  +'return { GROUPS, SIZES, keyOf, thing, defaultArrangement, placements, resolve, place, check, OFFERS };\n})();\n')
# Whether a card fits a half card (engine/src/modules/highlights/fit.js): the cards' own rule, so the board draws a card
# wide where guests will see it wide and says why. One rule, never a second copy: HLFIT.
_hsrc=open(__import__('os').path.join(_MD,'highlights','fit.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_hsrc),'engine/src/modules/highlights/fit.js: an import the maker does not paste'
assert 'export const longForHalf' in _hsrc and 'export const widest' in _hsrc,'engine/src/modules/highlights/fit.js: longForHalf or widest not found'
# widest too (8 Dec 2026): the widest word of a section's name the host gives it (editor.js snCheck, Guide sections).
ENG_DATA+='const HLFIT = (() => {\n'+_re.sub(r'(?m)^export ','',_hsrc)+'\nreturn { longForHalf, widest };\n})();\n'
# A card's icons and the icon a card takes (engine/src/modules/highlights/icons.js QI and qsvg, plan.js iconKey): the
# step Home page draws a card's icon and offers the cards' own icons to pick, as the guide draws them. One drawing, one rule,
# never a second copy: ENG_QI.svg(key), ENG_QI.key(card), ENG_QI.QI.
_qsrc=open(__import__('os').path.join(_MD,'highlights','icons.js'),encoding='utf-8').read()
_psrc=open(__import__('os').path.join(_MD,'highlights','plan.js'),encoding='utf-8').read()
_qa=_qsrc.index('export const QI = {'); _qb=_qsrc.index('\n};',_qa)
_qs=_re.search(r'(?m)^const qsvg = [^\n]*;$',_qsrc); _qk=_re.search(r'(?m)^export const iconKey = [^\n]*;$',_psrc)
assert _qs and _qk,'engine/src/modules/highlights/icons.js or plan.js: qsvg or iconKey not as expected'
ENG_DATA+=('const ENG_QI = (() => {\n'+_qsrc[_qa:_qb+3].replace('export const QI = {','const QI = {')+'\n'+_qs.group(0)+'\n'
  +_qk.group(0).replace('export const iconKey','const iconKey')+'\nreturn { QI, svg: k => qsvg(QI[k] || QI.shop), key: q => iconKey(q || {}, QI) };\n})();\n')
# Two names of one place, and the sort of place a name says (engine/src/place-sort.js): the worker's rule for a kept
# card (worker/places.mjs re-exports it) and the deck's for "one place, one card". One rule, never a second copy: PSORT.
_ssrc=open(__import__('os').path.join(_ES,'place-sort.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_ssrc),'engine/src/place-sort.js: an import the maker does not paste'
for _need in ('export const sortsOf','export const sameSort','export const sameNames'):
    assert _need in _ssrc,'engine/src/place-sort.js: '+_need+' not found'
ENG_DATA+='const PSORT = (() => {\n'+_re.sub(r'(?m)^export ','',_ssrc)+'\nreturn { sortsOf, sameSort, sameNames };\n})();\n'
# Which train stations a house gets and a station as a guide holds it (engine/src/modules/transport/pick.js): Getting
# around's one rule, which the generator also uses (engine/scripts/stations-of.mjs). Pasted whole, its names all tp...,
# pickStations, stationEntry, stationsFor and cmMin (the minutes by car the editor guesses). Never a second copy.
_tsrc=open(__import__('os').path.join(_MD,'transport','pick.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_tsrc),'engine/src/modules/transport/pick.js: an import the maker does not paste'
for _need in ('export function pickStations(','export function stationEntry(','export function tpFind(','export const cmMin'):
    assert _need in _tsrc,'engine/src/modules/transport/pick.js: '+_need+' not found'
ENG_DATA+=_re.sub(r'(?m)^export ','',_tsrc)+'\n'
# Which parts of the house guide guests see (engine/src/modules/info/plan.js, partShown): the editor's step House guide
# says on a part's row when guests do not see it. The guide's own rule, pasted whole. Never a second copy.
_isrc=open(__import__('os').path.join(_MD,'info','plan.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_isrc),'engine/src/modules/info/plan.js: an import the maker does not paste'
for _need in ('export const partShown','export const stayTimes','export const partItems','export const HOW_ASKS','export const howAsks','export const tipSaid','export const tipsFit','export const toneOf','export const TONES','export const linksOn','export const sectionOf'):
    assert _need in _isrc,'engine/src/modules/info/plan.js: '+_need+' not found'
ENG_DATA+='const INFO = (() => {\n'+_re.sub(r'(?m)^export ','',_isrc)+'\nreturn { partShown, stayTimes, partItems, HOW_ASKS, howAsks, tipSaid, tipsFit, toneOf, TONES, linksOn, sectionOf };\n})();\n'
# The house guide's known parts (engine/scripts/house-guide-parts.json: id, icon, tone), each with its title in the six
# languages from the generator's own table (engine/scripts/generator-words.json), for the editor's '+ Add a part'. The
# generator reads the same two files. Never a second copy of the words or the table.
_hp=_jsn.load(open(__import__('os').path.join(_ES,'..','scripts','house-guide-parts.json'),encoding='utf-8'))
_gw=_jsn.load(open(__import__('os').path.join(_ES,'..','scripts','generator-words.json'),encoding='utf-8'))['lines']
for _x in _hp['parts']: assert _x['title'] in _gw,'engine/scripts/generator-words.json: no line '+_x['title']
# The builder's names for rooms (generator-words.json 'numbered': "Bedroom", numbered "Bedroom 2" when there are several),
# in the six languages, for the editor's '+ Add a room' on the house page: the generator names a room of the photo tour so.
_gwf=_jsn.load(open(__import__('os').path.join(_ES,'..','scripts','generator-words.json'),encoding='utf-8'))
for _x in _gwf['numbered']: assert _x in _gw,'engine/scripts/generator-words.json: no line '+_x
ENG_DATA+='const HR_ROOMS = '+_jsn.dumps([{'n':x,'t':_gw[x]} for x in _gwf['numbered']],ensure_ascii=False,separators=(',',':'))+';\n'
ENG_DATA+='const HG_PARTS = '+_jsn.dumps({'parts':[{'id':x['id'],'icon':x['icon'],'tone':x['tone'],'title':_gw[x['title']]} for x in _hp['parts']],'own':_hp['own']},ensure_ascii=False,separators=(',',':'))+';\n'
# A tone's colour (INFO.toneOf names --tone-<k>): app.css gives most of them as another token ("--tone-blue:var(--blue)"),
# which the colour world holds (preview.js worldTok). Read from app.css, for the editor's swatches and rows.
_tv={a:b for a,b in _re.findall(r'(--tone-[\w-]+):var\((--[\w-]+)\)',open(__import__('os').path.join(_ES,'styles','app.css'),encoding='utf-8').read())}
assert '--tone-blue' in _tv,'engine/src/styles/app.css: the --tone- names not found'
ENG_DATA+='const ENG_TONE_VAR = '+_jsn.dumps(_tv,separators=(',',':'))+';\n'
# How the build files a house's things and the host's tips into the house guide's rooms (Yohann, 8 Dec 2026; engine/src/
# modules/info/README.md, rule 25): the generator's own tables, read from engine/scripts/generate-site.py (KW, AM_KW, SAFE,
# JUST_ROOM, ROOM_KEY, ALSO, ART, AND: each one plain assignment, evaluated here with nothing but the ones before it) and
# its words (generator-words.json: everywhere, roomWords, roomQualifiers, the template "{thing} in every room"), for the
# builder's phone (preview.js houseParts) and the room cards ("Your guide already says", start.js roomSays), through
# hgrooms.js. Never a second copy of a word list: a table the generator renames stops this build.
import ast as _ast
_gsrc=open(__import__('os').path.join(_ES,'..','scripts','generate-site.py'),encoding='utf-8').read()
_HGN=['ROOM_KEY','KW','AM_KW','SAFE','ART','AND','JUST_ROOM','ALSO']; _hgv={}
for _n in _ast.parse(_gsrc).body:
    if isinstance(_n,_ast.Assign) and len(_n.targets)==1 and isinstance(_n.targets[0],_ast.Name) and _n.targets[0].id in _HGN:
        assert _n.targets[0].id not in _hgv,'engine/scripts/generate-site.py: '+_n.targets[0].id+' assigned twice'
        _hgv[_n.targets[0].id]=eval(compile(_ast.Expression(_n.value),'generate-site.py','eval'),{'__builtins__':{}},dict(_hgv))
for _need in _HGN: assert _need in _hgv,'engine/scripts/generate-site.py: '+_need+' not found'
for _need in ('everywhere','roomWords','roomQualifiers'): assert _need in _gwf,'engine/scripts/generator-words.json: '+_need+' not found'
assert '{thing} in every room' in _gwf['templates'],'engine/scripts/generator-words.json: the template {thing} in every room not found'
ENG_DATA+='const HG_RULE = '+_jsn.dumps({**{k:(sorted(v) if isinstance(v,set) else v) for k,v in _hgv.items()},'ROOMS':[x['id'] for x in _hp['parts'] if x.get('room')],
  'everywhere':_gwf['everywhere'],'roomWords':_gwf['roomWords'],'roomQualifiers':_gwf['roomQualifiers'],'everyRoom':_gwf['templates']['{thing} in every room']},ensure_ascii=False,separators=(',',':'))+';\n'
# The ready-made tips of the house guide (engine/src/modules/info/tips.json): the builder's step How things work offers
# those that fit the house, in the maker's language; the generator reads the same file. Never a second copy.
ENG_DATA+='const INFO_TIPS = '+__import__('json').dumps(__import__('json').load(open(__import__('os').path.join(_MD,'info','tips.json'),encoding='utf-8'))['tips'],ensure_ascii=False,separators=(',',':'))+';\n'
# The taxis a house is offered from our open directory (engine/src/modules/transport/taxis.js): the builder's "Taxis near
# your house" and the editor's. Its one import is pick.js, pasted just above.
_xsrc=open(__import__('os').path.join(_MD,'transport','taxis.js'),encoding='utf-8').read()
_ximp="import { tpLine, tpRoadKm, tpPlaced } from './pick.js';\n"
assert _ximp in _xsrc and len(_re.findall(r'(?m)^import ',_xsrc))==1,'engine/src/modules/transport/taxis.js: its imports are not as expected'
for _need in ('export function txPick(','export function txEntry(','export const txKey','export function txName(','export function txTyped('):
    assert _need in _xsrc,'engine/src/modules/transport/taxis.js: '+_need+' not found'
ENG_DATA+=_re.sub(r'(?m)^export ','',_xsrc.replace(_ximp,''))+'\n'
# The groups of Emergencies (engine/src/modules/contacts/plan.js, between maker:start and maker:end): the known groups, most
# urgent first, and where one added goes (the editor's step Contacts, "+ Add a group"), as CG.GROUPS, CG.groupAt, CG.groupKey;
# their headings and the words a contact's link may carry, in the six languages of a guide (CG_W), from the guide's own files.
_csrc=open(__import__('os').path.join(_MD,'contacts','plan.js'),encoding='utf-8').read()
_cm=_re.search(r'// maker:start[^\n]*\n(.*?)// maker:end',_csrc,_re.S)
assert _cm and 'export const GROUPS' in _cm.group(1) and 'export function groupAt(' in _cm.group(1) and 'export const groupKey' in _cm.group(1),'engine/src/modules/contacts/plan.js: its maker part is not as expected'
ENG_DATA+='const CG = (() => {\n'+_re.sub(r'(?m)^export ','',_cm.group(1))+'return { groupKey, GROUPS, groupAt };\n})();\n'
_CGW=_re.compile(r'^(c_[a-z]+|dutyPharmacies|reportOnline)$')
ENG_DATA+='const CG_W = '+_jsn.dumps({l: {k: v for k, v in _eng('i18n/'+l+'.json').items() if _CGW.match(k)} for l in ('en','es','fr','ca','de','nl')},ensure_ascii=False,separators=(',',':'))+';\n'
# A guide's own lines (3 Dec 2026, Yohann: "Move to the gaps"): the engine's line under a section's title (<labelKey>Lead,
# views/section.js) and the big map's name read aloud (mapLabel, modules/map/view.js), in the six languages of a guide: what
# guests see while the host writes none, the placeholder of the editor's field (editor.js olHTML).
_OLW=_re.compile(r'^(\w+Lead|mapLabel)$')
ENG_DATA+='const OL_W = '+_jsn.dumps({l: {k: v for k, v in _eng('i18n/'+l+'.json').items() if _OLW.match(k)} for l in ('en','es','fr','ca','de','nl')},ensure_ascii=False,separators=(',',':'))+';\n'
# A section's name for guests (8 Dec 2026, Guide sections' Rename, editor.js snHTML): the engine's name of each section, and
# the short one its Home tile takes when the engine has one (<labelKey>Tile: Emergencies), in the six languages of a guide.
_SNW=_re.compile(r'^('+_SECW+r')(Tile)?$')
ENG_DATA+='const SN_W = '+_jsn.dumps({l: {k: v for k, v in _eng('i18n/'+l+'.json').items() if _SNW.match(k)} for l in ('en','es','fr','ca','de','nl')},ensure_ascii=False,separators=(',',':'))+';\n'
# Public transport stops (engine/src/modules/transport/stops.js): the editor's "Near your house" and its search. Its one
# import is pick.js, pasted above.
_ssrc=open(__import__('os').path.join(_MD,'transport','stops.js'),encoding='utf-8').read()
_simp="import { tpLine, tpRoadKm, tpPlaced, tpFold, cmMin, tpWalk } from './pick.js';\n"
assert _simp in _ssrc and len(_re.findall(r'(?m)^import ',_ssrc))==1,'engine/src/modules/transport/stops.js: its imports are not as expected'
ENG_DATA+=_re.sub(r'(?m)^export ','',_ssrc.replace(_simp,''))+'\n'
# Where the maker reads our file of Spain's stops from (index.json and its cells): one setting, a base address. Made by the
# server's monthly job (worker/transit.mjs) and served from our storage, the public bucket transit (Yohann, 16 Nov 2026):
# built from the page's own database address (SB.url, account.js), never the project's address written a second time. A
# function, since SB is declared further down the page. The checks serve fakes at that address.
STOPS_PATH='/storage/v1/object/public/transit/stops-es/'
ENG_DATA+='const STOPS_BASE = () => SB.url + '+__import__('json').dumps(STOPS_PATH)+';\n'
# The ride apps (engine/src/modules/transport/apps.js and apps.json): the builder's ticks and the editor's switches.
# Their rule (a city of the app's within a distance) is engine/src/apps-near.js, shared with Eat and drink's food delivery
# apps, pasted first with the straight line it reads (engine/src/hav.js); apps.js's other import is pick.js, pasted above.
_hsrc=open(__import__('os').path.join(_ES,'hav.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_hsrc) and 'export function hav(' in _hsrc,'engine/src/hav.js: not as expected'
_nsrc=open(__import__('os').path.join(_ES,'apps-near.js'),encoding='utf-8').read()
_nimp="import { hav } from './hav.js';\n"
assert _nimp in _nsrc and len(_re.findall(r'(?m)^import ',_nsrc))==1,'engine/src/apps-near.js: its imports are not as expected'
ENG_DATA+=_re.sub(r'(?m)^export ','',_hsrc)+'\n'+_re.sub(r'(?m)^export ','',_nsrc.replace(_nimp,''))+'\n'
_asrc=open(__import__('os').path.join(_MD,'transport','apps.js'),encoding='utf-8').read()
_aimp="import { tpPlaced } from './pick.js';\nimport { anNear, anEntry } from '../../apps-near.js';\n"
assert _aimp in _asrc and len(_re.findall(r'(?m)^import ',_asrc))==2,'engine/src/modules/transport/apps.js: its imports are not as expected'
ENG_DATA+=_re.sub(r'(?m)^export ','',_asrc.replace(_aimp,''))+'\nconst AX_APPS = '+__import__('json').dumps(__import__('json').load(open(__import__('os').path.join(_MD,'transport','apps.json'),encoding='utf-8'))['apps'])+';\n'
# The food delivery apps of Eat and drink (engine/src/modules/places/delivery.js and delivery.json): the editor's switches.
# Its one import is apps-near.js, pasted above.
_dsrc=open(__import__('os').path.join(_MD,'places','delivery.js'),encoding='utf-8').read()
_dimp="import { anNear, anEntry } from '../../apps-near.js';\n"
assert _dimp in _dsrc and len(_re.findall(r'(?m)^import ',_dsrc))==1 and 'export const dlEntry' in _dsrc,'engine/src/modules/places/delivery.js: its imports are not as expected'
ENG_DATA+=_re.sub(r'(?m)^export ','',_dsrc.replace(_dimp,''))+'\nconst DL_APPS = '+__import__('json').dumps(__import__('json').load(open(__import__('os').path.join(_MD,'places','delivery.json'),encoding='utf-8'))['apps'])+';\n'
# Home's tiles as the guide draws them (engine/src/ui.js SECTION_LOOK: each section's icon, colour and dark text), the old
# colour names they use (app.css :root, "--k-blue:var(--blue)"), each tile's corner shape colour and a card's icon colour
# (app.css .gt[data-k] ::before, .qcall .qi): read from the engine, so the board draws the guide's own colours in the
# guide's colour world (board.js), never a table typed in the maker.
_si=_ui.index('const P = d => `<svg class="ci"'); _sj=_ui.index('export const catIcon')
_sblk=_ui[_si:_sj]
assert 'export const SECTION_LOOK = {' in _sblk and not _re.search(r'(?m)^import ',_sblk),'engine/src/ui.js: SECTION_LOOK block not as expected'
ENG_DATA+=('const ENG_LOOK = (() => {\n'+_re.sub(r'(?m)^export ','',_sblk)+'\nreturn SECTION_LOOK;\n})();\n')
_css=open(__import__('os').path.join(_ES,'styles','app.css'),encoding='utf-8').read()
_kv=_re.search(r'(--k-blue:var\(--blue\);[^\n]*?;)\s*\n',_css)
assert _kv,'engine/src/styles/app.css: the --k- names not found'
_kmap={a:b for a,b in _re.findall(r'(--k-[\w-]+):var\((--[\w-]+)\)',_kv.group(1))}
_shape={}
for _k,_body in _re.findall(r'\.gt\[data-k="(\w+)"\]::before\{([^}]*)\}',_css):
    _c=_re.findall(r'var\((--[\w-]+)\)',_body)
    if _c: _shape[_k]=_c[-1]
_qi=_re.search(r'\n\.qcall \.qi\{[^}]*background:var\((--[\w-]+)\)',_css)
assert _qi and _shape,'engine/src/styles/app.css: the tiles\' shapes or the card icon\'s colour not found'
_qt={'_':[_qi.group(1),'']}
for _sel,_body in _re.findall(r'\n((?:\.qcall\[data-q="\w+"\] \.qi,?)+)\{([^}]*)\}',_css):
    _bg=_re.search(r'background:var\((--[\w-]+)\)',_body); _fg=_re.search(r'(?:^|;)color:var\((--[\w-]+)\)',_body)
    for _q in _re.findall(r'data-q="(\w+)"',_sel): _qt[_q]=[_bg.group(1) if _bg else _qi.group(1), _fg.group(1) if _fg else '']
ENG_DATA+=('const ENG_TILE = '+_jsn.dumps({'k':_kmap,'shape':_shape,'card':_qt},separators=(',',':'))+';\n')
# The launch desk's rule (engine/src/modules/available.js: what is on in a country), the engine's list it reads
# (available.json, only what the rule needs: each part's id and where it works) and the rule that tells a house's country
# from its position (engine/src/country.js), each in a scope of its own, then the maker's own helper, partOn (launch.js).
# One rule, never a second copy (docs/plan-launch-desk-gates.md).
_avsrc=open(__import__('os').path.join(_MD,'available.js'),encoding='utf-8').read()
_cysrc=open(__import__('os').path.join(_ES,'country.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_avsrc+_cysrc),'engine/src/modules/available.js, engine/src/country.js: an import is not expected'
_avn=_re.findall(r'(?m)^export const (\w+)',_avsrc); _cyn=_re.findall(r'(?m)^export function (\w+)',_cysrc)
assert 'avPartOn' in _avn and 'avParts' in _avn and set(_cyn)=={'countriesPrep','countryAt','countrySpot'},'engine/src/modules/available.js, engine/src/country.js: their exports are not as expected'
_avl=__import__('json').load(open(__import__('os').path.join(_MD,'available.json'),encoding='utf-8'))
_avl={'countries':_avl['countries'],'modules':[{'id':m['id'],'parts':[{'id':q['id'],'where':q['where']} for q in m['parts']]} for m in _avl['modules']]}
ENG_DATA+=('const AV = (() => {\n'+_re.sub(r'(?m)^export ','',_avsrc)+'\nreturn { '+', '.join(_avn)+' };\n})();\n'
  +'const AV_LIST = '+__import__('json').dumps(_avl,separators=(',',':'))+';\n'
  +'const CTRY = (() => {\n'+_re.sub(r'(?m)^export ','',_cysrc)+'\nreturn { '+', '.join(_cyn)+' };\n})();\n'
  +open(__import__('os').path.join(__import__('os').path.dirname(__file__),'launch.js'),encoding='utf-8').read()+'\n')
# The plans (engine/src/plans.js: the one question; engine/src/plans.json: the one table), in a scope of their own with the
# table already in hand, then the maker's own helper, planHas (plans.js here). One rule, never a second copy, and no plan
# named in the maker (engine/src/PLANS-README.md).
_plsrc=open(__import__('os').path.join(_ES,'plans.js'),encoding='utf-8').read()
assert not _re.search(r'(?m)^import ',_plsrc),'engine/src/plans.js: an import is not expected'
_pln=set(_re.findall(r'(?m)^export (?:const|function) (\w+)',_plsrc))
assert {'plOf','plHas','plLimit','plSection','plJob','plRoom','plCheck','plIds'}<=_pln,'engine/src/plans.js: its exports are not as expected'
_plt=__import__('json').load(open(__import__('os').path.join(_ES,'plans.json'),encoding='utf-8'))
_plt={'plans':[{'id':q['id']} for q in _plt['plans']],'features':[{k:f[k] for k in ('key','in','sections','lists','jobs') if k in f} for f in _plt['features']]}
ENG_DATA+=('const PLN = (() => {\n'+_re.sub(r'(?m)^export ','',_plsrc)+'\nconst T = '+__import__('json').dumps(_plt,separators=(',',':'))+';\n'
  +'return { ids: () => plIds(T), of: h => plOf(T, h), has: (h, k) => plHas(T, h, k), limit: (h, k) => plLimit(T, h, k), section: (h, s) => plSection(T, h, s), job: (h, k) => plJob(T, h, k), room: (h, c, l) => plRoom(T, h, c, l) };\n})();\n'
  +open(__import__('os').path.join(__import__('os').path.dirname(__file__),'plans.js'),encoding='utf-8').read()+'\n')
views=views[:a]+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'nav.js')).read()+'\n'+ENG_ICONS+ENG_DATA+'const AMENS = '+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'..','..','engine','src','amenities.json')).read().strip()+';\n'+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'amen.js')).read()+'\n'+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'prefill.js')).read()+'\n'+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'hgrooms.js')).read()+'\n'+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'preview.js')).read()+'\n'+_re.sub(r'(?m)^export ','',open(__import__('os').path.join(__import__('os').path.dirname(__file__),'placename.js')).read())+'\n'+_re.sub(r'(?m)^export ','',open(__import__('os').path.join(__import__('os').path.dirname(__file__),'towns.js')).read())+'\n'+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'start.js')).read()+'\n'+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'account.js')).read()+'\n'+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'editor.js')).read()+'\n'+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'board.js')).read()+'\n'+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'dictate.js')).read()+'\n'+views[b:]
views=rep(views,"function badge(k){ const q = k.startsWith('up:') ? UP[k.slice(3)] : Q[k]; if (!q || q.opt) return '<span class=\"opt\">optional</span>'; const key = k.startsWith('up:') ? 'upload:' + k.slice(3) : k;",
 "const NEEDED = new Set(MODULES.flatMap(m => m.need));\nfunction badge(k){ const key = k.startsWith('up:') ? 'upload:' + k.slice(3) : k; if (!NEEDED.has(key)) return '<span class=\"opt\">optional</span>';")
seg1=rep(seg1,"need:['placeName','town'],fields:['listingUrl','listingText','placeName'","need:['placeName','town'],fields:['listingUrl','listingText','fillBtn','placeName'")
seg1=rep(seg1,"lead:'Your listing link and the basics. Pasting your description helps us write the guide in your words.',","lead:'Paste your listing and we fill in most of the steps for you. You then only check them and approve.',")
seg1=rep(seg1,"  listingText:{t:'area',rows:7,label:'Listing description',opt:true,full:true,ph:'Paste the “About this space” text, house rules and amenities.'},",
"  listingText:{t:'area',rows:8,label:'Your listing text',opt:true,full:true,ph:'Entire home in [town], [country]\\n6 guests · 4 bedrooms · 5 beds\\n…\\nCheck-in after 4:00 PM\\nCheckout before 11:00 AM\\nNo parties or events…',hint:'On your listing page, select everything from the title down to the house rules (including “What this place offers”), copy and paste it here.'},")
seg1=rep(seg1,".loading{padding:40px;text-align:center;color:var(--muted)}",""".loading{padding:40px;text-align:center;color:var(--muted)}
.pill.pre{background:var(--surface);color:var(--sky)}
.meter i.p{background:#8FB3E8}
.legend i.p{background:#8FB3E8}
.sic .pre{width:16px;height:16px;border-radius:50%;background:var(--sky)}
.si.s-pre .sl{color:var(--sky)}
.frm{font-size:11px;font-weight:700;letter-spacing:.04em;padding:2px 7px;border-radius:999px;background:color-mix(in srgb,var(--sky) 15%,transparent);color:var(--sky)}
:root:not([data-theme="light"]) .pill.pre{color:#2c5aa0}""")
views=rep(views,"  if (k === 'privacyNote')","  if (k === 'fillBtn') return `<div class=\"full\" style=\"display:flex;gap:12px;align-items:center;flex-wrap:wrap\"><button class=\"btn sun\" type=\"button\" id=\"fillListing\">Fill in from my listing</button><span class=\"hint\">Fills the steps it can and marks them “Review”. Nothing you typed is replaced.</span></div>`;\n  if (k === 'privacyNote')")
views=rep(views,"  const head = `${esc(q.label)} ${badge(k)}`;","  const head = `${esc(q.label)} ${badge(k)}${A._pre && A._pre[k] && filled(k) ? preMark(k) : ''}`;")
# ---- v2: link-first, everything optional except the listing and the town ----
import re as _re
seg1=_re.sub(r"need:\[[^\]]*\]","need:[]",seg1)
seg1=rep(seg1,"lead:'Paste your listing and we fill in most of the steps for you. You then only check them and approve.',","lead:'Your listing is where everything starts. With the link (or its text) and the town, we write the rest.',")
seg1=rep(seg1,"need:[],fields:['listingUrl'","need:['source','town'],fields:['listingUrl'")
seg1=rep(seg1,"  {id:'taste',group:'area'","""  {id:'nearby',group:'area',title:'Attractions',sub:'Museums, parks, activities',icon:'heart',tc:'var(--clay)',ti:'#fff',sh:'var(--sun)',shape:'circle',sec:'todo',
   lead:'Places guests go to visit or to do something: museums, castles, theme parks, karting, nature. Keep the ones you would send a friend to, and add any we missed. Restaurants and bars go in Eat and drink.',need:[],fields:['swipe','favDo']},
  {id:'taste',group:'area'""")
seg1=seg1.replace('family=Bricolage+Grotesque:opsz,wght@12..96,500;12..96,700;12..96,800&family=Figtree:wght@400;500;600;700','family=Gloock&family=Onest:wght@400;500;600;700')
seg1=rep(seg1,"</style>\n</head>","\n"+open(__import__('os').path.join(__import__('os').path.dirname(__file__),'theme2.css')).read()+"\n</style>\n</head>")
views=rep(views,"  if (k === 'privacyNote')","  if (k === 'swipe') return swipeHTML();\n  if (k === 'privacyNote')")
views=rep(views,"    case 'taste':","    case 'nearby': { const y = Object.values(A.swipes || {}).filter(x => x.d === 'yes').length + placeRows('favDo').length; return y ? `${y} places` : 'Not started'; }\n    case 'taste':")
# ---- v3: loading the listing is its own first step; the place details come right after ----
seg1=rep(seg1,"{id:'listing',group:'basics',title:'Your listing',sub:'Link, name, town',icon:'link',tc:'var(--pine)',sh:'var(--sun)',shape:'circle',",
 "{id:'listing',group:'basics',title:'Load your listing',sub:'We read it for you',icon:'link',tc:'var(--pine)',sh:'var(--sun)',shape:'circle',")
seg1=rep(seg1,"lead:'Your listing is where everything starts. With the link (or its text) and the town, we write the rest.',",
 "lead:'Paste your listing link and press the button. We read the listing: the photos, the rooms, the rules and the times. The next steps arrive already filled in, and you only check them.',")
seg1=rep(seg1,"need:['source','town'],fields:['listingUrl','listingText','fillBtn','placeName','propertyType','town','region','sleeps','bedrooms','bathrooms','beds','hostName','privacyNote']},",
 "need:['source'],fields:['listingUrl','listingText','loadListing']},\n  {id:'place',group:'basics',title:'About the place',sub:'Name, town, size',icon:'tag',tc:'var(--pine)',ti:'#fff',sh:'var(--sky)',shape:'half',\n   lead:'What we found in your listing. Fix anything that is off.',\n   need:['placeName','town'],fields:['placeName','propertyType','town','region','sleeps','bedrooms','bathrooms','beds','privacyNote']},")
seg1=rep(seg1,"  town:{label:'Town or village',ph:'Where the place is'},","  town:{label:'Town or village',ph:'Where the place is'},\n  source:{label:'Your listing link or text'},")
views=rep(views,"  if (k === 'privacyNote')","""  if (k === 'loadListing') return loadListingHTML();
  if (k === 'listingText' && !(START.need === 'text' || v('listingText'))) return '';
  if (k === 'privacyNote')""")
views=rep(views,"    case 'listing': return","    case 'place': return")
views=views.replace("    case 'place': return [v('placeName')","    case 'listing': return A._draftAt ? `Loaded: ${uploads.filter(u => u.remote).length} photos, details filled in` : 'Not loaded yet';\n    case 'place': return [v('placeName')",1)

# sections come right after the place: what you keep here decides which questions follow
_i=seg1.index("  {id:'sections',"); _j=seg1.index("  {id:'photos',")
_blk=seg1[_i:_j]; seg1=seg1[:_i]+seg1[_j:]
_blk=_blk.replace("lead:'Each section you keep adds its own short set of questions to this page. Ticked ones fit your answers so far.'","lead:'Choose what goes into your guide. Each section you keep adds its questions to the steps that follow, and each one you remove takes them away. Ticked ones already fit your listing.'")
_k=seg1.index("  {id:'guide',"); seg1=seg1[:_k]+_blk+seg1[_k:]

# ---- v4: sleeping arrangements, optional ratings and reviews ----
seg1=rep(seg1,"  source:{label:'Your listing link or text'},","""  source:{label:'Your listing link or text'},
  sleeping:{t:'area',rows:4,label:'Sleeping arrangements',opt:true,full:true,ph:'Bedroom 1: double bed\\nBedroom 2: two single beds\\nLiving room: sofa bed',hint:'One line per bedroom, as your listing says. Guests see it on the house page.'},
  welcome:{t:'area',rows:5,label:'About the house',opt:true,full:true,hint:'Guests read this on the house page.'},
  ratingAvg:{t:'number',label:'Your rating',ph:'4.9',opt:true,hint:'Out of 5, as shown on your listing.'},
  ratingCount:{t:'number',label:'Number of reviews',ph:'89',opt:true},
  reviewQuotes:{t:'area',rows:5,label:'Reviews you would like to show',opt:true,full:true,ph:'Lovely house, we did not want to leave. - Marie\\nPerfect for a family weekend. - Jordi',hint:'Up to three short reviews, one per line, with the first name after a dash. Only add reviews you are happy to share.'},
  reviewsNote:{label:'Ratings and reviews'},""")
seg1=rep(seg1,"'beds','privacyNote']}","'beds','sleeping','welcome','privacyNote']}")
seg1=rep(seg1,"  {id:'map',name:'Map'","  {id:'reviews',name:'Ratings and reviews',d:'Your listing rating and latest reviews, shown as they are.',built:true,on:()=>false},\n  {id:'map',name:'Map'")
seg1=rep(seg1,"  {id:'taste',group:'area'","""  {id:'reviews',group:'area',title:'Ratings and reviews',sub:'Optional',icon:'heart',tc:'var(--sun)',ti:'#1b1407',sh:'var(--pine)',shape:'half',sec:'reviews',
   lead:'Show your listing rating and reviews on the house page, as they are on your listing. We read them from your listing, you do not pick or type anything.',need:[],fields:['ratingAvg','ratingCount','reviewsNote']},
  {id:'taste',group:'area'""")
views=rep(views,"  if (k === 'privacyNote')","  if (k === 'reviewsNote') return `<div class=\"note full\"><div>Guests see your rating and your latest reviews as they are on your listing, with a link to read the rest. We do not choose or edit them.</div></div>`;\n  if (k === 'privacyNote')")

# ---- v5: photos show their image, room names match the tiles, start over ----
views=rep(views,"${/^image\\//.test(u.type) || u.dataUrl ?","${/^image\\//.test(u.type) || u.dataUrl || u.remote ?")
# ---- the maker's languages (i18n.js, i18n/ui.json): the table checked, French spaces added, first thing in the script ----
import json as _json
_D=__import__('os').path.dirname(__file__)
_T=_json.load(open(__import__('os').path.join(_D,'i18n','ui.json'),encoding='utf-8'))
_NB,_NN=' ',' '
def _typo(s,l):
    s=_re.sub(r'(\d)[  ](km|m|cm|mm|min|h|kg|g|%|€|°C|°)(?=$|[\s.,;:!?)\]»”“])',r'\1'+_NB+r'\2',s)
    if l=='fr':
        s=_re.sub(r'[   ]*([?!;]+)(?=$|[\s)»”.,<])',_NN+r'\1',s)
        s=_re.sub(r'[   ]*:(?=$|\s)',_NB+':',s)
        s=_re.sub(r'«[   ]*','«'+_NB,s); s=_re.sub(r'[   ]*»',_NB+'»',s)
    return s
_bad=[]; _out={_s:{'ca':_s,'es':_s,'fr':_s} for _s in _T.get('_keep',[])}   # names that stay as they are in every language
for _k,_e in _T.items():
    if _k.startswith('_'): continue
    _ph=sorted(_re.findall(r'\{\w+\}',_k)); _o={}
    for _l in ('ca','es','fr'):
        _s=(_e or {}).get(_l)
        if not _s: _bad.append(f'{_l} missing: {_k}'); continue
        if '—' in _s or '– ' in _s: _bad.append(f'{_l} dash: {_s}')
        if sorted(_re.findall(r'\{\w+\}',_s))!=_ph: _bad.append(f'{_l} gaps differ: {_k} / {_s}')
        _o[_l]=_typo(_s,_l)
    _out[_k]=_o
if _bad: raise SystemExit('i18n/ui.json:\n  '+'\n  '.join(_bad[:40])+(f'\n  … {len(_bad)-40} more' if len(_bad)>40 else ''))
# The language the maker's own pages open in: the guide's own rule (engine/src/lang-pick.js and its table lang-table.js, made
# from Unicode CLDR), pasted in a scope of its own, one object out: LANGPICK. Never a second copy of the rule.
_ES2=__import__('os').path.join(_D,'..','..','engine','src')
_lt=open(__import__('os').path.join(_ES2,'lang-table.js'),encoding='utf-8').read()
_lp=open(__import__('os').path.join(_ES2,'lang-pick.js'),encoding='utf-8').read()
_limp="import { LANG_TABLE } from './lang-table.js';\n"
assert _limp in _lp and 'export function pickLang(' in _lp,'engine/src/lang-pick.js: its import or pickLang not found'
assert 'export const LANG_TABLE = ' in _lt and not __import__('re').search(r'(?m)^import ',_lt),'engine/src/lang-table.js: not the shape the maker pastes'
assert not __import__('re').search(r'(?m)^import ',_lp.replace(_limp,'')),'engine/src/lang-pick.js: an import the maker does not paste'
_LANGPICK='const LANGPICK = (() => {\n'+__import__('re').sub(r'(?m)^export ','',_lt)+__import__('re').sub(r'(?m)^export ','',_lp.replace(_limp,''))+'\nreturn { pickLang };\n})();\n'
_i18n=open(__import__('os').path.join(_D,'i18n.js'),encoding='utf-8').read().replace('__UI_TABLE__',_json.dumps(_out,ensure_ascii=False,separators=(',',':')))
_i18n=_LANGPICK+_i18n
seg1=rep(seg1,"(() => {\n'use strict';\n","(() => {\n'use strict';\n"+_i18n+"\n")
forms=open(__import__('os').path.join(__import__('os').path.dirname(__file__),'forms.html')).read()
html=seg1+'\n'+views+'\n'+runtime+'\n})();\n</script>\n'+forms+'</body>\n</html>\n'
import subprocess,datetime
try: _h=subprocess.run(['git','rev-parse','--short','HEAD'],capture_output=True,text=True,cwd=__import__('os').path.dirname(__file__)).stdout.strip()
except Exception: _h=''
from zoneinfo import ZoneInfo
_stamp=datetime.datetime.now(ZoneInfo('Europe/Madrid')).strftime('%d %b %Y, %H:%M')+' (Madrid time'+(', after commit '+_h if _h else '')+')'
html=html.replace('__BUILD__',_stamp)
open(__import__('os').path.join(__import__('os').path.dirname(__file__),'index.html'),'w').write(html)
