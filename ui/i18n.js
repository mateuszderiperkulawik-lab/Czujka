// Tłumaczenia. Kluczem jest polski tekst z kodu, więc brak tłumaczenia nigdy nie zostawia pustego miejsca.
export const LANGS = { pl: 'Polski', en: 'English', de: 'Deutsch', uk: 'Українська', es: 'Español', fr: 'Français', it: 'Italiano', pt: 'Português (Brasil)' };
export const LOCALE = { pl: 'pl-PL', en: 'en-GB', de: 'de-DE', uk: 'uk-UA', es: 'es-ES', fr: 'fr-FR', it: 'it-IT', pt: 'pt-BR' };
export const pickLang = (wanted, system = []) => {
  if (LANGS[wanted]) return wanted;
  for (const s of system) { const c = String(s).toLowerCase().split(/[-_]/)[0]; if (LANGS[c]) return c; }
  return 'en';
};
// Znacznik tekstu do przetłumaczenia później: silnik zapisuje klucz i dane, a okno dobiera język.
export const m = (key, p) => (p ? [key, p] : [key]);
export class Msg extends Error { constructor(key, p) { super(key); this.code = m(key, p); } }

export function makeT(lang, dict = {}, backup = {}) {
  const loc = LOCALE[lang] ?? 'pl-PL', rules = new Intl.PluralRules(loc), nf = new Intl.NumberFormat(loc);
  const find = (k) => (lang === 'pl' ? k : dict[k] ?? backup[k] ?? k);
  const value = (v) => (typeof v === 'number' ? nf.format(v) : Array.isArray(v) ? (typeof v[0] === 'string' && v.length <= 2 && (v.length === 1 || typeof v[1] === 'object') ? t(v) : list(v)) : v && typeof v === 'object' ? pay(v) : v == null ? '' : find(String(v)));
  const fill = (s, p) => s.replace(/\{(\w+)\}/g, (_, k) => value(p?.[k]));
  // Kontekst po „##” odróżnia takie same polskie słowa, które w innych językach brzmią różnie.
  const t = (k, p) => { if (Array.isArray(k)) [k, p] = k; if (k == null) return ''; return fill(find(String(k)).split('##')[0], p); };
  // Formy liczby mnogiej rozdziela „|”: po polsku i ukraińsku trzy, w pozostałych językach dwie.
  const n = (x, k, p) => {
    const f = find(k).split('##')[0].split('|'), c = rules.select(x);
    const i = f.length === 3 ? { one: 0, few: 1 }[c] ?? 2 : c === 'one' ? 0 : f.length - 1;
    return fill(f[i] ?? f[f.length - 1], { n: x, ...p });
  };
  const list = (a) => new Intl.ListFormat(loc, { style: 'long', type: 'unit' }).format(a.map(value));
  const PER = { h: '{x} / h', day: '{x} / dzień', month: '{x} / mies.', year: '{x} / rok', once: '{x} jednorazowo', task: '{x} za zadanie', min: '{x} za {n} min' };
  function pay(v) {
    if (!v) return ''; if (typeof v === 'string') return v;
    const f = new Intl.NumberFormat(loc, { style: 'currency', currency: v.cur, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 2 });
    let s = v.lo && v.hi && v.lo !== v.hi ? f.formatRange(v.lo, v.hi) : f.format(v.hi || v.lo);
    if (v.upto) s = t('do {x}', { x: s }); if (PER[v.per]) s = t(PER[v.per], { x: s, n: v.min }); if (v.est) s = t('szacunkowo {x}', { x: s });
    return s.replace(/\u00a0/g, ' ');
  }
  const clock = (x) => new Date(x).toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit' });
  const ago = (x) => {
    const min = Math.round((Date.now() - x) / 60000); if (min < 1) return t('przed chwilą');
    if (min < 60) return n(min, '{n} min temu|{n} min temu|{n} min temu'); const h = Math.round(min / 60); if (h < 24) return n(h, '{n} godz. temu|{n} godz. temu|{n} godz. temu');
    const d = Math.round(h / 24); return d === 1 ? t('wczoraj') : n(d, '{n} dzień temu|{n} dni temu|{n} dni temu');
  };
  const day = (x) => {
    const d = new Date(x), y = new Date(), s = (z) => z.toDateString(); if (s(d) === s(y)) return t('Dzisiaj'); y.setDate(y.getDate() - 1); if (s(d) === s(y)) return t('Wczoraj');
    return d.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' });
  };
  const gear = (g, names) => list((g ?? []).filter((x) => names[x.id]).map((x) => (x.sure ? names[x.id] : t('prawdopodobnie {x}', { x: names[x.id] }))));
  const place = (o) => [(o.location || '').split(', ').map((x) => t(x)).join(', '), o.onsite != null && (o.onsite ? t('na miejscu: {x}', { x: o.onsite }) : t('na miejscu'))].filter(Boolean).join(', ');
  return Object.assign(t, { lang, loc, n, list, pay, clock, ago, day, gear, place, nf: (x) => nf.format(x) });
}
