// Szuka nowych stron do zarabiania: zbiera adresy, o których ludzie piszą, i sprawdza, dokąd prowadzą.
import { getText } from './fetch.js';
import { parseFeed, parseJson, parsePage } from './parse.js';
import { detectSource, isPublicHost } from './detect.js';
import { fold, plain, safeUrl, siteOf, hasWordList } from './discover-util.js';

const BIG = new Set(`reddit.com redd.it redditmedia.com redditstatic.com youtube.com youtu.be google.com googleusercontent.com goo.gl github.com githubusercontent.com github.io gitlab.com imgur.com x.com twitter.com t.co facebook.com fb.com instagram.com tiktok.com linkedin.com discord.gg discord.com telegram.org t.me whatsapp.com wa.me medium.com substack.com wordpress.com blogspot.com wikipedia.org wikimedia.org archive.org amazon.com amzn.to ebay.com etsy.com apple.com microsoft.com mozilla.org paypal.com payoneer.com wise.com revolut.com stripe.com trustpilot.com glassdoor.com indeed.com ycombinator.com news.ycombinator.com bit.ly tinyurl.com linktr.ee docs.google.com forms.gle notion.so notion.site airtable.com typeform.com surveymonkey.com qualtrics.com openai.com anthropic.com claude.ai cloudflare.com shields.io awesome.re creativecommons.org bbc.com cnn.com forbes.com nytimes.com theguardian.com businessinsider.com cnbc.com bloomberg.com reuters.com techcrunch.com theverge.com wired.com quora.com stackoverflow.com stackexchange.com vercel.app netlify.app herokuapp.com web.app pages.dev`.split(/\s+/));
const GOOD = ['paid', 'pays', 'paying', 'payout', 'earn*', 'task*', 'microtask*', 'survey*', 'stud*', 'gig*', 'freelanc*', 'annotat*', 'label*', 'tester*', 'testing', 'playtest*', 'participants', 'side income', 'side hustle', 'cash', 'zarab*', 'zleceni*', 'ankiet*', 'testow*'];
const BAD = ['casino', 'betting', 'gambling', 'forex', 'airdrop', 'onlyfans', 'nsfw', 'mlm', 'crypto', 'bitcoin', 'kasyno', 'bukmacher*', 'porn*', 'escort*', 'essay writing'];
const ARTICLE = /\b(\d+ (best|ways|sites)|best .* (sites|apps)|how to|ranking|review|blog|news)\b/i;

