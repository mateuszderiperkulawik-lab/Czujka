// Zamienia odpowiedź serwisu (RSS/Atom, JSON, HTML) na jednolitą listę ogłoszeń.
import { Msg } from '../ui/i18n.js';
import { XMLParser } from 'fast-xml-parser';
import { parse as parseHtml } from 'node-html-parser';
import { plain, safeUrl, toTime, field, asText, pick } from './text.js';
import { ADAPTERS } from './adapters.js';

const xml = new XMLParser({
  ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', cdataPropName: '#cdata',
  processEntities: false, parseTagValue: false, trimValues: true, htmlEntities: false,
});
const arr = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);
const node = (v) => {
  if (v == null) return '';
  if (typeof v !== 'object') return String(v);
  if (Array.isArray(v)) return node(v[0]);
  return [node(v['#cdata']), node(v['#text'])].filter(Boolean).join(' ');
};

export function parseFeed(body, base, keepHtml = false) {
  const d = xml.parse(String(body).replace(/^\uFEFF/, ''));
  const rss = d.rss?.channel ?? d['rdf:RDF'];
  if (rss) {
    const items = arr(Array.isArray(rss) ? rss[0]?.item : rss.item);
    return items.map((i) => {
      const guid = node(i.guid);
      const link = safeUrl(plain(node(i.link) || (/^https?:/.test(guid) ? guid : ''), 2000), base);
      return {
        id: guid || link || node(i.title), title: plain(node(i.title), 220), url: link,
        text: plain(node(i['content:encoded']) || node(i.description), 9000),
        date: toTime(node(i.pubDate) || node(i['dc:date'])),
        tags: arr(i.category).map(node).join(', '), pay: '', location: plain(node(i.region) || node(i.location), 120),
        ...(keepHtml && { html: node(i['content:encoded']) || node(i.description) }),
      };
    });
  }
  if (d.feed) {
    return arr(d.feed.entry).map((e) => {
      const links = arr(e.link);
      const l = links.find((x) => x?.['@rel'] === 'alternate') ?? links.find((x) => !x?.['@rel']) ?? links[0];
      const link = safeUrl(plain(typeof l === 'object' ? l?.['@href'] : l, 2000), base);
      return {
        id: node(e.id) || link, title: plain(node(e.title), 220), url: link,
        text: plain(node(e.content) || node(e.summary), 9000),
        date: toTime(node(e.published) || node(e.updated)),
        tags: arr(e.category).map((c) => c?.['@label'] ?? c?.['@term'] ?? '').join(', '), pay: '', location: '',
        ...(keepHtml && { html: node(e.content) || node(e.summary) }),
      };
    });
  }
  throw new Msg('To nie jest kanał RSS ani Atom');
}

export function parseJson(body, src) {
  const d = typeof body === 'string' ? JSON.parse(body) : body;
  let list, f = src.fields ?? {};
  if (src.adapter) {
    try { list = ADAPTERS[src.adapter](d, src); } catch { throw new Msg('Serwis zmienił format odpowiedzi.'); }
    f = { id: 'id', title: 'title', url: 'url', description: 'description', date: 'date', pay: 'pay', location: 'location', tags: 'tags' };
  } else list = pick(d, src.itemsPath);
  if (!Array.isArray(list)) throw new Msg('W odpowiedzi nie ma listy ogłoszeń');
  return list.filter((x) => x && typeof x === 'object').map((x) => {
    const url = safeUrl(asText(field(x, f.url)), src.homepage || src.url);
    return {
      id: asText(field(x, f.id)) || url, title: plain(asText(field(x, f.title)), 220), url,
      text: plain(asText(field(x, f.description)), 9000), date: toTime(field(x, f.date)),
      tags: plain(asText(field(x, f.tags)), 300), pay: payOf(field(x, f.pay)), location: plain(asText(field(x, f.location)), 160),
      ...(x.adj?.length && { adj: x.adj }), ...(x.onsite != null && { onsite: x.onsite }),
    };
  }).filter((x) => x.title);
}

