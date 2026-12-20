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
import { makeT } from './i18n.js';
// Bieżący język okna. loadLang() podmienia go bez przeładowania.
export let _ = makeT('pl');
export async function loadLang() { const d = await call('dict'); _ = makeT(d.lang, d.dict, d.backup); document.documentElement.lang = d.lang === 'pt' ? 'pt-BR' : d.lang; }
// Zdanie z elementem w środku, np. przyciskiem: {x} wskazuje jego miejsce.
export const rich = (key, parts) => _(key, Object.fromEntries(Object.keys(parts).map((k) => [k, `\u0001${k}\u0001`]))).split('\u0001').map((x, i) => (i % 2 ? parts[x] : x));
export const LEVEL = { great: 'Świetnie pasuje', good: 'Pasuje', maybe: 'Może pasować', none: 'Nie pasuje' };
export function crest(level) {
  const n = { great: 3, good: 2, maybe: 1 }[level] ?? 0;
  const d = ['M20 17 C15 15 12 11 12 6', 'M20 17 C13 17 7 13 4 7', 'M20 17 C12 19 6 18 1 15'];
  const s = svg('svg', { viewBox: '0 0 24 20', class: 'czub', role: 'img', 'aria-label': _(LEVEL[level]) }, ...d.map((p, i) => svg('path', { d: p, class: i < n ? 'on' : '' })));
  const t = svg('title'); t.textContent = _(LEVEL[level]); s.prepend(t);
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
export async function call(n, ...a) { const r = await window.czujka.call(n, ...a); if (!r.ok) throw Object.assign(new Error('blad'), { code: r.error }); return r.value; }
export const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// Ikony sprzętu: własne, proste rysunki. Nazwa jest zawsze w podpowiedzi i dla czytnika ekranu.
const ICON = {
  mic: ['M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z', 'M5.5 11a6.5 6.5 0 0 0 13 0', 'M12 17.5V21', 'M8.5 21h7'],
  camera: ['M4 6.5h9.5a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 16V8A1.5 1.5 0 0 1 4 6.5Z', 'M15 10.5l6-3.2v9.4l-6-3.2'],
  headset: ['M4 14v-2a8 8 0 0 1 16 0v2', 'M4 14h2.5a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5.5a1.5 1.5 0 0 1-1.5-1.5Z', 'M20 14h-2.5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h1a1.5 1.5 0 0 0 1.5-1.5Z'],
  phone: ['M8.5 2.5h7A1.5 1.5 0 0 1 17 4v16a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 20V4a1.5 1.5 0 0 1 1.5-1.5Z', 'M11 18.5h2'],
  desktop: ['M4 4h16a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 16H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 4Z', 'M12 16v4', 'M8 20h8'],
  laptop: ['M6 5h12a1.5 1.5 0 0 1 1.5 1.5V16h-15V6.5A1.5 1.5 0 0 1 6 5Z', 'M2 19h20'],
  pad: ['M8 7h8a6 6 0 0 1 5.8 7.5l-.5 2a2.3 2.3 0 0 1-4 .8L15.5 15h-7l-1.8 2.3a2.3 2.3 0 0 1-4-.8l-.5-2A6 6 0 0 1 8 7Z', 'M8.5 9.5v3', 'M7 11h3', 'M15.5 11h.01', 'M17.5 11h.01'],
  vr: ['M4.5 7h15A1.5 1.5 0 0 1 21 8.5V15a2 2 0 0 1-2 2h-3.5l-2-2.5h-3l-2 2.5H5a2 2 0 0 1-2-2V8.5A1.5 1.5 0 0 1 4.5 7Z'],
  watch: ['M8.5 7h7A1.5 1.5 0 0 1 17 8.5v7a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 15.5v-7A1.5 1.5 0 0 1 8.5 7Z', 'M9 7l.6-4h4.8L15 7', 'M9 17l.6 4h4.8l.6-4'],
};
const DRAW = { iphone: 'phone', android: 'phone', windows: 'desktop', mac: 'laptop', playstation: 'pad', xbox: 'pad', switch: 'pad' };
// full: ikona z podpisem.
export function gearIcons(gear, names, full = false) {
  const l = (gear ?? []).filter((g) => names[g.id]); if (!l.length) return null;
  return h('div', { class: 'sprz' + (full ? ' opisy' : '') }, l.map((g) => {
    const { lack } = g, name = g.sure ? _(names[g.id]) : _('prawdopodobnie {x}', { x: names[g.id] });
    const tip = (lack ? _('Potrzebne, a nie masz tego na liście sprzętu: {x}', { x: name }) : _('Potrzebne: {x}', { x: name }));
    return h('span', { class: [g.sure ? '' : 'moze', lack ? 'brak' : ''].join(' ').trim(), title: tip, role: 'img', ariaLabel: tip }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, ...ICON[DRAW[g.id] ?? g.id].map((d) => svg('path', { d }))), full && name);
  }));
}
