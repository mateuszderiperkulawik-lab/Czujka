import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { LANGS, makeT, pickLang, m } from '../ui/i18n.js'; import { keys, check } from '../scripts/i18n.mjs';
const rd = (l) => JSON.parse(fs.readFileSync(new URL(`../i18n/${l}.json`, import.meta.url)));
test('każdy język ma wszystkie teksty, pola i formy liczby', () => { const K = keys(); assert.ok(K.size > 600); for (const l of Object.keys(LANGS)) if (l !== 'pl') { const b = check(l, rd(l), K).filter(([x]) => !['znak na końcu'].includes(x)); assert.deepEqual(b.slice(0, 5), [], l); } });
test('liczba mnoga, stawki, czas i teksty zagnieżdżone', () => {
  const pl = makeT('pl'), uk = makeT('uk', rd('uk')), en = makeT('en', rd('en')), K = '{n} nowa oferta|{n} nowe oferty|{n} nowych ofert';
  assert.deepEqual([1, 2, 5, 12, 22].map((x) => pl.n(x, K)), ['1 nowa oferta', '2 nowe oferty', '5 nowych ofert', '12 nowych ofert', '22 nowe oferty']);
  assert.equal(new Set([1, 2, 5].map((x) => uk.n(x, K).replace(/\d/, ''))).size, 3); assert.equal(uk.n(21, K).replace('21', '1'), uk.n(1, K)); assert.notEqual(en.n(1, K).replace('1', '2'), en.n(2, K));
  assert.equal(pl.pay({ lo: 27, hi: 27, cur: 'USD', per: 'once' }), '27 $ jednorazowo'); assert.match(en.pay({ lo: 8, hi: 14, cur: 'USD', per: 'h' }), /\$8.*14/); assert.equal(pl.pay('500 zł'), '500 zł');
  const g = m('Wymaga sprzętu, którego nie masz: {x}', { x: [m('mikrofon'), m('Mac')] }); assert.equal(pl(g), 'Wymaga sprzętu, którego nie masz: mikrofon i Mac'); assert.ok(!/mikrofon|Wymaga/.test(en(g)));
  assert.equal(en('Nieznany tekst ze strony'), 'Nieznany tekst ze strony'); assert.equal(pickLang('auto', ['uk-UA', 'pl']), 'uk'); assert.equal(pickLang('auto', ['ja-JP']), 'en'); assert.equal(pickLang('de', ['pl']), 'de');
});
