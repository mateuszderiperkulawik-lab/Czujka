// Sprawdza dowolny adres i ustala, czy i jak Czujka może go pilnować.
import { Msg } from '../ui/i18n.js';
import { parse as parseHtml } from 'node-html-parser';
import { getText } from './fetch.js';
import { parseFeed, parseLinks } from './parse.js';
import { plain, safeUrl, siteOf, hash } from './text.js';

export function isPublicHost(u) {
  try {
    const h = new URL(u).hostname.toLowerCase();
    if (!h.includes('.') || h.includes(':')) return false;
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
    return !/(^|\.)(localhost|local|internal|lan|home|test|invalid|onion)$/.test(h);
  } catch { return false; }
}

const cap = (s) => s.replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
// Firmowe tablice ogłoszeń mają publiczne, darmowe interfejsy przeznaczone do odczytu.
export function boardFrom(u) {
  let m;
  const s = String(u);
  if ((m = /(?:boards|job-boards)(?:-api)?(?:\.eu)?\.greenhouse\.io\/(?:v1\/boards\/|embed\/job_board(?:\/js)?\?for=)?([\w-]+)/i.exec(s)) && !['embed', 'v1'].includes(m[1])) {
    return { type: 'json', name: cap(m[1]), url: `https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs`, homepage: `https://boards.greenhouse.io/${m[1]}`, adapter: 'greenhouse', full: true, everyMin: 20 };
  }
  if ((m = /(?:jobs|api)\.(eu\.)?lever\.co\/(?:v0\/postings\/)?([\w-]+)/i.exec(s))) {
    return { type: 'json', name: cap(m[2]), url: `https://api.${m[1] ?? ''}lever.co/v0/postings/${m[2]}?mode=json`, homepage: `https://jobs.${m[1] ?? ''}lever.co/${m[2]}`, adapter: 'lever', full: true, everyMin: 20 };
  }
  if ((m = /(?:jobs|api)\.ashbyhq\.com\/(?:posting-api\/job-board\/)?([\w.%-]+)/i.exec(s))) {
    return { type: 'json', name: cap(decodeURIComponent(m[1])), url: `https://api.ashbyhq.com/posting-api/job-board/${m[1]}`, homepage: `https://jobs.ashbyhq.com/${m[1]}`, adapter: 'ashby', full: true, everyMin: 30 };
  }
  if ((m = /apply\.workable\.com\/(?:api\/v1\/widget\/accounts\/)?([\w-]+)/i.exec(s)) && !['api', 'j'].includes(m[1])) {
    return { type: 'json', adapter: 'workable', full: true, name: cap(m[1]), url: `https://apply.workable.com/api/v1/widget/accounts/${m[1]}`, homepage: `https://apply.workable.com/${m[1]}/`, everyMin: 60 };
  }
  if ((m = /reddit\.com\/r\/([\w+]+)/i.exec(s))) {
    return { type: 'rss', name: 'Reddit r/' + m[1], url: `https://www.reddit.com/r/${m[1]}/new/.rss`, homepage: `https://www.reddit.com/r/${m[1]}/`, everyMin: 10 };
  }
  return null;
}

// Pomija nagłówek XML i komentarze zwykłą pętlą, żeby złośliwa strona nie mogła zawiesić wyrażenia regularnego.
function looksLikeFeed(body) {
  let i = 0;
  for (let n = 0; n < 50; n++) {
    while (/\s|\uFEFF/.test(body[i] ?? '')) i++;
    const end = body.startsWith('<!--', i) ? '-->' : body.startsWith('<?', i) ? '?>' : '';
    if (!end) break;
    const j = body.indexOf(end, i); if (j < 0) return false;
    i = j + end.length;
  }
  return /^<(rss|feed|rdf:RDF)[\s>]/i.test(body.slice(i, i + 12));
}

function finish(src, extra) {
  return { category: 'gigs', lang: 'multi', everyMin: 15, origin: 'user', ...src, ...extra, id: (extra?.origin ?? 'user') + '-' + hash(src.url) };
}

