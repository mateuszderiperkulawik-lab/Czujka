import test from 'node:test'; import assert from 'node:assert/strict';
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} }); globalThis.addEventListener = () => {}; globalThis.innerWidth = 1080; globalThis.innerHeight = 760; globalThis.location = { search: '' }; globalThis.window = {};
globalThis.document = { documentElement: { dataset: {}, style: { setProperty() {} } } };
const { THEMES, palette, contrast } = await import('../ui/theme.js');
const PAIRS = [['tusz', 'mgla'], ['tusz', 'papier'], ['cichy', 'mgla'], ['cichy', 'papier'], ['na-zieleni', 'zielen'], ['cichy-zielen', 'zielen'], ['fiolet', 'papier'], ['fiolet', 'mgla'], ['fiolet', 'fiolet-tlo'], ['na-fiolecie', 'fiolet'], ['rdza', 'rdza-tlo'], ['rdza', 'papier'], ['rdza', 'mgla']];
const check = (n, t) => { for (const d of [false, true]) { const p = palette(t, d); for (const [a, b] of PAIRS) assert.ok(contrast(p[a], p[b]) >= 4.45, `${n} ${d ? 'noc' : 'dzień'} ${a} na ${b}: ${contrast(p[a], p[b]).toFixed(2)} (${p[a]} ${p[b]})`); if (t.ptak || !d) assert.ok(contrast(p['ptak-grzbiet'], p.zielen) >= 1.45, `${n} ptak na menu ${d} ${contrast(p['ptak-grzbiet'], p.zielen).toFixed(2)}`); } };
test('gotowe motywy są czytelne', () => { for (const [k, t] of Object.entries(THEMES)) check(k, t); });
test('dowolne własne kolory też są czytelne', () => { let x = 7; const r = () => '#' + ((x = (x * 1103515245 + 12345) % 2147483648) % 16777216).toString(16).padStart(6, '0'); for (let i = 0; i < 400; i++) check('losowy ' + i, { bok: r(), tlo: r(), akcent: r() }); });
