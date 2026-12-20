// Pełny opis oferty. Wiele list podaje sam tytuł, a wymagania (np. kamera) są dopiero na stronie zadania.
import { parse as parseHtml } from 'node-html-parser';
import { getText } from './fetch.js';
import { pick, plain, siteOf, safeUrl } from './text.js';

// Źródło może mieć kilka przepisów, bo zbiorcze listy prowadzą do różnych serwisów.
const recipes = (src) => (Array.isArray(src.detail) ? src.detail : src.detail ? [src.detail] : []);
// Adres szczegółów: wzorzec z numerem wyjętym z adresu oferty albo sama strona oferty, o ile należy do pilnowanego serwisu.
export function detailFor(offer, src) {
  for (const d of recipes(src)) {
    const x = d.match ? new RegExp(d.match, 'i').exec(offer.url) : [];
    if (!x) continue;
    const url = d.url ? safeUrl(d.url.replace(/\$(\d)/g, (_, n) => encodeURIComponent(x[n] ?? ''))) : [siteOf(src.url), siteOf(src.homepage ?? src.url)].includes(siteOf(offer.url)) ? offer.url : null;
    if (url) return { url, d };
  }
  return null;
}

export function detailText(body, d) {
  if (d.type === 'json') {
    const j = JSON.parse(body), one = (v) => (v == null ? '' : Array.isArray(v) ? v.map(one).join('\n') : typeof v === 'object' ? Object.values(v).map(one).join('\n') : String(v));
    return (d.path ?? []).map((p) => plain(one(pick(j, p)), 9000)).filter(Boolean).join('\n').slice(0, 12000);
  }
  const root = parseHtml(String(body), { comment: false });
  for (const el of root.querySelectorAll('nav,header,footer,script,style,noscript,form')) el.remove();
  const cut = (t) => (d.cut ? t.split(d.cut)[0].trim() : t).slice(0, 12000);
  // Część stron miesza ofertę z reklamami i pytaniami, więc bierzemy tylko części pod znanymi nagłówkami.
  if (d.heads) return cut(root.querySelectorAll(d.select ?? 'main h2').filter((h) => d.heads.includes(plain(h.innerHTML, 80))).map((h) => plain(h.parentNode.innerHTML, 9000)).join('\n'));
  for (const s of String(d.select ?? 'main').split('||')) { const t = cut(root.querySelectorAll(s.trim()).slice(0, 12).map((e) => plain(e.innerHTML, 12000)).filter(Boolean).join('\n')); if (t.length > 80) return t; }
  return '';
}

export async function fetchDetail({ url, d }, { fetchFn, timeout = 12000 }) {
  const { body } = await getText(url, { fetchFn, timeout, maxMb: 3, accept: d.type === 'json' ? 'application/json' : 'text/html' });
  return d.closed && body.includes(d.closed) ? { closed: true, text: '' } : { closed: false, text: detailText(body, d) };
}