export function mentions(body, src) {
  const out = [];
  const push = (url, title, text) => { const u = safeUrl(url); if (u && isPublicHost(u)) out.push({ url: u, title: plain(title, 140), text: plain(text, 260) }); };
  if (src.type === 'markdown') {
    for (const line of String(body).split('\n')) for (const m of line.matchAll(/\[([^\]]{2,80})\]\((https?:\/\/[^)\s]+)\)/g)) push(m[2], m[1], line.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[\s*#|-]+/, ''));
  } else if (src.type === 'json') {
    for (const i of parseJson(body, src)) {
      push(i.url, i.title, i.text || i.title);
      for (const m of i.text.matchAll(/https?:\/\/[^\s)\]"'<>]+/g)) push(m[0], i.title, around(i.text, m.index));
    }
  } else {
    for (const i of parseFeed(body, src.url, true)) {
      const h = i.html ?? '';
      const seen = new Set();
      for (const m of h.matchAll(/href=(?:"|&quot;|')(https?:\/\/[^"'&\s<>]+)/gi)) if (!seen.has(m[1])) { seen.add(m[1]); push(m[1], i.title, plain(around(h, m.index, 400), 260)); }
    }
  }
  return out;
}
// Gotowe spisy platform: każdy wpis to kandydat, bez liczenia wzmianek.
export function listed(body, src) {
  if (src.type === 'html') return parsePage(body, src).map((i) => ({ name: i.title, url: i.url, desc: i.text }));
  let t = String(body);
  const at = src.section ? t.indexOf(src.section) : 0; if (at < 0) return [];
  t = t.slice(at + (src.section?.length ?? 0)); const end = t.search(/\n## /); if (end > 0) t = t.slice(0, end);
  return t.split('\n').map((l) => /^\|\s*\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)\s*\|([^|]*)\|?([^|]*)/.exec(l)).filter(Boolean).map((m) => ({ name: plain(m[1], 60), url: safeUrl(m[2]), desc: plain([m[3], m[4]].map((x) => x.trim()).filter(Boolean).join('. '), 260) })).filter((x) => x.url && isPublicHost(x.url));
}
const nameKey = (n) => fold(n).replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, '');
const around = (s, i, n = 140) => s.slice(Math.max(0, i - n), i + n);

export class Discoverer {
  constructor(o) { Object.assign(this, o); }

  async run({ suggest = false } = {}) {
    const c = (this.state.cands ??= {});
    const known = this.known();
    const errors = [], ready = [];
    const names = new Set(this.names().map(nameKey));
    for (const src of this.sources()) {
      try {
        const r = await getText(src.url, { fetchFn: this.fetchFn });
        if (src.mode === 'list') {
          for (const x of listed(r.body ?? '', src)) {
            const k = nameKey(x.name); if (!k || names.has(k) || ready.length >= 8) continue;
            names.add(k); ready.push({ site: 'spis:' + k, name: x.name, desc: x.desc, url: x.url, source: null, category: src.category, n: 0, ctx: [x.desc], list: src.name });
          }
          continue;
        }
        for (const m of mentions(r.body ?? '', src)) {
          const site = siteOf(m.url);
          if (!site || BIG.has(site) || known.has(site)) continue;
          const ctx = fold(m.title + ' ' + m.text);
          const good = hasWordList(ctx, GOOD), bad = hasWordList(ctx, BAD);
          if (!good || bad) continue;
          const e = (c[site] ??= { site, url: m.url, n: 0, hits: 0, first: Date.now(), ctx: [], from: [] });
          const key = m.title.slice(0, 80);
          if (e.ctx.some((t) => t.startsWith(key))) continue;
          e.n++; e.hits += good; e.last = Date.now();
          e.ctx = [...e.ctx, key + (m.text && m.text !== m.title ? ': ' + m.text : '')].slice(-4);
          if (!e.from.includes(src.id)) e.from.push(src.id);
          if (src.curated) e.curated = true;
        }
      } catch (e) { errors.push(`${src.name}: ${e.message}`); }
      await new Promise((r) => setTimeout(r, this.gap ?? 2500));
    }
    const ids = Object.keys(c);
    if (ids.length > 800) for (const k of ids.sort((a, b) => c[a].last - c[b].last).slice(0, ids.length - 600)) if (!c[k].done) delete c[k];

    const queue = Object.values(c).filter((e) => !e.done && !known.has(e.site) && (e.curated || e.n >= 2 || e.hits >= 3)).sort((a, b) => b.n * 2 + b.hits - (a.n * 2 + a.hits)).slice(0, 10);
    const cands = [...ready];
    for (const e of queue) {
      e.done = Date.now();
      const p = await this.probe(e.url, e.site).catch(() => null);
      if (p) cands.push({ ...p, n: e.n, ctx: e.ctx });
    }
    if (suggest && this.ai.ready) {
      try {
        for (const s of await this.ai.suggest([...known], this.profile())) {
          const url = safeUrl(s.url), site = url && siteOf(url);
          if (!site || !isPublicHost(url) || known.has(site) || BIG.has(site) || cands.some((x) => x.site === site)) continue;
          const p = await this.probe(url, site).catch(() => null);
          if (p) cands.push({ ...p, name: s.name || p.name, n: 0, ctx: [], category: s.category, note: s.note, aiIdea: true });
        }
      } catch (e) { errors.push('Gemini: ' + e.message); }
    }
    let found = cands;
    const ask = cands.filter((x) => !x.aiIdea);
    if (ask.length && this.ai.ready) {
      try {
        const v = await this.ai.sites(ask, this.profile());
        // Odrzucone zapamiętujemy, żeby nie pytać o nie drugi raz.
        for (const x of v) if (!x.ok) this.reject(x.cand);
        const ok = v.filter((x) => x.ok).map((x) => ({ ...x.cand, category: x.category, note: x.note }));
        found = [...ok, ...cands.filter((x) => x.aiIdea)];
      } catch (e) { errors.push('Gemini: ' + e.message); }
    }
    return { found: found.map((f) => ({ ...f, at: Date.now() })), errors };
  }

  async probe(url, site) {
    const home = new URL(url).origin + '/';
    const { source, page } = await detectSource(home, { fetchFn: this.fetchFn, origin: 'found' });
    const t = fold(page.name + ' ' + page.desc);
    if (hasWordList(t, BAD) || ARTICLE.test(page.name) || !page.name) return null;
    if (/domain (is )?for sale|parked|buy this domain/i.test(page.name + page.desc)) return null;
    return { site, name: page.name, desc: page.desc, url: home, source: source && source.type !== 'rss' ? source : null, category: guess(t) };
  }
}
export const guess = (t) => (hasWordList(t, ['annotat*', 'ai train*', 'train ai', 'label*', 'data collection']) ? 'ai' : hasWordList(t, ['test*', 'playtest*', 'bug*', 'usability']) ? 'testing' : hasWordList(t, ['survey*', 'study', 'studies', 'research', 'participant*', 'ankiet*', 'panel']) ? 'surveys' : 'gigs');
