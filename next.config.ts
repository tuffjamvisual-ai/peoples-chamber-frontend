import type { NextConfig } from "next";
import { departments } from "./lib/departments";
import { DEPARTMENT_SLUGS } from "./lib/url-gone";

// proxy.ts answers 410 for a /departments/<slug> that is not a department (lib/url-gone.ts keeps its own short list so
// the proxy does not load every department's data): the build stops if the two lists ever differ.
{
  const real = departments.map((d) => d.slug).sort().join(",");
  const listed = [...DEPARTMENT_SLUGS].sort().join(",");
  if (real !== listed) throw new Error(`lib/url-gone.ts DEPARTMENT_SLUGS differs from lib/departments: ${listed} vs ${real}`);
}

// Optional: opt-in bundle analyzer. Enable with:
//   npm install -D @next/bundle-analyzer
//   ANALYZE=true npm run build
// Reports open as static HTML under .next/analyze/. Falls back to a
// passthrough when the dep isn't installed, so this config compiles
// cleanly on a fresh checkout.
async function withAnalyzerIfEnabled(cfg: NextConfig): Promise<NextConfig> {
  if (process.env.ANALYZE !== 'true') return cfg;
  try {
    // @ts-ignore — optional dep, not installed by default
    const mod = (await import('@next/bundle-analyzer')) as unknown as {
      default: (opts: { enabled: boolean }) => (c: NextConfig) => NextConfig;
    };
    return mod.default({ enabled: true })(cfg);
  } catch {
    console.warn('[next.config] ANALYZE=true but @next/bundle-analyzer not installed — skipping');
    return cfg;
  }
}

// "Leeds City Council" -> "leeds-city-council" (the old /departments/ slug form).
function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// Councils used to live at /departments/[slug] before moving to
// /councils/[slug]. The old URLs (slugified council name, e.g.
// "leeds-city-council", and the short slug "leeds") are still indexed by
// Google and now 404. Build a permanent (308) redirect map to their new
// /councils/ home at build time from the councils table. Real central-gov
// department slugs never collide with council names, so legitimate
// /departments pages are unaffected. Falls back to no redirects if the DB
// is unreachable at build (e.g. offline CI) so the build still succeeds.
async function councilRedirects() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return [];
  try {
    const res = await fetch(`${url}/rest/v1/councils?select=slug,name`, {
      headers: { apikey: key, authorization: `Bearer ${key}` },
    });
    if (!res.ok) {
      console.warn(`[next.config] councilRedirects: councils fetch ${res.status} — skipping`);
      return [];
    }
    const rows = (await res.json()) as { slug: string; name: string }[];
    const seen = new Set<string>();
    const out: { source: string; destination: string; permanent: boolean }[] = [];
    for (const c of rows) {
      if (!c.slug) continue;
      for (const src of new Set([slugifyName(c.name), c.slug])) {
        if (!src || seen.has(src)) continue;
        seen.add(src);
        out.push({ source: `/departments/${src}`, destination: `/councils/${c.slug}`, permanent: true });
      }
    }
    return out;
  } catch (err) {
    console.warn('[next.config] councilRedirects failed — skipping:', (err as Error).message);
    return [];
  }
}

// Public bodies that are agencies, not departments (owner's approval, 24 Oct 2026): old /departments/<slug> addresses
// for them 404'd. 301 each to /agencies/<slug>, but only where agency_cache holds that slug (so the agency page has
// something to show) and no department uses it. Built at build time from agency_cache, like the council map above;
// added after the council redirects so those keep their place. No redirects if the DB is unreachable at build.
async function agencyRedirects() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return [];
  try {
    const res = await fetch(`${url}/rest/v1/agency_cache?select=slug`, {
      headers: { apikey: key, authorization: `Bearer ${key}` },
    });
    if (!res.ok) {
      console.warn(`[next.config] agencyRedirects: agency_cache fetch ${res.status} — skipping`);
      return [];
    }
    const rows = (await res.json()) as { slug: string | null }[];
    const deptSlugs = new Set(departments.map((d) => d.slug));
    const slugs = [...new Set(rows.map((r) => r.slug).filter((s): s is string => !!s && /^[a-z0-9-]+$/.test(s) && !deptSlugs.has(s)))];
    // A few alternation patterns rather than one redirect per agency: 230 separate entries would take the redirect
    // count past the 1,000 at which Next.js warns of slower routing. Each pattern is kept under 3,500 characters.
    const groups: string[][] = [[]];
    for (const s of slugs) {
      const g = groups[groups.length - 1];
      if (g.length && g.join('|').length + s.length + 1 > 3500) groups.push([s]);
      else g.push(s);
    }
    return groups.filter((g) => g.length).map((g) => ({ source: `/departments/:slug(${g.join('|')})`, destination: '/agencies/:slug', statusCode: 301 as const }));
  } catch (err) {
    console.warn('[next.config] agencyRedirects failed — skipping:', (err as Error).message);
    return [];
  }
}

