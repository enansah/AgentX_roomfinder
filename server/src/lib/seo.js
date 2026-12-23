import fs from 'node:fs';
import { Router } from 'express';
import { query } from '../db.js';
import { NEAR, named } from './nearSchools.js';

// Link previews and search engines.
// WhatsApp, Facebook and X read a page's tags without running the app, so the live server puts each page's own
// title, text and picture into index.html before sending it. It also sends robots.txt and sitemap.xml.

// the public address (previews and the sitemap always point here)
export const SITE = (process.env.SITE_URL || 'https://myagentxrent.com').replace(/\/$/, '');
const NAME = 'AgentX Rent'; // the name search engines and link previews show; the app itself says AGENTX
const IMAGE = SITE + '/og-image.png';
const DEFAULT = {
  title: 'AgentX Rent: Rooms and hostels in Ghana',
  description: 'Find rooms and hostels in Ghana, straight from landlords and hostel managers. No agents.',
};

// the public front pages: [address, title, description]
const PAGES = {
  '/': [DEFAULT.title, DEFAULT.description],
  '/rooms': ['Find a room · AgentX Rent', 'Rooms, chamber and halls and self-contained places across Ghana, on a map. Straight from the landlord, no agent fees.'],
  '/hostels': ['Student hostels · AgentX Rent', 'Find a bed near your campus, and see the fees, rooms and rules first. Hostel managers run everything in one place.'],
  '/hostels/find': ['Find a hostel · AgentX Rent', 'Student hostels near every campus in Ghana, on a map. See the rooms and fees, then ask for a bed.'],
  '/about': ['About AgentX Rent', 'Rooms, houses and student hostels in Ghana, straight from the people who own them.'],
  '/faq': ['Questions and answers · AgentX Rent', 'The things people ask us most about finding a room, listing one and paying rent on AGENTX.'],
  '/terms': ['Terms of use · AgentX Rent', 'The deal between you and AGENTX, kept short so you can read it.'],
  '/privacy': ['Privacy policy · AgentX Rent', 'What AGENTX keeps about you, who sees it, and your choices.'],
  '/refunds': ['Refunds and cancellations · AgentX Rent', 'What happens to money paid on AGENTX, and how to get it back when something goes wrong.'],
  '/contact': ['Contact AgentX Rent', "We're real people in Ghana. Reach us whichever way suits you."],
};

// pages search engines may list (rooms and hostel pages are checked one by one)
const OPEN = new Set([...Object.keys(PAGES), '/hostels/list', ...NEAR.map((s) => '/hostels/near/' + s.slug)]);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const money = (n) => 'GH₵' + Number(n || 0).toLocaleString('en-GH');
const cut = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

// a photo as a 1200 x 630 picture: Cloudinary crops it for us; other photos are sent as they are
export function shareImage(url) {
  if (!url) return IMAGE;
  if (/^https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(url))
    return url.replace('/image/upload/', '/image/upload/c_fill,g_auto,w_1200,h_630,q_auto,f_jpg/');
  if (url.startsWith('/uploads/')) return SITE + url;
  return /^https:\/\//.test(url) ? url : IMAGE;
}

// one public room, or null
async function roomMeta(id) {
  if (!/^[1-9]\d{0,9}$/.test(id)) return null;
  const { rows } = await query(
    `select r.id, r.type, r.area, r.region, r.price, r.advance_months, r.water, r.meter, r.washroom,
            (select p.url from room_photos p where p.room_id = r.id order by array_position(array['room','kitchen','washroom','compound'], p.kind), p.position limit 1) as pic
       from rooms r where r.id = $1 and r.removed_at is null and r.hidden_at is null and r.lat is not null`,
    [id],
  );
  const r = rows[0];
  if (!r) return null;
  const facts = [
    r.advance_months ? `${r.advance_months} ${r.advance_months === 1 ? 'month' : 'months'} advance` : 'No advance',
    r.meter === 'own' ? 'Own meter' : r.meter === 'shared' ? 'Shared meter' : '',
    r.washroom === 'ensuite' ? 'Own washroom' : r.washroom === 'shared' ? 'Shared washroom' : '',
    r.water === 'inside' ? 'Water inside' : r.water === 'compound' ? 'Water in compound' : '',
  ].filter(Boolean);
  return {
    title: `${r.type} in ${r.area} · ${money(r.price)}/month`,
    description: cut(`${facts.join(' · ')}. ${r.area}, ${r.region}. See the photos and map on AGENTX, straight from the landlord.`, 200),
    image: shareImage(r.pic),
    alt: `${r.type} in ${r.area}`,
    type: 'article',
  };
}

