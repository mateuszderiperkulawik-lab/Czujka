// Wspólne narzędzia okien. Treści z internetu trafiają na ekran wyłącznie jako tekst.
export const $ = (s, r = document) => r.querySelector(s);
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter((x) => x != null && x !== false && x !== ''));
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; }
export const LEVEL = { great: 'Świetnie pasuje', good: 'Pasuje', maybe: 'Może pasować', none: 'Nie pasuje' };
export function crest(level) {
  const n = { great: 3, good: 2, maybe: 1 }[level] ?? 0;
  const d = ['M20 17 C15 15 12 11 12 6', 'M20 17 C13 17 7 13 4 7', 'M20 17 C12 19 6 18 1 15'];
  const s = svg('svg', { viewBox: '0 0 24 20', class: 'czub', role: 'img', 'aria-label': LEVEL[level] ?? '' }, ...d.map((p, i) => svg('path', { d: p, class: i < n ? 'on' : '' })));
  const t = svg('title'); t.textContent = LEVEL[level] ?? ''; s.prepend(t);
  return s;
}
// Czajka: oryginalny znak aplikacji. Czub podnosi się, gdy są nowe oferty, a oko zamyka się podczas pauzy.
export function bird(mood = 'calm') {
  const up = mood === 'alert', zz = mood === 'sleep';
  const g = svg('g', { transform: zz ? 'translate(0 5)' : '' }, svg('g', { class: 'glowa' },
    svg('path', { d: up ? 'M45 23 C36 20 28 13 25 3' : 'M44 25 C34 25 24 22 17 16', class: 'b-czub' }),
    svg('path', { d: up ? 'M47 20 C41 15 37 9 36 2' : 'M45 22 C37 20 30 16 26 10', class: 'b-czub cienki' }),
    svg('path', { d: 'M40 30 C40 21 47 17 54 18 C61 19 64 24 64 29 L74 32 L63 35 C61 41 58 43 58 50 C58 60 50 68 38 70 L8 74 C16 66 24 60 29 52 C34 45 40 41 40 30 Z', class: 'b-grzbiet' }),
    svg('path', { d: 'M62 36 C61 41 58 43 58 50 C58 60 50 68 38 70 L32 71 C42 64 47 58 48 50 C49 44 55 41 62 36 Z', class: 'b-brzuch' }),
    svg('path', { d: 'M8 74 L26 71 C22 75 17 77 12 77 Z', class: 'b-ogon' }),
    zz ? svg('path', { d: 'M51 28 C53 30 56 30 58 28', class: 'b-oko-z' }) : svg('circle', { cx: 55, cy: 27, r: 2.6, class: 'b-oko' })),
    svg('path', { d: 'M40 70 L41 84 M36 84 L46 84 M47 66 L50 84 M45 84 L55 84', class: 'b-nogi' }));
  return svg('svg', { viewBox: '0 0 80 88', class: 'ptak ' + mood, 'aria-hidden': 'true' }, g);
}
export const plural = (n, a, b, c) => `${n} ${n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? b : c}`;
export const clock = (t) => new Date(t).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
export function ago(t) {
  if (!t) return 'jeszcze nie sprawdzono';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'przed chwilą'; if (m < 60) return `${m} min temu`;
  const g = Math.round(m / 60); if (g < 24) return `${g} godz. temu`;
  const d = Math.round(g / 24); return d === 1 ? 'wczoraj' : `${d} dni temu`;
}
export function day(t) {
  const d = new Date(t), n = new Date(); const k = (x) => x.toDateString();
  if (k(d) === k(n)) return 'Dzisiaj'; n.setDate(n.getDate() - 1); if (k(d) === k(n)) return 'Wczoraj';
  return d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
}
export const call = (n, ...a) => window.czujka.call(n, ...a);
export const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