// Query keys that make a list address a page 2+, search or filter variant (T1-PAGENOINDEX): every key the list pages
// read from their address (15 Nov 2026), page only from 2.
const LIST_VARIANT_KEYS = ['page', 'dpage', 'before', 'q', 'k', 'words', 'at', 'date', 'from', 'to', 'year', 'section',
  'department', 'procedure', 'flag', 'has', 'party', 'type', 'view', 'vp', 'vq', 'name', 'pm', 'member', 'constituency',
  'role', 'who', 'state', 'status', 'show', 'sort', 'uin', 'debated', 'responded', 'prayer'];

// ENTRY 487: the long tail routes held by Vercel's CDN instead of saved copies (see headers() below), each with the cache
// tags of the tables its pages show (owner decision 21 Nov 2026 19:58, option A: clear after each sync). A sync that really
// changes a table calls refreshTables() (lib/source-tags.ts), whose revalidateTag(tag, 'max') Vercel turns into a CDN
// purge of every response carrying that tag (vercel.com/docs/caching/cdn-cache/purge: 'next/cache on Next.js 16 and
// later'), so a changed page, or a new record's 'not found', is refreshed on its next visits. 'long-tail' purges them all.
const LONG_TAIL_CDN: [string, string[]][] = [
  ['/questions/:id((?!search$|department$)[^/]+)', ['table:parliament_written_questions']],
  ['/debates/:guid((?!search$|filter$)[^/]+)', ['table:debates', 'table:hansard_debates']],
  ['/divisions/:slug((?!page$|year$)[^/]+)', ['table:commons_divisions_fts', 'table:commons_division_totals', 'table:mp_division_votes']],
  ['/contracts/:ocid', ['table:contract_notices', 'table:government_contracts']],
  ['/donors/:slug', ['political-donations']],
  ['/edms/:id((?!search$|filter$)[^/]+)', ['table:early_day_motions', 'table:early_day_motion_signatures', 'edms-list']],
  ['/mps/:id/votes-from-hansard/:year', ['historic-archive', 'table:mps']],
  ['/bills/:id((?!search$|sessions$|page$)[^/]+)', ['table:bill']],
  ['/organisations/:slug((?!search$|filter$)[^/]+)', ['table:organisation_index', 'table:contract_notices']],
  ['/news/:slug', ['table:press_releases']],
  ['/pmqs/filter/:path*', ['pmqs']],
  ['/edms/filter/:path*', ['table:early_day_motions', 'table:early_day_motion_signatures', 'edms-list']],
];

// ENTRY 1046 C1 (owner approved 22:44, 4 Dec 2026): the API routes the browser calls on R2-served pages keep no saved
// copy on Vercel (each is 'force-dynamic', so no ISR write). Vercel's CDN holds each response instead for the period its
// old revalidate gave, then serves it stale for the same again while it fetches a fresh one (headers() below). The CDN
// keys on the full address, query included. Tag 'api-cdn' purges them all (revalidateTag('api-cdn', 'max')).
// ENTRY 1084 C6 (owner, 5 Dec 2026 12:51): the share images keep no saved copy on Vercel either (each route is 'force-dynamic');
// the CDN holds each one for the same period the Worker keeps it at Cloudflare (optd pages.mjs OG_HOLD, ENTRY T3-6). The address carries ?v=
// (the piece's update time), so a changed piece gets a new image address. Tag 'og-cdn' purges them all.
const OG_CDN: [string, number][] = [
  ['/opengraph-image', 86400],
  ['/this-week/opengraph-image', 600],
  ['/editorials/:slug/opengraph-image', 86400],
  ['/briefings/:slug/opengraph-image', 86400],
  ['/councils/:slug/opengraph-image', 604800],
  ['/council-areas/lowest-scores/opengraph-image', 604800],
  ['/organisations/:slug/opengraph-image', 86400],
  ['/bills/:id/opengraph-image', 604800],
];
const API_CDN: [string, number][] = [
  ['/api/mps/:id/expenses', 3600],
  ['/api/mps/:id/donations', 21600],
  ['/api/mps/:id/petitions', 86400],
  ['/api/mps/:id/votes', 3600],
  ['/api/mps/:id/questions', 3600],
  ['/api/lords/:id/questions', 3600],
  ['/api/mp-interests', 3600],
  ['/api/person', 3600],
  ['/api/department-context', 3600],
  ['/api/govuk-dept', 3600],
  ['/api/govuk-agency', 3600],
  ['/api/major-projects/:key', 86400],
  ['/api/recommendations/:session/:report/:rec', 86400],
];