// one public hostel page, or null (hostels still waiting for the owner are left out)
async function hostelMeta(slug) {
  if (!/^[a-z0-9-]{1,80}$/i.test(slug)) return null;
  const { rows } = await query(
    `select h.name, h.campus, h.logo_url,
            (select min(fee) from hostel_rooms r where r.hostel_id = h.id) as fee,
            (select p.url from hostel_photos p where p.hostel_id = h.id and p.slot = 'hostel' and p.url <> '' order by p.position, p.id limit 1) as pic
       from hostels h where h.slug = $1 and not h.pending`,
    [slug.toLowerCase()],
  );
  const h = rows[0];
  if (!h) return null;
  return {
    title: `${h.name} · Hostel near ${h.campus}`,
    description: cut(`${h.fee ? 'Beds from ' + money(h.fee) + ' a semester. ' : ''}See the rooms, fees and rules, then ask for a bed on AGENTX.`, 200),
    image: shareImage(h.pic || h.logo_url),
    alt: h.name,
    type: 'article',
  };
}

// one school's page: its hostels on AGENTX with their lowest fee, then the names of the others (kept for 5 minutes)
const nearKept = new Map();
async function nearMeta(s) {
  const old = nearKept.get(s.slug);
  if (old && Date.now() - old.at < 5 * 60e3) return old.meta;
  const [{ rows: ours }, { rows: places }] = await Promise.all([
    query(
      `select h.name, h.slug, min(r.fee) as fee from hostels h join hostel_rooms r on r.hostel_id = h.id
        where h.campus = $1 and h.slug is not null and h.lat is not null and not h.pending group by h.id order by h.name`,
      [s.campus],
    ),
    query('select p.name from hostel_places p where $1 = any(p.campuses) and not exists (select 1 from hostels h where h.place_id = p.id) order by p.name', [s.campus]),
  ]);
  const others = places.filter((o) => named(o.name));
  const n = ours.length + others.length;
  const meta = {
    title: `Hostels near ${s.name} · ${NAME}`,
    description: cut(`${n ? n + (n === 1 ? ' hostel' : ' hostels') : 'Student hostels'} near ${s.full || s.name}, on a map. See fees and free beds for hostels on AGENTX. No sign-in needed.`, 200),
    lists:
      (ours.length ? `<h2>On AGENTX</h2><ul>${ours.map((h) => `<li><a href="/h/${encodeURIComponent(h.slug)}">${esc(h.name)}</a>, from ${money(h.fee)} a semester</li>`).join('')}</ul>` : '') +
      (others.length ? `<h2>Not on AGENTX yet</h2><ul>${[...new Set(others.map((o) => o.name))].map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''),
  };
  nearKept.set(s.slug, { at: Date.now(), meta });
  return meta;
}

// the tags for one address: { title, description, image, url, noindex }
export async function pageMeta(host, pathname) {
  const p = pathname.replace(/\/+$/, '') || '/';
  const base = { ...DEFAULT, image: IMAGE, alt: 'AGENTX: find rooms and hostels in Ghana', type: 'website', url: SITE + p };
  // the staff and Partners sites are never listed
  if (/^(staff|partners)\./.test(host)) return { ...base, url: SITE + '/', noindex: true };
  if (PAGES[p]) return { ...base, title: PAGES[p][0], description: PAGES[p][1], noindex: !OPEN.has(p) };
  try {
    let m = null;
    const room = p.match(/^\/rooms\/([^/]+)$/);
    const hostel = p.match(/^\/h\/([^/]+)$/);
    if (room) m = await roomMeta(room[1]);
    if (hostel) m = await hostelMeta(hostel[1]);
    const near = NEAR.find((s) => p === '/hostels/near/' + s.slug);
    if (near) m = await nearMeta(near);
    if (m) return { ...base, ...m };
  } catch (e) {
    console.error('[seo]', e.message);
  }
  if (OPEN.has(p)) return base;
  // dashboards, sign-in, hidden or removed rooms: the general tags, and not listed
  return { ...base, url: SITE + '/', noindex: true };
}

// the site's name for Google's results (read from the home page only)
const SITE_NAME = `<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: NAME,
  alternateName: ['AgentXRent', 'AgentX', 'AGENTX', new URL(SITE).hostname],
  url: SITE + '/',
})}</script>`;

// the tags that go between <!-- seo --> and <!-- /seo --> in index.html
export function tags(m) {
  const t = esc(m.title);
  const d = esc(m.description);
  return [
    `<title>${t}</title>`,
    `<meta name="description" content="${d}" />`,
    m.noindex ? '<meta name="robots" content="noindex, nofollow" />' : `<link rel="canonical" href="${esc(m.url)}" />`,
    `<meta property="og:site_name" content="${NAME}" />`,
    `<meta property="og:type" content="${esc(m.type)}" />`,
    `<meta property="og:locale" content="en_GH" />`,
    `<meta property="og:title" content="${t}" />`,
    `<meta property="og:description" content="${d}" />`,
    `<meta property="og:url" content="${esc(m.url)}" />`,
    `<meta property="og:image" content="${esc(m.image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(m.alt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${t}" />`,
    `<meta name="twitter:description" content="${d}" />`,
    `<meta name="twitter:image" content="${esc(m.image)}" />`,
    ...(m.url === SITE + '/' && !m.noindex ? [SITE_NAME] : []),
  ].join('\n    ');
}

// the page's heading, text and links, inside the app's box: search engines read it even when the app's scripts don't
// load. The app replaces it as it starts; people only see it if the app hasn't started after 8 seconds (index.html)
const LINKS = [
  ['/rooms', 'Find a room'],
  ['/hostels', 'Student hostels'],
  ['/hostels/find', 'Find a hostel'],
  ['/about', 'About'],
  ['/faq', 'Questions and answers'],
  ['/contact', 'Contact'],
];
export function pageText(m) {
  if (m.noindex) return '';
  // the hostel pages also link to each school's page
  const schools = m.url.startsWith(SITE + '/hostels') ? NEAR.map((s) => ['/hostels/near/' + s.slug, 'Hostels near ' + s.name]) : [];
  const links = [...LINKS, ...schools].map(([to, label]) => `<a href="${to}">${label}</a>`).join(' ');
  return `<div class="pg-txt"><h1>${esc(m.title)}</h1><p>${esc(m.description)}</p>${m.lists || ''}<nav>${links}</nav></div>`;
}

// sends index.html with the page's own tags and text (the built file is read once)
export function sendPage(indexHtml) {
  let html = null;
  return async (req, res) => {
    html ??= fs.readFileSync(indexHtml, 'utf8');
    const m = await pageMeta(req.hostname, req.path);
    const out = html.replace(/<!-- seo -->[\s\S]*?<!-- \/seo -->/, () => '<!-- seo -->\n    ' + tags(m) + '\n    <!-- /seo -->').replace('<div id="root"></div>', () => `<div id="root">${pageText(m)}</div>`);
    res.set('Cache-Control', 'no-cache');
    if (m.noindex) res.set('X-Robots-Tag', 'noindex, nofollow');
    res.type('html').send(out);
  };
}

// GET /robots.txt and GET /sitemap.xml
export const seoFiles = Router();

seoFiles.get('/robots.txt', (req, res) => {
  res.type('text/plain').set('Cache-Control', 'public, max-age=3600');
  // the staff and Partners sites: nothing to list
  if (/^(staff|partners)\./.test(req.hostname)) return res.send('User-agent: *\nDisallow: /\n');
  res.send(
    [
      '# AGENTX: search engines may list the public pages (front pages, rooms, hostels and the help pages).',
      'User-agent: *',
      'Allow: /',
      // the public room and hostel lists, so those pages aren't empty for search engines; the rest of the API stays closed
      ...['/api/rooms', '/api/hostels/find', '/api/hostels/public/'].map((a) => 'Allow: ' + a),
      ...['/api/', '/private/', '/staff', '/partners', '/landlord', '/hostel$', '/hostel?', '/hostels/student', '/hostels/sign-in', '/hostels/join', '/hostels/approve/', '/rent', '/account', '/help', '/chats', '/saved', '/setup', '/sign-in', '/join', '/house/'].map((d) => 'Disallow: ' + d),
      '',
      `Sitemap: ${SITE}/sitemap.xml`,
      '',
    ].join('\n'),
  );
});

// the sitemap is built at most every 10 minutes
let map = { at: 0, xml: '' };
const day = (d) => new Date(d).toISOString().slice(0, 10);

seoFiles.get('/sitemap.xml', async (req, res, next) => {
  if (/^(staff|partners)\./.test(req.hostname)) return res.status(404).end();
  try {
    if (Date.now() - map.at > 10 * 60e3) {
      const [{ rows: rooms }, { rows: hostels }] = await Promise.all([
        query('select id, updated_at from rooms where removed_at is null and hidden_at is null and lat is not null order by id'),
        query("select slug, created_at from hostels where slug is not null and slug <> '' and not pending order by id"),
      ]);
      const url = (loc, mod) => `  <url><loc>${esc(SITE + loc)}</loc>${mod ? `<lastmod>${day(mod)}</lastmod>` : ''}</url>`;
      map = {
        at: Date.now(),
        xml: [
          '<?xml version="1.0" encoding="UTF-8"?>',
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
          ...[...OPEN].map((p) => url(p === '/' ? '/' : p)),
          ...rooms.map((r) => url('/rooms/' + r.id, r.updated_at)),
          ...hostels.map((h) => url('/h/' + encodeURIComponent(h.slug), h.created_at)),
          '</urlset>',
          '',
        ].join('\n'),
      };
    }
    res.type('application/xml').set('Cache-Control', 'public, max-age=600').send(map.xml);
  } catch (e) {
    next(e);
  }
});