const payOf = (v) => (v && typeof v === 'object' && v.cur ? v : plain(asText(v), 80));
// Z długiego opisu stawki zostawia samą kwotę i jednostkę.
export function tidyPay(t) {
  const s = t.replace(/\?/g, ' ').replace(/\s+/g, ' ').trim();
  const m = /(up to )?([$€£])\s?(\d[\d,.]*)(?:\s?[-–]\s?[$€£]?\s?(\d[\d,.]*))?/i.exec(s);
  if (!m) return s.slice(0, 40);
  const num = (x) => Number(String(x ?? '').replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.')) || 0, time = /(\d+)\s*min/i.exec(s);
  const per = /per hour|\/ ?hr|\/ ?h\b/i.test(s) ? 'h' : /(per|for the) task|one-time/i.test(s) ? 'task' : time ? 'min' : undefined;
  const lo = num(m[3]), hi = num(m[4]) || lo; if (!lo) return s.slice(0, 40);
  return { lo, hi, cur: { $: 'USD', '€': 'EUR', '£': 'GBP' }[m[2]], ...(per && { per }), ...(per === 'min' && { min: Number(time[1]) }), ...(m[1] && { upto: true }), ...(/no rate stated|our estimate/i.test(s) && { est: true }) };
}

const one = (el, sel) => (!sel ? null : sel === ':self' ? el : el.querySelector(sel));
export function parsePage(body, src) {
  const root = parseHtml(String(body), { comment: false });
  const h = src.html ?? {};
  const picked = root.querySelectorAll(h.itemSelector).slice(0, 200);
  // Karta oferty: największy element, w którym jest tylko ten jeden tytuł. Nie zależy od układu strony.
  const card = (el) => { while (el.parentNode?.parentNode && el.parentNode.querySelectorAll(h.itemSelector).length === 1) el = el.parentNode; return el; };
  return picked.map((x) => (h.card && picked.length > 1 ? card(x) : x)).map((el) => {
    const a = one(el, h.urlSelector) ?? el.querySelector('a[href]') ?? (el.tagName === 'A' ? el : null);
    const t = one(el, h.titleSelector) ?? a;
    const url = safeUrl(a?.getAttribute('href') ?? '', src.url);
    const title = plain(t?.innerHTML ?? '', 220), pay = tidyPay(plain(one(el, h.paySelector)?.innerHTML ?? '', 260)), tags = h.tagSelector ? el.querySelectorAll(h.tagSelector).slice(0, 12).map((e) => plain(e.innerHTML, 60)).join(', ') : '';
    const date = toTime(one(el, h.dateSelector)?.getAttribute('datetime')), location = plain(one(el, h.locationSelector)?.innerHTML ?? '', 120);
    if (h.drop) for (const e of el.querySelectorAll(h.drop)) e.remove();
    return { id: url, title, url, text: plain((one(el, h.textSelector) ?? el).innerHTML, 4000), date, tags, pay, location };
  }).filter((x) => x.url && x.title);
}

// Strona bez kanału: nowe odnośniki na liście traktujemy jak nowe ogłoszenia.
const NAV = /(log.?in|sign.?(in|up)|regist|rejestr|zaloguj|privacy|prywatno|terms|regulamin|cookie|kontakt|contact|about|o-nas|faq|help|pomoc|blog|mailto:|tel:|javascript:|facebook|twitter|instagram|linkedin|youtube)/i;
export function parseLinks(body, src) {
  const root = parseHtml(String(body), { comment: false });
  for (const el of root.querySelectorAll('nav,header,footer,script,style,noscript')) el.remove();
  const host = new URL(src.url).hostname.replace(/^www\./, '');
  const seen = new Map();
  for (const a of root.querySelectorAll('a[href]')) {
    const url = safeUrl(a.getAttribute('href'), src.url);
    const title = plain(a.innerHTML, 220).replace(/\n+/g, ' ');
    if (!url || title.length < 14 || NAV.test(url)) continue;
    if (!new URL(url).hostname.endsWith(host)) continue;
    if (new URL(url).pathname.length < 3) continue;
    if (!seen.has(url)) seen.set(url, { id: url, title, url, text: '', date: null, tags: '', pay: '', location: '' });
  }
  return [...seen.values()].slice(0, 150);
}

export function parseSource(body, src) {
  let items;
  if (src.type === 'rss') items = parseFeed(body, src.url);
  else if (src.type === 'json') items = parseJson(body, src);
  else if (src.type === 'html') items = parsePage(body, src);
  else if (src.type === 'links') items = parseLinks(body, src);
  else throw new Msg('Serwis zmienił format odpowiedzi.');
  return items.filter((i) => i.title && i.url);
}