const nextConfig: NextConfig = {
  // The recommendations tracker's switch (lib/feature-flags.ts), set at build time so the server and the browser (the
  // menu's current section in HeaderNav) read the same value. Not a secret; a change needs a new deploy.
  // CRON_BUILD_TIME (T1-DF (c)): when this build started; lib/cron-since.ts counts a cron schedule not yet recorded from it.
  env: { RECOMMENDATIONS_PUBLIC: process.env.RECOMMENDATIONS_PUBLIC ?? '', CRON_BUILD_TIME: new Date().toISOString() },
  // Build reliability (owner's approval, 21 Oct 2026): two prerender workers instead of one per CPU, so the build does
  // not overload the database (reads queued for over 5 s and timed out at the 3 s limit).
  experimental: { cpus: 2 },
  // Meaning search (Cowork ENTRY 390 GO, owner approved 20 Nov 2026): /api/meaning-search runs the gte-small model kept in
  // models/ (read from its files at run time, so the tracer cannot see it: listed here). Its runtime, onnxruntime-node,
  // ships binaries for every platform (about 154 MB); Vercel runs linux x64 only, so the others are left out (about
  // 46 MB kept); likewise sharp's other builds (transformers.js imports sharp at load, so its linux x64 build stays).
  // Function about 143 MB of Vercel's 250 MB (Claude outputs/audit/meaning-390). .npmrc keeps the CUDA libraries out.
  // transformers.js loads onnxruntime-node with createRequire (requireFromHere('onnxruntime-node')), which the tracer
  // cannot follow: live on 20 Nov 2026 the function failed with "Cannot find module 'onnxruntime-node'". So its run time
  // files are listed: package.json, dist (index.js, backend, binding, version) and the linux x64 binary with its library
  // (onnxruntime_binding.node, libonnxruntime.so.1; about 44 MB). Its install script and other platforms stay out.
  outputFileTracingIncludes: {
    '/api/meaning-search': [
      './models/Supabase/gte-small/**/*',
      './node_modules/onnxruntime-node/package.json',
      './node_modules/onnxruntime-node/dist/**/*',
      './node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**/*',
      './node_modules/onnxruntime-common/**/*',
    ],
    // ENTRY 1432 (T2 review 18 Dec 2026): quick read pages read their approved text file with fs (lib/quick-reads.ts). The
    // page is built at deploy, but a tag refresh of its article can make Vercel render it again at run time; without
    // the files in the function that render would find no file and answer 404.
    '/quick/[slug]': ['./content/quick/**/*'],
  },
  outputFileTracingExcludes: {
    '/api/meaning-search': [
      './node_modules/onnxruntime-node/bin/napi-v6/darwin/**/*',
      './node_modules/onnxruntime-node/bin/napi-v6/win32/**/*',
      './node_modules/onnxruntime-node/bin/napi-v6/linux/arm64/**/*',
      './node_modules/@img/sharp-*darwin*/**/*',
      './node_modules/@img/sharp-*win32*/**/*',
      './node_modules/@img/sharp-*linuxmusl*/**/*',
      './node_modules/@img/sharp-*arm*/**/*',
      './node_modules/@img/sharp-wasm32/**/*',
    ],
  },
  async redirects() {
    // Editorials moved from descriptive slugs to opaque random slugs.
    // Keep the old indexed URLs alive with permanent (308) redirects.
    const editorialRedirects = [
      {
        source: '/editorials/biggest-westminster-scandals-among-serving-mps-2026',
        destination: '/editorials/kxlkhj1jgj',
        permanent: true,
      },
    ];
    // Briefings moved out of /editorials into their own /briefings section.
    // 301 the three pieces so existing links and search results don't break.
    const briefingRedirects = [
      { source: '/editorials/k3p9w7nx2d', destination: '/briefings/k3p9w7nx2d', statusCode: 301 as const },
      { source: '/editorials/w7q2m9rk5t', destination: '/briefings/w7q2m9rk5t', statusCode: 301 as const },
      { source: '/editorials/r4n8k2wq7m', destination: '/briefings/r4n8k2wq7m', statusCode: 301 as const },
    ];
    // An address Search Console reported as Not found (16 Oct 2026): an old donor-page link that
    // treated a council as a department. (Since 28 Oct 2026 a peer's /mps/<id> goes to their
    // Parliament page from the MP page itself, lib/former-mps.ts, and a debate Hansard no longer
    // holds goes to its sitting day on Hansard from the debate page.)
    const notFoundRedirects = [
      { source: '/departments/london-borough-of-enfield', destination: '/councils/enfield', statusCode: 301 as const },
      // Search Console 404 review (2 Nov 2026): two contract buyers linked as departments that do have a page. These
      // run before the proxy, so they win over its 410 for a /departments/<slug> that is not a department.
      // /donations has no index page (ENTRY 135 L1, owner approved 15 Nov 2026): the donors index is /donors.
      { source: '/donations', destination: '/donors', permanent: true },
      // Straight to the page /organisations/uk-biobank names as canonical, so no chain (owner approved 25 Nov 2026, ENTRY 649 (3)).
      { source: '/departments/uk-biobank-limited', destination: '/lobbying/uk-biobank', permanent: true },
      // The science department was disbanded in July 2026 and its science and innovation work moved to the Department for Business,
      // Innovation, Science and Trade, whose page this is (GOV.UK; owner approved 25 Nov 2026, ENTRY 649 (1)).
      { source: '/departments/science-tech', destination: '/departments/business-trade', permanent: true },
      // Search Console 404s and duplicates (owner 'so lets sort google out', 4 Dec 2026, Cowork ENTRY 1050 (B); audit/1048/FINDINGS.md):
      // Sellafield is a contract buyer, not a department; its organisation page is /lobbying/sellafield.
      { source: '/departments/sellafield-limited', destination: '/lobbying/sellafield', statusCode: 301 as const },
      // MP pages linked this from a secretariat name with a curly apostrophe (fixed in MagazineProfileSections.tsx).
      { source: '/secretariats/the-showmen-s-guild-of-great-britain', destination: '/secretariats/the-showmens-guild-of-great-britain', statusCode: 301 as const },
      // One organisation written three ways in the APPG register: the short form goes to the long one (T2, 4 Dec).
      { source: '/secretariats/caabu', destination: '/secretariats/council-for-arab-british-understanding-caabu', statusCode: 301 as const },
      // Party accounting units renamed in the Electoral Commission data between the 14 and 19 Dec 2026 copies (Cowork ENTRY 1442b):
      // each old unit page goes to the page that now holds all of its donations, matched by donation id (audit/1442b/map-1442b.json).
      // reading-central-conservative and sherwood-forest-conservative were one party's part of a shared unit name; the name is now
      // one party's only. kingston-upon-hull-east is not here: it has no kept donation left, so it stays a 404.
      { source: '/donations/constituencies/blaydon-and-consett', destination: '/donations/constituencies/blaydon-and-consett-clp', permanent: true },
      { source: '/donations/constituencies/brent-east', destination: '/donations/constituencies/brent-east-clp', permanent: true },
      { source: '/donations/constituencies/brent-west', destination: '/donations/constituencies/brent-west-clp', permanent: true },
      { source: '/donations/constituencies/bristol-north-east', destination: '/donations/constituencies/bristol-north-east-clp', permanent: true },
      { source: '/donations/constituencies/chester-north-and-neston', destination: '/donations/constituencies/chester-north-and-neston-clp', permanent: true },
      { source: '/donations/constituencies/ellesmere-port-and-bromborough', destination: '/donations/constituencies/ellesmere-port-and-bromborough-clp', permanent: true },
      { source: '/donations/constituencies/gateshead-central-and-whickham', destination: '/donations/constituencies/gateshead-central-and-whickham-clp', permanent: true },
      { source: '/donations/constituencies/hove-and-portslade', destination: '/donations/constituencies/hove-and-portslade-clp', permanent: true },
      { source: '/donations/constituencies/isle-of-wight-east', destination: '/donations/constituencies/isle-of-wight-east-clp', permanent: true },
      { source: '/donations/constituencies/leeds-central-and-headingley', destination: '/donations/constituencies/leeds-central-and-headingley-clp', permanent: true },
      { source: '/donations/constituencies/lewisham-north', destination: '/donations/constituencies/lewisham-north-clp', permanent: true },
      { source: '/donations/constituencies/luton-south-and-south-bedfordshire', destination: '/donations/constituencies/luton-south-and-south-bedfordshire-clp', permanent: true },
      { source: '/donations/constituencies/manchester-rusholme', destination: '/donations/constituencies/manchester-rusholme-clp', permanent: true },
      { source: '/donations/constituencies/merthyr-tydfil-and-aberdare', destination: '/donations/constituencies/merthyr-tydfil-and-aberdare-clp', permanent: true },
      { source: '/donations/constituencies/mid-leicestershire', destination: '/donations/constituencies/mid-leicestershire-clp', permanent: true },
      { source: '/donations/constituencies/middlesbrough-and-thornaby-east', destination: '/donations/constituencies/middlesbrough-and-thornaby-east-clp', permanent: true },
      { source: '/donations/constituencies/neath-and-swansea-east', destination: '/donations/constituencies/neath-and-swansea-east-clp', permanent: true },
      { source: '/donations/constituencies/newport-west-and-islwyn', destination: '/donations/constituencies/newport-west-and-islwyn-clp', permanent: true },
      { source: '/donations/constituencies/nottingham-north-and-kimberley', destination: '/donations/constituencies/nottingham-north-and-kimberley-clp', permanent: true },
      { source: '/donations/constituencies/reading-central-conservative', destination: '/donations/constituencies/reading-central', permanent: true },
      { source: '/donations/constituencies/rhondda-and-ogmore', destination: '/donations/constituencies/rhondda-and-ogmore-clp', permanent: true },
      { source: '/donations/constituencies/sherwood-forest-conservative', destination: '/donations/constituencies/sherwood-forest', permanent: true },
      { source: '/donations/constituencies/solihull-west-and-shirley', destination: '/donations/constituencies/solihull-west-and-shirley-clp', permanent: true },
      { source: '/donations/constituencies/streatham-and-croydon-north', destination: '/donations/constituencies/streatham-and-croydon-north-clp', permanent: true },
      { source: '/donations/constituencies/vauxhall-and-camberwell-green', destination: '/donations/constituencies/vauxhall-and-camberwell-green-clp', permanent: true },
      { source: '/donations/constituencies/worsley-and-eccles', destination: '/donations/constituencies/worsley-and-eccles-clp', permanent: true },
      { source: '/departments/secretary-of-state-for-health-and-social-care-acting-as-part-of-the-crown-through-uk-health-security-agency', destination: '/agencies/uk-health-security-agency', permanent: true },
    ];
    // /bills?page=N moved to /bills/page/N so every page is cached (owner's approval, 21 Oct 2026).
    // The F04 batch 2 moves of /questions/department/<slug>?before= and /newsletter?status= are in proxy.ts (lib/list-path.ts
    // queryMove), which drops the moved key; a redirect here would pass the whole query on.
    const billsPageRedirects = [
      // Not a search's pages (/bills?q=...&page=N, BS1): those stay at /bills and are served by /bills/search.
      { source: '/bills', has: [{ type: 'query' as const, key: 'page', value: '(?<p>[0-9]{1,4})' }], missing: [{ type: 'query' as const, key: 'q' }], destination: '/bills/page/:p', permanent: true },
    ];
    // Investigations and Briefings merged into Reports (owner's approval, 23 Oct 2026): the two list pages move to
    // /reports (the query string, ?page= included, is passed through). Article and /sources addresses are unchanged.
    const reportsRedirects = [
      { source: '/editorials', destination: '/reports', statusCode: 301 as const },
      { source: '/briefings', destination: '/reports', statusCode: 301 as const },
      // The old section pages (Cowork ENTRY 502, 22 Nov 2026): the menu's new headings took their place; their links stay.
      { source: '/sections/local', destination: '/sections/your-area', statusCode: 301 as const },
      { source: '/sections/accountability', destination: '/sections/money-and-influence', statusCode: 301 as const },
      { source: '/sections/vote', destination: '/sections/parties', statusCode: 301 as const },
    ];
    // The two Reform crypto bill reports merged (owner's approval, 24 Oct 2026): the older one, hb9k2xq7mw, and its
    // sources page 301 to q7m3k9xw2r.
    const mergedReportRedirects = [
      { source: '/editorials/hb9k2xq7mw', destination: '/editorials/q7m3k9xw2r', statusCode: 301 as const },
      { source: '/editorials/hb9k2xq7mw/sources', destination: '/editorials/q7m3k9xw2r/sources', statusCode: 301 as const },
    ];
    // MPs, Parties and Departments became groups of Parliament in the menu (owner's decision, 25 Oct 2026, report 62):
    // their section pages go permanently (308) to the matching group on the Parliament section page.
    const sectionRedirects = [
      { source: '/sections/mps', destination: '/sections/parliament#members', permanent: true }, // ENTRY 502: the Members group
      // /sections/parties is a section page again (Cowork ENTRY 502), so its old redirect to Parliament is gone.
      { source: '/sections/departments', destination: '/sections/government', permanent: true }, // ENTRY 502: Departments are under Government
    ];
    // Organisations merged into their lobbying registry page once the registry recorded their Companies House number
    // (owner, 27 Oct 2026, numbers checked on Companies House): the company page, and its record lists, go to the
    // registry page.
    const mergedOrganisations: [string, string][] = [
      ['barnardos-00061625', 'barnardos'],
      ['local-government-association-11177145', 'local-government-association'],
      ['race-equality-foundation-03121679', 'race-equality-foundation'],
      ['refuge-01412276', 'refuge'],
      ['safelives-05203237', 'safelives'],
      ['suzy-lamplugh-trust-02417823', 'suzy-lamplugh-trust'],
      // Numbers a buyer published without their Companies House prefix (owner's yes, 7 Nov 2026; the supplier ids are
      // corrected in lib/contract-notices.ts and the database): 303675 and 209907 are Deloitte LLP, OC303675; 390210 is
      // Sureserve Energy Services UK Limited, SC390210.
      ['deloitte-llp-00303675', 'deloitte-llp'],
      ['deloitte-llp-00209907', 'deloitte-llp'],
      ['sureserve-energy-services-uk', 'sureserve-energy-services-uk-limited'],
    ];
    const organisationRedirects = mergedOrganisations.flatMap(([from, to]) => [
      { source: `/organisations/${from}`, destination: `/organisations/${to}`, permanent: true },
      { source: `/organisations/${from}/:dataset(donations|contracts|grants)`, destination: `/organisations/${to}/:dataset`, permanent: true },
      { source: `/organisations/${from}/opengraph-image`, destination: `/organisations/${to}/opengraph-image`, permanent: true },
    ]);
    // The internal address of /recommendations (AB1) is never a page of its own: it redirects to the public address.
    const recommendationsRedirects = [{ source: '/recommendations/list/:view', destination: '/recommendations', permanent: true }];
    return [...recommendationsRedirects, ...editorialRedirects, ...briefingRedirects, ...notFoundRedirects, ...organisationRedirects, ...mergedReportRedirects, ...billsPageRedirects, ...reportsRedirects, ...sectionRedirects, ...(await councilRedirects()), ...(await agencyRedirects())];
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'nwnsvnbudmfkhhwcjwwr.supabase.co' },
    ],
    // Override the source's Cache-Control so Vercel holds the optimised
    // image at the edge for a year. Supabase Storage returns no-cache,
    // which would otherwise force re-fetch every minute.
    minimumCacheTTL: 31536000,
  },
  // PostHog through the site's own address (owner's brief, 3 Nov 2026): the project is in PostHog's EU region
  // (NEXT_PUBLIC_POSTHOG_HOST is eu.i.posthog.com), so its EU hosts. app/components/PostHogLoader.tsx sends to /ingest.
  // The static rule must come before the catch all. skipTrailingSlashRedirect is not set: PostHog's guide adds it only
  // to save a 308 round trip on its slash ending paths (events still arrive), and it would stop the trailing slash
  // redirect for every page of the site.
  async rewrites() {
    return {
      // "Find a bill" (owner, 8 Nov 2026, BS1): /bills?q=<text> is answered by /bills/search, rendered for each search,
      // so /bills itself stays cached. Before the pages are matched, as /bills is a page; the address stays /bills?q=.
      beforeFiles: [
        { source: '/bills', has: [{ type: 'query' as const, key: 'q' }], destination: '/bills/search' },
        // F04 batch 3 (S pattern, owner's A16 exceptions, ENTRY 187): only an address carrying ?q= renders per request.
        { source: '/constituencies', has: [{ type: 'query' as const, key: 'q' }], destination: '/constituencies/search' },
        { source: '/debates', has: [{ type: 'query' as const, key: 'q' }], destination: '/debates/search' },
        { source: '/edms', has: [{ type: 'query' as const, key: 'q' }], destination: '/edms/search' },
        { source: '/organisations', has: [{ type: 'query' as const, key: 'q' }], destination: '/organisations/search' },
        { source: '/petitions', has: [{ type: 'query' as const, key: 'q' }], destination: '/petitions/search' },
        { source: '/pmqs', has: [{ type: 'query' as const, key: 'q' }], destination: '/pmqs/search' },
        // The six dataset lists (B 1.3); the slug list keeps the rule off the static siblings (press releases and the rest).
        { source: '/transparency/:section(ministers-meetings|appgs|hospitality|revolving-door|donations|contracts)', has: [{ type: 'query' as const, key: 'q' }], destination: '/transparency/:section/search' },
        { source: '/transparency/mp-activity', has: [{ type: 'query' as const, key: 'q' }], destination: '/transparency/mp-activity/search' },
        { source: '/transparency/press-releases', has: [{ type: 'query' as const, key: 'q' }], destination: '/transparency/press-releases/search' },
        ...['q', 'mp', 'cat', 'from', 'to'].map((key) => ({ source: '/transparency/register-of-interests', has: [{ type: 'query' as const, key }], destination: '/transparency/register-of-interests/search' })),
        // /questions: any of its filters (one rule per key, as has is AND; an empty value does not match, so an empty form stays
        // on the static page, which shows the same thing).
        ...['words', 'who', 'member', 'department', 'from', 'to', 'status', 'before', 'at', 'uin'].map((key) => ({ source: '/questions', has: [{ type: 'query' as const, key }], destination: '/questions/search' })),
        // F04 batch 4: a /your-area search sent without the page script (?q=, or ?lat=&lon=&place= after picking a place) is
        // looked up on /your-area/find (A16 exception, owner ENTRY 187); the address stays as typed. An empty ?q= shows the prompt.
        { source: '/your-area', has: [{ type: 'query' as const, key: 'q' }], destination: '/your-area/find' },
        { source: '/your-area', has: [{ type: 'query' as const, key: 'lat' }], destination: '/your-area/find' },
      ],
      afterFiles: [
        { source: '/ingest/static/:path*', destination: 'https://eu-assets.i.posthog.com/static/:path*' },
        { source: '/ingest/:path*', destination: 'https://eu.i.posthog.com/:path*' },
        // /recommendations is rendered on its first request, not during the build (owner, 7 Nov 2026, AB1):
        // app/recommendations/list/[view]/page.tsx.
        { source: '/recommendations', destination: '/recommendations/list/all' },
      ],
      fallback: [],
    };
  },
  async headers() {
    return [
      // T1-PAGENOINDEX (owner approved 14 Nov 2026, "yes page rule", COWORK-TO-T1 ENTRY 60): page 2 onward of every list,
      // and every search, filter or ?before= variant, is "noindex, follow": not listed by search engines, but its links
      // are still followed, so records are still found. Page 1 without parameters keeps indexing and its canonical, and
      // robots.txt is unchanged. A response header, not page metadata, so static pages that page in the browser (/laws)
      // are covered too. ?page=1 is left alone; a key not listed here (for example ?utm_source) changes nothing.
      ...LIST_VARIANT_KEYS.map((key) => ({
        source: '/:path*',
        has: [{ type: 'query' as const, key, ...(key === 'page' ? { value: '(?:[2-9]|[1-9][0-9]+)' } : {}) }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, follow' }],
      })),
      // The same for the list variants whose page or filters are now in the path (F04 batch 2; T2's f04-32-routes.md 0.4):
      // they carry no query, so the rule above does not see them.
      ...['/:list(divisions|treaties|laws|lords)/page/:n', '/divisions/year/:year/page/:n', '/second-jobs/:slug/:memberId/page/:n',
        '/laws/made-without-a-vote/filter/:path*', '/:list(debates|edms|petitions|organisations|pmqs)/filter/:path*',
        '/transparency/mp-activity/filter/:path*', '/transparency/press-releases/day/:date', '/transparency/register-of-interests/page/:n', '/transparency/:section(ministers-meetings|appgs|hospitality|revolving-door|donations|contracts)/page/:n']
        .map((source) => ({ source, headers: [{ key: 'X-Robots-Tag', value: 'noindex, follow' }] })),
      // Only www.opengovt.uk is indexed (owner, 28 Oct 2026): the vercel.app address and preview deployments carry
      // noindex, so search engines never list a copy. Pages still open normally there.
      // Option D (Cowork ENTRY 798 finding A, 804): the Worker on www.opengovt.uk passes some requests to this app at
      // origin.opengovt.uk and says so with x-optd-real-host: www.opengovt.uk (it drops a reader's own copy); such an
      // answer then carries exactly the headers www gets. Any other request on origin (a crawler sends no such header)
      // still gets noindex. Next applies this rule only when neither item matches (headers.md, 'missing').
      {
        source: '/:path*',
        missing: [{ type: 'host' as const, value: 'www.opengovt.uk' }, { type: 'header' as const, key: 'x-optd-real-host', value: 'www\\.opengovt\\.uk' }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
      // The newsletter's web copies (the email's "View in your browser"): never indexed (COWORK-TO-T1 ENTRY 84, owner
      // approved 14 Nov 2026); the pages also carry a robots meta tag.
      {
        source: '/newsletter/issues/:path*',
        headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
      },
      // The owner's private draft preview: never indexed and never stored, whoever asks (5 Nov 2026).
      {
        source: '/preview/:kind(briefings|editorials|programmes)/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
      // ENTRY 487 (owner approved 21 Nov 2026): the long tail pages keep no saved copy (each is 'force-dynamic', no ISR
      // write) and Vercel's CDN holds the rendered page instead, for a day, then serves it stale for up to a week while it
      // fetches a fresh one. Vercel-CDN-Cache-Control is read by Vercel's CDN only (vercel.com/docs/caching/cdn-cache);
      // Next.js sets 'private, no-store' as the Cache-Control of a dynamic page, so browsers and other caches keep nothing.
      // A data change shows after the next sync: each response carries Vercel-Cache-Tag (LONG_TAIL_CDN above), which the syncs' revalidateTag purges; a deploy starts empty.
      // Sibling list and search pages are left out by name.
      // ENTRY 1084 C6: the share images, held by Vercel's CDN instead of saved copies.
      ...OG_CDN.map(([source, seconds]) => ({ source, headers: [
        { key: 'Vercel-CDN-Cache-Control', value: `max-age=${seconds}, stale-while-revalidate=${seconds}` },
        { key: 'Vercel-Cache-Tag', value: 'og-cdn' },
      ] })),
      // ENTRY 1046 C1: the API routes above, held by Vercel's CDN instead of saved copies.
      ...API_CDN.map(([source, seconds]) => ({ source, headers: [
        { key: 'Vercel-CDN-Cache-Control', value: `max-age=${seconds}, stale-while-revalidate=${seconds}` },
        { key: 'Vercel-Cache-Tag', value: 'api-cdn' },
      ] })),
      ...LONG_TAIL_CDN.map(([source, tags]) => ({ source, headers: [
        { key: 'Vercel-CDN-Cache-Control', value: 'max-age=86400, stale-while-revalidate=604800' },
        { key: 'Vercel-Cache-Tag', value: [...tags, 'long-tail'].join(',') },
      ] })),
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          // F10 (ENTRY 134, owner approved 15 Nov 2026; Cowork ENTRY 175; T2's audit/t2-prep/f10-exact.md step 1): 0, as current
          // advice says (was '1; mode=block', which old browsers could misuse); and a Content-Security-Policy in REPORT-ONLY
          // mode: nothing is blocked, browsers report what the policy would block to /api/csp-report for a week; enforcing
          // it is step 2, back to Cowork. 'unsafe-inline' for scripts and styles: Next.js page data is inline and differs per
          // page and build (124 inline scripts, 96 distinct hashes), and nonces would make every page per request (A16).
          { key: 'X-XSS-Protection', value: '0' },
          { key: 'Content-Security-Policy-Report-Only', value: [
            "default-src 'self'",
            "script-src 'self' 'unsafe-inline'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https://nwnsvnbudmfkhhwcjwwr.supabase.co https://images.unsplash.com",
            "font-src 'self' data:",
            "connect-src 'self'",
            "media-src 'self'",
            "frame-src 'none'",
            "frame-ancestors 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "object-src 'none'",
            "worker-src 'self' blob:",
            "manifest-src 'self'",
            "report-uri /api/csp-report",
          ].join('; ') },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload' },
        ],
      },
    ]
  },
};

export default withAnalyzerIfEnabled(nextConfig);
