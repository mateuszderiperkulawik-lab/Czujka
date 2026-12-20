// Motywy. Z kilku kolorów wyliczamy całą paletę i pilnujemy, żeby tekst zawsze był czytelny.
import { THEMES } from './theme-data.js';
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const out = (c) => '#' + c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
export const mix = (a, b, t) => { const x = hex(a), y = hex(b); return out(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = (h) => { const [r, g, b] = hex(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// Przyciemnia albo rozjaśnia kolor, aż będzie czytelny na wszystkich podanych tłach.
export function readable(c, bgs, min = 4.5) {
  const ok = (x) => bgs.every((b) => contrast(x, b) >= min);
  if (ok(c)) return c;
  let best = null;
  for (const end of ['#000000', '#ffffff']) for (let t = 0.05; t <= 1.001; t += 0.05) { const x = mix(c, end, Math.min(1, t)); if (ok(x)) { if (!best || t < best.t) best = { x, t }; break; } }
  return best?.x ?? (lum(bgs[0]) > 0.18 ? '#000000' : '#ffffff');
}

export { THEMES };

export function palette(t, dark) {
  const c = dark ? { ...t, ...(t.noc ?? night(t)) } : t, hard = t.mocny, B = '#000000', W = '#ffffff';
  const day = lum(c.tlo) > 0.18, end = day ? B : W;
  // Każde tło pomocnicze musi zostawić miejsce na czytelny tekst: w razie potrzeby barwimy je słabiej.
  const soft = (base, color, t) => { for (; t > 0.01; t -= 0.02) { const x = mix(base, color, t); if (contrast(x, end) >= 4.62) return x; } return base; };
  const papier = hard ? c.tlo : soft(c.tlo, W, day ? 0.78 : 0.07), bgs = [c.tlo, papier];
  const tusz = hard ? end : readable(mix(mix(c.bok, end, 0.35), end, 0.35), bgs, 10);
  const akcent = readable(c.akcent, bgs), naBoku = hard ? W : readable(mix(c.bok, lum(c.bok) > 0.18 ? B : W, 0.9), [c.bok], 7);
  const akTlo = soft(papier, akcent, day ? 0.13 : 0.24), rdzaTlo = soft(papier, day ? '#d9622b' : '#b0552c', 0.16), rdza = readable(day ? '#a03f14' : '#f4ab86', [...bgs, rdzaTlo]);
  const fiolet = readable(akcent, [...bgs, akTlo]);
  const ptak = c.ptak ?? [mix(c.bok, lum(c.bok) > 0.1 ? B : W, 0.55), W, c.akcent];
  return {
    mgla: c.tlo, papier, tusz, cichy: readable(mix(tusz, c.tlo, 0.32), bgs, hard ? 7 : 5.6), linia: hard ? tusz : mix(c.tlo, tusz, day ? 0.17 : 0.2),
    zielen: c.bok, 'na-zieleni': naBoku, 'cichy-zielen': readable(mix(naBoku, c.bok, 0.3), [c.bok], hard ? 7 : 5.6),
    fiolet, 'fiolet-tlo': akTlo, 'na-fiolecie': readable(lum(fiolet) > 0.3 ? mix(fiolet, B, 0.85) : W, [fiolet], 4.5),
    rdza, 'rdza-tlo': rdzaTlo, 'ptak-grzbiet': ptak[0], 'ptak-brzuch': ptak[1], 'ptak-ogon': ptak[2],
  };
}
// Nocna wersja własnego motywu: te same barwy, tylko przygaszone.
const night = (t) => ({ bok: mix(t.bok, '#000000', 0.55), tlo: mix(mix(t.bok, t.tlo, 0.12), '#0b0d0d', 0.72), akcent: mix(t.akcent, '#ffffff', 0.5) });

const dark = matchMedia('(prefers-color-scheme: dark)');
let look = { theme: 'czajka', size: 1, font: 'system', custom: [] };
export const themeOf = (l) => THEMES[l.theme] ?? l.custom?.find((c) => c.id === l.theme) ?? THEMES.czajka;
export const isDark = () => dark.matches;
export function apply(next) {
  look = { ...look, ...next };
  for (const [k, v] of Object.entries(palette(themeOf(look), dark.matches))) document.documentElement.style.setProperty('--' + k, v);
  document.documentElement.dataset.czcionka = look.font;
  fit();
}

// Rozmiar: tekst i odstępy rosną razem z oknem, a przy wąskim oknie zmienia się też układ.
const [bw, bh] = (document.documentElement.dataset.baza ?? '1080x760').split('x').map(Number);
export function fit() {
  const el = document.documentElement, dpr = globalThis.devicePixelRatio || 1; if (el.dataset.baza === '0x0') return;
  const f = Math.max(0.86, Math.min(1.75, Math.min(innerWidth / bw, innerHeight / bh) ** 0.62)) * (look.size || 1);
  // Rozmiar liter trafia w całe punkty ekranu. Ułamki dawały lekko rozmyty tekst.
  el.style.fontSize = Math.round(16 * f * dpr) / dpr + 'px';
  const w = innerWidth / f;
  el.dataset.uklad = w < 720 ? 'waski' : w > 1240 ? 'szeroki' : 'zwykly';
}
addEventListener('resize', fit);
dark.addEventListener('change', () => apply({}));
try { apply(JSON.parse(new URLSearchParams(location.search).get('w') ?? '{}')); } catch { apply({}); }
window.czujka?.on('look', apply);
