-- The names a guide can never take, in the database (2 Dec 2026: guides at hellohouse.guide/<slug>, no more /g/<slug>, so
-- every name the maker uses at the top of the site must stay out of the guides' hands). Not applied yet: written for the
-- main conversation to apply as one migration (slug_reserved_list).
-- The list is a copy of RESERVED in onboarding-site/guide-path.js, the only list the code reads (the service worker, the
-- link-preview edge function); worker/test/guide-path.test.mjs fails when the two differ. Change both together.
-- 1. slug_reserved(text): the full list. Asked by slug_check (the maker's address picker) as before. It keeps the name of its
--    parameter, whatever it is today (CREATE OR REPLACE may not rename one), hence the block.
-- 2. A check on guides.slug: no row can take a reserved name, whoever writes it (the maker, the worker, guide:push, by hand).
--    No existing slug is reserved (2 Dec 2026: ca-la-kimberly, ca-la-kimberly-pool-house, ca-la-kimberly-pool-house-2,
--    ca-la-kimberly-pool-house-can-gordei, country-villa, home-in-tordera, querol, spanish-villa, the-green-lodge), so it is
--    validated at once; a NULL slug (a house without an address yet) passes.

do $do$
declare arg text;
begin
  select coalesce((p.proargnames)[1], 's') into arg
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'slug_reserved' and p.pronargs = 1 and p.proargtypes[0] = 'text'::regtype;
  arg := coalesce(arg, 's');
  execute format($f$
    create or replace function public.slug_reserved(%1$I text) returns boolean
    language sql immutable set search_path = '' as $b$
      select lower(%1$I) = any (array[
        -- reserved:start
    'about', 'account', 'accounts', 'admin', 'ads', 'api', 'app', 'apple-touch-icon', 'apps', 'assets', 'auth',
    'billing', 'blog', 'build', 'builder', 'callback', 'careers', 'cdn', 'checkout', 'contact', 'cookies', 'countries',
    'css', 'dashboard', 'demo', 'demos', 'docs', 'draft', 'drafts', 'edit', 'editor', 'email', 'error', 'example',
    'examples', 'faq', 'favicon', 'feedback', 'files', 'fonts', 'g', 'g-app', 'g-sw', 'gdpr', 'guide', 'guide-path',
    'guides', 'hello', 'hellohouse', 'help', 'home', 'hosts', 'house', 'houses', 'humans', 'icons', 'images', 'img',
    'imprint', 'index', 'invite', 'jobs', 'js', 'legal', 'login', 'logout', 'mail', 'manifest', 'map', 'maps', 'me',
    'media', 'modules', 'my', 'netlify', 'new', 'news', 'oauth', 'offline', 'onboarding', 'partners', 'password',
    'pay', 'payment', 'plans', 'porta', 'press', 'preview', 'pricing', 'privacy', 'profile', 'public', 'publish', 'qr',
    'register', 'reset', 'robots', 'sample', 'samples', 'search', 'security', 'service-worker', 'settings', 'share',
    'showcase', 'sign-in', 'sign-out', 'sign-up', 'signin', 'signout', 'signup', 'sitemap', 'src', 'start', 'static',
    'stations-es', 'status', 'support', 'sw', 'team', 'terms', 'test', 'tests', 'thanks', 'towns-es', 'unsubscribe',
    'uploads', 'user', 'users', 'vendor', 'verify', 'webhook', 'webhooks', 'welcome', 'well-known', 'www'
        -- reserved:end
      ]::text[]);
    $b$;
  $f$, arg);
end
$do$;

alter table public.guides drop constraint if exists guides_slug_not_reserved;
alter table public.guides add constraint guides_slug_not_reserved check (slug is null or not public.slug_reserved(slug)) not valid;
alter table public.guides validate constraint guides_slug_not_reserved;
