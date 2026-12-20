// Motywy. Z kilku kolorów wyliczamy całą paletę i pilnujemy, żeby tekst zawsze był czytelny.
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

// bok = menu, tlo = strona, akcent = przyciski; ptak = grzbiet, brzuch, ogon.
export const THEMES = {
  czajka: { name: 'Czajka', bok: '#0e4b41', tlo: '#e9efeb', akcent: '#6a3fa0', ptak: ['#051f1a', '#f2f8f5', '#d97b45'], noc: { bok: '#0a2621', tlo: '#10302a', akcent: '#cbb0f3', ptak: ['#2c7264', '#f2f8f5', '#d97b45'] } },
  zimorodek: { name: 'Zimorodek', bok: '#0b4a75', tlo: '#e8f1f7', akcent: '#b8460b', ptak: ['#35b6e0', '#f3903f', '#0b2c45'], noc: { bok: '#07263d', tlo: '#0c2f4a', akcent: '#ffb074', ptak: ['#2f9cc4', '#f3903f', '#7fd4ef'] } },
  gil: { name: 'Gil', bok: '#33343b', tlo: '#f3efee', akcent: '#b0243a', ptak: ['#0f1014', '#e5574f', '#c9cdd6'], noc: { bok: '#17181c', tlo: '#222329', akcent: '#ff9a93', ptak: ['#5c606c', '#e5574f', '#c9cdd6'] } },
  kanarek: { name: 'Kanarek', bok: '#f3c93f', tlo: '#fdf9ea', akcent: '#8a4b00', ptak: ['#6b4a00', '#fff6cf', '#d9620f'], noc: { bok: '#3d2f00', tlo: '#2b230a', akcent: '#ffd45c', ptak: ['#f3c93f', '#fff6cf', '#ff9b4a'] } },
  flaming: { name: 'Flaming', bok: '#8c2355', tlo: '#fbeff4', akcent: '#b01e5b', ptak: ['#ff9dbb', '#ffe6ee', '#3a0f24'], noc: { bok: '#3b0f25', tlo: '#471a30', akcent: '#ffa6c6', ptak: ['#ef7aa2', '#ffe6ee', '#ffd1df'] } },
  papuga: { name: 'Papuga', bok: '#0b7a3c', tlo: '#eef7e9', akcent: '#0e5fb8', ptak: ['#ffd21f', '#e8322b', '#0c3f9e'], noc: { bok: '#06391e', tlo: '#0c3a2a', akcent: '#8fd0ff', ptak: ['#ffd21f', '#e8322b', '#5ea0ff'] } },
  wrona: { name: 'Wrona', bok: '#222222', tlo: '#f0f0f0', akcent: '#333333', ptak: ['#8d8d8d', '#d9d9d9', '#b5b5b5'], noc: { bok: '#121212', tlo: '#1e1e1e', akcent: '#e4e4e4', ptak: ['#6d6d6d', '#cfcfcf', '#9a9a9a'] } },
  kontrast: { name: 'Wysoki kontrast', bok: '#000000', tlo: '#ffffff', akcent: '#0000c8', ptak: ['#ffe600', '#ffffff', '#ffe600'], mocny: true, noc: { bok: '#000000', tlo: '#000000', akcent: '#ffe600', ptak: ['#ffe600', '#ffffff', '#ffe600'] } },
};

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
    mgla: c.tlo, papier, tusz, cichy: readable(mix(tusz, c.tlo, 0.32), bgs, hard ? 7 : 4.6), linia: hard ? tusz : mix(c.tlo, tusz, day ? 0.17 : 0.2),
    zielen: c.bok, 'na-zieleni': naBoku, 'cichy-zielen': readable(mix(naBoku, c.bok, 0.3), [c.bok], hard ? 7 : 4.6),
    fiolet, 'fiolet-tlo': akTlo, 'na-fiolecie': readable(lum(fiolet) > 0.3 ? mix(fiolet, B, 0.85) : W, [fiolet], 4.5),
    rdza, 'rdza-tlo': rdzaTlo, 'ptak-grzbiet': ptak[0], 'ptak-brzuch': ptak[1], 'ptak-ogon': ptak[2],
  };
}
// Nocna wersja własnego motywu: te same barwy, tylko przygaszone.
const night = (t) => ({ bok: mix(t.bok, '#000000', 0.55), tlo: mix(mix(t.bok, t.tlo, 0.12), '#0b0d0d', 0.72), akcent: mix(t.akcent, '#ffffff', 0.5) });

const dark = matchMedia('(prefers-color-scheme: dark)');
let look = { theme: 'czajka', size: 1, custom: [] };
export const themeOf = (l) => THEMES[l.theme] ?? l.custom?.find((c) => c.id === l.theme) ?? THEMES.czajka;
export const isDark = () => dark.matches;
export function apply(next) {
  look = { ...look, ...next };
  for (const [k, v] of Object.entries(palette(themeOf(look), dark.matches))) document.documentElement.style.setProperty('--' + k, v);
  fit();
}

// Rozmiar: tekst i odstępy rosną razem z oknem, a przy wąskim oknie zmienia się też układ.
const [bw, bh] = (document.documentElement.dataset.baza ?? '1080x760').split('x').map(Number);
export function fit() {
  const el = document.documentElement; if (el.dataset.baza === '0x0') return;
  const f = Math.max(0.86, Math.min(1.75, Math.min(innerWidth / bw, innerHeight / bh) ** 0.62)) * (look.size || 1);
  el.style.fontSize = (16 * f).toFixed(2) + 'px';
  const w = innerWidth / f;
  el.dataset.uklad = w < 720 ? 'waski' : w > 1240 ? 'szeroki' : 'zwykly';
}
addEventListener('resize', fit);
dark.addEventListener('change', () => apply({}));
try { apply(JSON.parse(new URLSearchParams(location.search).get('w') ?? '{}')); } catch { apply({}); }
window.czujka?.on('look', apply);
