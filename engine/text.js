// Drobne narzędzia do tekstu, dat i adresów. Bez zależności od Electrona, żeby dało się je testować.
import { createHash } from 'node:crypto';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', bdquo: '„', euro: '€', pound: '£', bull: '•', middot: '·', oacute: 'ó', Oacute: 'Ó' };

export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    }
    return ENT[e] ?? ENT[e.toLowerCase()] ?? m;
  });
}

export function plain(s, max = 1500) {
  let t = String(s ?? '').slice(0, 40000);
  // Część kanałów koduje HTML podwójnie, więc dekodujemy, czyścimy i dekodujemy jeszcze raz.
  if (/&lt;\/?[a-z]/i.test(t)) t = decodeEntities(t);
  t = t.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  t = decodeEntities(t).replace(/[ \t\u00a0\r]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

// „Żółć” -> „zolc”, żeby słowa kluczowe działały z polskimi znakami i bez nich.
export function fold(s) {
  return String(s ?? '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export const hash = (s) => createHash('sha1').update(String(s)).digest('hex').slice(0, 16);

const TRACK = /^(utm_|fbclid|gclid|mc_|ref$|ref_|source$|src$|trk|_hs)/i;
export function safeUrl(u, base) {
  try {
    const x = new URL(String(u).trim(), base);
    if (x.protocol !== 'https:' && x.protocol !== 'http:') return null;
    if (x.username || x.password) return null;
    return x.href;
  } catch { return null; }
}
export function canonUrl(u) {
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (TRACK.test(k)) x.searchParams.delete(k);
    x.hash = '';
    return (x.host.replace(/^www\./, '') + x.pathname.replace(/\/+$/, '') + x.search).toLowerCase();
  } catch { return String(u); }
}
const TWO_LEVEL = /\.(co|com|org|net|gov|edu|ac)\.[a-z]{2}$/;
export function siteOf(u) {
  try {
    const h = new URL(u).hostname.toLowerCase().replace(/^www\./, '');
    const p = h.split('.');
    return p.slice(TWO_LEVEL.test('.' + p.slice(-3).join('.')) || TWO_LEVEL.test(h) ? -3 : -2).join('.');
  } catch { return ''; }
}

export function toTime(v) {
  if (v == null || v === '') return null;
  if (v instanceof Date) return v.getTime() || null;
  if (typeof v === 'number' || /^\d{9,13}$/.test(String(v))) {
    const n = Number(v);
    const t = n > 1e12 ? n : n * 1000;
    return t > 9e11 && t < 4e12 ? t : null;
  }
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
}

// Odczyt ścieżki „a.b.0.c” z obiektu.
export function pick(obj, path) {
  if (!path) return obj;
  let o = obj;
  for (const k of String(path).split('.')) {
    if (o == null) return undefined;
    o = o[k];
  }
  return o;
}
// „https://x/{id}/{slug}” albo zwykła nazwa pola; „a|b” = pierwsze niepuste.
export function field(obj, spec) {
  if (!spec) return undefined;
  if (spec.includes('{')) {
    let ok = true;
    const s = spec.replace(/\{([^}]+)\}/g, (_, p) => { const v = field(obj, p); if (v == null || v === '') ok = false; return v ?? ''; });
    return ok || /\s/.test(spec) ? s : undefined;
  }
  for (const p of spec.split('|')) {
    const v = pick(obj, p.trim());
    if (v != null && v !== '') return v;
  }
  return undefined;
}
export function asText(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join(', ');
  if (typeof v === 'object') return asText(v.name ?? v.title ?? v.label ?? v['#text'] ?? v.value ?? '');
  return String(v);
}
