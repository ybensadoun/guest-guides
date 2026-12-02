// Which addresses of hellohouse.guide are a guide's (2 Dec 2026, Yohann: guides at /<slug>, no more /g/<slug>): the one rule,
// with the one list of reserved names, for everything that has to tell a guide from the maker's own pages.
//   - the service worker (g-sw.js) reads it with importScripts('/guide-path.js'): it is served from this folder as it is;
//   - the link-preview edge function (netlify/edge-functions/guide-preview.js) and the tests import it for its effect;
//   - the database keeps a copy of RESERVED in worker/slug-reserved.sql (slug_reserved and a check on guides.slug);
//     worker/test/guide-path.test.mjs fails when the two lists differ.
// It is a plain script, no import or export, so the same file works in all three: it sets globalThis.GUIDE_PATH.
// Never a second copy of the rule or the list; a new page of the maker at /<name> adds its name here (and to the SQL).
(function (g) {
  // Every name the maker uses at the top of the site, or may plausibly use one day, lowercase and slug-shaped. A guide can
  // never take one (the maker's picker asks slug_check, the database refuses it), so /<name> is never a guide's.
  const RESERVED = [
    // the site's own folders and files today
    'api', 'g', 'g-app', 'g-sw', 'guide-path', 'index', 'modules', 'netlify', 'privacy', 'unsubscribe', 'countries', 'stations-es', 'towns-es', 'src',
    // web conventions
    'favicon', 'robots', 'sitemap', 'manifest', 'well-known', 'sw', 'service-worker', 'apple-touch-icon', 'humans', 'security', 'ads',
    'assets', 'static', 'public', 'files', 'uploads', 'media', 'icons', 'img', 'images', 'fonts', 'css', 'js', 'vendor', 'cdn', 'www',
    // accounts
    'account', 'accounts', 'auth', 'login', 'logout', 'signin', 'signout', 'sign-in', 'sign-out', 'signup', 'sign-up', 'register',
    'password', 'reset', 'verify', 'callback', 'oauth', 'me', 'my', 'user', 'users', 'profile', 'settings', 'admin', 'dashboard',
    // the maker and the product
    'app', 'apps', 'start', 'new', 'edit', 'editor', 'builder', 'build', 'preview', 'draft', 'drafts', 'publish', 'thanks', 'welcome',
    'onboarding', 'feedback', 'guide', 'guides', 'house', 'houses', 'home', 'hello', 'hellohouse', 'porta', 'demo', 'demos', 'example',
    'examples', 'showcase', 'test', 'tests', 'sample', 'samples', 'qr', 'share', 'invite', 'map', 'maps', 'search', 'offline', 'error',
    // the company's pages
    'about', 'help', 'support', 'contact', 'docs', 'faq', 'terms', 'legal', 'cookies', 'gdpr', 'imprint', 'pricing', 'plans', 'billing',
    'checkout', 'pay', 'payment', 'blog', 'news', 'press', 'jobs', 'careers', 'team', 'partners', 'hosts', 'status', 'email', 'mail',
    'webhook', 'webhooks'
  ];
  const SET = new Set(RESERVED);
  const SHAPE = /^[a-z0-9]+(-[a-z0-9]+)*$/;   // the database's slug rule: lowercase words joined by single dashes, 3 to 40 characters
  const isSlug = s => typeof s === 'string' && s.length >= 3 && s.length <= 40 && SHAPE.test(s) && !SET.has(s);
  const part = x => { try { return decodeURIComponent(x).toLowerCase(); } catch (e) { return ''; } };
  // The guide a path is the address of: '/<slug>' or '/<slug>/', else ''. Nothing with a dot or a second segment, never a
  // reserved name. The old address /g/<slug> is not one: Netlify forwards it (onboarding-site/netlify.toml).
  function slugOf(pathname) { const m = /^\/([^/]+)\/?$/.exec(String(pathname || '')); const s = m ? part(m[1]) : ''; return isSlug(s) ? s : ''; }
  // A guide's page as a guest opens it: this site, a guide's address, not the maker's phone (?embed keeps nothing).
  function isGuidePage(url, origin) {
    let u; try { u = new URL(url, origin); } catch (e) { return false; }
    return u.origin === origin && !u.searchParams.has('embed') && !!slugOf(u.pathname);
  }
  g.GUIDE_PATH = Object.freeze({ RESERVED: Object.freeze(RESERVED.slice()), isSlug, slugOf, isGuidePage });
})(globalThis);