export async function detectSource(input, { fetchFn, renderFn, origin = 'user' } = {}) {
  let url = String(input).trim();
  if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  url = safeUrl(url);
  if (!url || !isPublicHost(url)) throw new Msg('To nie wygląda na adres strony. Wklej pełny adres, np. https://przyklad.pl/oferty');
  const board = boardFrom(url);
  if (board) {
    const r = await getText(board.url, { fetchFn });
    if (r.body) return { source: finish(board, { origin }), page: { name: board.name, desc: '', url: board.homepage, site: siteOf(url) } };
  }
  const r = await getText(url, { fetchFn, accept: 'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml;q=0.9,*/*;q=0.5' });
  const body = r.body ?? '';
  if (looksLikeFeed(body)) {
    const t = plain(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(body)?.[1]?.replace(/<!\[CDATA\[|\]\]>/g, '') ?? siteOf(url), 70);
    parseFeed(body, url);
    return { source: finish({ type: 'rss', name: t, url, homepage: new URL(url).origin }, { origin }), page: { name: t, desc: '', url, site: siteOf(url) } };
  }
  const root = parseHtml(body, { comment: false });
  const meta = (n) => root.querySelector(`meta[name="${n}"]`)?.getAttribute('content') ?? root.querySelector(`meta[property="${n}"]`)?.getAttribute('content') ?? '';
  const name = plain(meta('og:site_name') || root.querySelector('title')?.innerHTML || siteOf(url), 70).split(/\s[|–—-]\s/)[0];
  const page = { name, desc: plain(meta('description') || meta('og:description'), 260), url: r.url ?? url, site: siteOf(url) };
  const alt = root.querySelectorAll('link[rel~="alternate"]').filter((l) => /rss|atom/i.test(l.getAttribute('type') ?? ''))
    .map((l) => ({ u: safeUrl(l.getAttribute('href'), r.url ?? url), t: l.getAttribute('title') ?? '' }))
    .filter((l) => l.u && isPublicHost(l.u) && !/comment/i.test(l.u + l.t));
  for (const a of alt.sort((x, y) => Number(/job|ofert|task|project|prac/i.test(y.u + y.t)) - Number(/job|ofert|task|project|prac/i.test(x.u + x.t))).slice(0, 2)) {
    try {
      const f = await getText(a.u, { fetchFn });
      if (parseFeed(f.body, a.u).length) {
        // Kanał bloga nie jest listą zadań, więc bierzemy go tylko wtedy, gdy strona nie ma własnej listy.
        if (/blog|news|article/i.test(a.u + a.t) && parseLinks(body, { url }).length >= 8) break;
        return { source: finish({ type: 'rss', name, url: a.u, homepage: page.url }, { origin }), page };
      }
    } catch { /* kolejny kanał */ }
  }
  const embedded = /https?:\/\/(?:[\w.-]*greenhouse\.io|jobs\.(?:eu\.)?lever\.co|jobs\.ashbyhq\.com|apply\.workable\.com)\/[\w./?=&;%-]+/i.exec(body)?.[0];
  const emb = embedded && boardFrom(embedded);
  if (emb) {
    try { await getText(emb.url, { fetchFn }); return { source: finish({ ...emb, name }, { origin }), page }; } catch { /* strona bez działającej tablicy */ }
  }
  const path = new URL(url).pathname;
  const links = parseLinks(body, { url });
  if (path.length > 1 && links.length >= 5) return { source: finish({ type: 'links', name, url, homepage: url, everyMin: 20 }, { origin }), page };
  // Część stron dorysowuje listę skryptem. Wtedy zaglądamy do niej ukrytym oknem, bez logowania.
  if (path.length > 1 && renderFn) {
    try {
      const html = await renderFn(url);
      if (parseLinks(html, { url }).length >= 5) return { source: finish({ type: 'links', render: true, name, url, homepage: url, everyMin: 30 }, { origin }), page };
    } catch { /* zostaje sam katalog */ }
  }
  return { source: null, page };
}
