// Zbiera wszystkie teksty do tłumaczenia i pilnuje, żeby każdy język był kompletny.
//   node scripts/i18n.mjs lista   -> wypisuje klucze z miejscem użycia
//   node scripts/i18n.mjs sprawdz -> sprawdza pliki i18n/*.json (kod błędu 1, gdy czegoś brakuje)
import fs from 'node:fs';
import { LANGS } from '../ui/i18n.js';
import { THEMES } from '../ui/theme-data.js';
import { CATEGORIES, DEFAULT_PROFILE } from '../engine/score.js';
import { GEAR } from '../engine/gear.js';
const R = new URL('../', import.meta.url), rd = (f) => fs.readFileSync(new URL(f, R), 'utf8'), js = (f) => JSON.parse(rd(f));
export function keys() {
  const K = new Map(), add = (k, where) => { if (k && typeof k === 'string' && /\p{L}/u.test(k) && !K.has(k)) K.set(k, where); };
  for (const f of ['ui/app.js', 'ui/popup.js', 'ui/toast.js', 'ui/lib.js', 'ui/qr.js', 'ui/i18n.js', 'main.js', 'engine/engine.js', 'engine/score.js', 'engine/adapters.js', 'engine/fetch.js', 'engine/ai.js', 'engine/detect.js', 'engine/parse.js', 'engine/phone.js', 'engine/update.js']) {
    const s = rd(f);
    for (const x of s.matchAll(/(?:\b(?:_|t|T|m|Msg|rich)\(|\.rich\()\s*'((?:[^'\\\n]|\\.)*)'/g)) add(x[1].replace(/\\'/g, "'"), f);
    for (const x of s.matchAll(/\b(?:(?:_|t|T)\.)?n\([^'\n]*?, '((?:[^'\\\n]|\\.)*\|(?:[^'\\\n]|\\.)*)'/g)) add(x[1], f);
    for (const x of s.matchAll(/(?:const PAGES|const PL_OK|export const LEVEL|const PER) = \{(.*?)\};/g)) if (f !== 'engine/adapters.js') for (const y of x[1].matchAll(/: '([^']+)'/g)) add(y[1], f === 'ui/i18n.js' ? 'stawka, {x} to kwota' : f);
  }
  for (const v of ['Czujka jest zainstalowana', 'Aplikacja działa w tle także po zamknięciu okna. Znajdziesz ją przy zegarze, czasem pod strzałką.', 'Uruchom Czujkę', 'Usunąć też zapisane oferty i ustawienia?']) add(v, 'instalator Windows');
  add(DEFAULT_PROFILE.about, 'domyślny opis użytkownika w ustawieniach, do edycji');
  for (const v of Object.values(CATEGORIES)) add(v, 'rodzaj pracy');
  for (const v of Object.values(GEAR)) add(v, 'sprzęt');
  for (const v of Object.values(THEMES)) add(v.name, 'nazwa motywu kolorów, gatunek ptaka');
  for (const v of ['Polska', 'Cały świat', 'Zdalnie', 'Online']) add(v, 'miejsce pracy');
  for (const s of js('data/zrodla.json')) { add(s.name, 'nazwa pilnowanej strony'); add(s.note, 'opis pilnowanej strony'); }
  for (const p of js('data/platformy.json')) for (const f of ['summary', 'payNote', 'payout', 'minPayout', 'notify', 'rulesNote', 'risk']) add(p[f], `platforma ${p.name}: ${f}`);
  for (const w of js('data/ostrzezenia.json')) add(w.reason, 'ostrzeżenie przed oszustwem');
  return K;
}
const ph = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join();
export function check(lang, dict, K = keys()) {
  const bad = [], forms = lang === 'uk' ? 3 : 2;
  for (const k of K.keys()) {
    const v = dict[k];
    if (typeof v !== 'string' || !v.trim()) { bad.push(['brak', k]); continue; }
    if (k.includes('|') && k.includes('{n}')) { const f = v.split('|'); if (f.length !== forms) bad.push(['liczba form ' + f.length, k]); else if (f.slice(1).some((x) => ph(x) !== ph(k.split('|')[1]))) bad.push(['pola {…} w formach', k, v]); }
    else { if (ph(v) !== ph(k)) bad.push(['pola {…}', k, v]); if (v.includes('|') !== k.includes('|')) bad.push(['znak |', k, v]); }
    if (lang !== 'pl' && /[ąęłńśźżĄĘŁŃŚŹŻ]/.test(v.replace(/zł|Łucz/g, '')) ) bad.push(['polskie litery', k, v]);
    if (/^\s|\s$|  /.test(v)) bad.push(['spacje', k, v]);
    if (/[.!?…:]$/.test(k) !== /[.!?…:]$/.test(v) && !/^\p{L}+\.$/u.test(k) && lang !== 'fr') bad.push(['znak na końcu', k, v]);
    if (lang === 'uk' && !/[а-яіїєґ]/i.test(v) && /\p{Ll}{4}/u.test(k) && k.split(' ').length > 2) bad.push(['nieprzetłumaczone', k, v]);
  }
  for (const k of Object.keys(dict)) if (!K.has(k)) bad.push(['zbędny klucz', k]);
  return bad;
}
if (process.argv[2] === 'lista') { const K = keys(); console.log(JSON.stringify([...K].map(([k, w]) => ({ k, w })), null, 0)); }
if (process.argv[2] === 'sprawdz') {
  const K = keys(); let n = 0;
  for (const l of Object.keys(LANGS)) if (l !== 'pl') { const b = fs.existsSync(new URL(`i18n/${l}.json`, R)) ? check(l, js(`i18n/${l}.json`), K) : [['brak pliku', l]]; n += b.length; for (const x of b.slice(0, Number(process.argv[3] ?? 15))) console.log(l, ...x.map((y) => String(y).slice(0, 160))); console.log(l, 'uwagi:', b.length); }
  console.log('kluczy:', K.size); process.exit(n ? 1 : 0);
}
if (process.argv[2] === 'numery') { let i = 0; for (const [k, w] of keys()) console.log(`${++i}\t${k.replace(/\n/g, '\\n')}\t[${w}]`); }
// Składa słownik z pliku { "numer": "tłumaczenie" }.
if (process.argv[2] === 'zloz') { const [, , , lang, file] = process.argv, d = JSON.parse(fs.readFileSync(file, 'utf8')), o = {}; let i = 0; // Numery pochodzą z listy, którą dostał tłumacz, nawet jeśli kod zdążył się zmienić.
  const L = process.argv[5] ?? '/tmp/i18n/klucze.tsv', list = fs.existsSync(L) ? fs.readFileSync(L, 'utf8').trim().split('\n').map((x) => x.split('\t')[1].replace(/\\n/g, '\n')) : [...keys().keys()];
  for (const k of list) { const v = d[++i]; if (typeof v === 'string') o[k] = v; } fs.writeFileSync(new URL(`i18n/${lang}.json`, R), JSON.stringify(o, null, 0).replace(/","/g, '",\n"').replace(/^\{/, '{\n').replace(/\}$/, '\n}') + '\n'); console.log(lang, Object.keys(o).length); }
// Teksty instalatora Windows we wszystkich językach, w zapisie NSIS.
if (process.argv[2] === 'instalator') {
  const N = { en: ['English', 'ENGLISH'], pl: ['Polish', 'POLISH'], de: ['German', 'GERMAN'], uk: ['Ukrainian', 'UKRAINIAN'], es: ['Spanish', 'SPANISH'], fr: ['French', 'FRENCH'], it: ['Italian', 'ITALIAN'], pt: ['PortugueseBR', 'PORTUGUESEBR'] };
  const T = { TYTUL: 'Czujka jest zainstalowana', OPIS: 'Aplikacja działa w tle także po zamknięciu okna. Znajdziesz ją przy zegarze, czasem pod strzałką.', URUCHOM: 'Uruchom Czujkę', USUNAC: 'Usunąć też zapisane oferty i ustawienia?' };
  const q = (s) => '"' + s.replace(/\$/g, '$$$$').replace(/"/g, '$\\"') + '"', D = Object.fromEntries(Object.keys(N).map((l) => [l, l === 'pl' ? {} : js(`i18n/${l}.json`)]));
  const out = Object.values(N).map(([n]) => `!insertmacro MUI_LANGUAGE "${n}"`);
  for (const [l, [, c]] of Object.entries(N)) for (const [id, k] of Object.entries(T)) out.push(`LangString ${id} \${LANG_${c}} ${q(D[l][k] ?? k)}`);
  fs.writeFileSync(process.argv[3], '\ufeff' + out.join('\n') + '\n');
}
