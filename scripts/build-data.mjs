// Składa pliki danych aplikacji z wyników badań (badania/*.json) i ręcznych decyzji.
import fs from 'node:fs';
const rd = (f) => JSON.parse(fs.readFileSync(new URL('../badania/' + f, import.meta.url), 'utf8')), wr = (f, d) => fs.writeFileSync(new URL('../data/' + f, import.meta.url), JSON.stringify(d, null, 1));
const feeds = Object.fromEntries(rd('feeds.json').map((x) => [x.id, x]));
const olx = { adapter: 'olx', not: ['prowizj', 'sprzeda', 'handlow', 'telemarket', 'fotowolt', 'ubezpiecz', '\\bmlm\\b', 'okien', 'okna', 'klientow b2b', 'leadow', 'finans', 'doradc', 'bez sufitu', 'inkasent', '\\bagent', 'przedstawiciel', 'kredyt', 'inwestyc', 'kierowc', 'dostawcz', 'opiekun', 'kosmet', 'fryzj', 'nieruchomosc'] };
const fl = { adapter: 'freelancer', gapSec: 8 };
const at = (item) => ({ type: 'html', html: { itemSelector: item, titleSelector: 'h3', urlSelector: 'a[href]', paySelector: 'p' }, not: ['\\brefer\\b', '\\bintroduce\\b', '\\bus[ -]based\\b', '^\\[?(us|uk)\\b', 'us & canadian', '\\bphd\\b', 'military', 'onet occupation'] });
// Skąd wziąć pełny opis oferty, gdy lista podaje sam tytuł.
const wk = (acc) => ({ type: 'json', match: 'workable\\.com/(?:[^/]+/)?j/([A-Za-z0-9]+)', url: `https://apply.workable.com/api/v2/accounts/${acc}/jobs/$1`, path: ['description', 'requirements', 'benefits'], gapSec: 20 });
const aitrainer = [
  { type: 'html', match: '^https://aitrainer\\.work/jobs/', select: 'main h2', heads: ['Before you apply', 'About this role', 'Requirements'], gapSec: 10 },
  { type: 'html', match: 'terac\\.com/opportunities/([\\w-]+)', url: 'https://terac.com/opportunities/$1', select: 'main', cut: 'Posted by Terac', gapSec: 15 },
  { type: 'html', match: 'mercor\\.com/.*(list_[\\w-]+)', url: 'https://work.mercor.com/jobs/$1', select: 'main article||main', cut: 'Contract and Payment Terms', closed: 'no longer accepting applications', gapSec: 15 },
];
// Testerzy gier czytają w ogłoszeniu o konsolach studia, których nie muszą mieć.
const studio = { gearOnly: ['camera', 'mic', 'headset'] };
const D = {
  'utest-projects': ['uTest: otwarte projekty', 'Projekty testowe uTest dostępne dla osób z Polski. Do udziału potrzebne jest darmowe konto.', { adapter: 'utest', everyMin: 10, bonus: 14 }],
  'workable-side-lqa': ['Side: testerzy gier', 'Testowanie językowe gier na zlecenie, także zdalnie.', { adapter: 'workable', full: true, everyMin: 60, bonus: 4, titleMust: ['tester', 'lqa', '\\bqa\\b', 'play ?test'], detail: wk('sideinc'), ...studio }],
  'workable-keywords': ['Keywords Studios: testerzy gier', 'Duża firma testująca gry. Ma biuro w Katowicach, więc część ofert jest na miejscu.', { adapter: 'workable', full: true, everyMin: 60, bonus: 4, titleMust: ['tester', 'lqa', 'playtest'], detail: wk('keywords-intl1'), ...studio }],
  'lever-lionbridge-poland': ['Lionbridge: zadania dla Polski', 'Płatne ankiety, nagrania i ocena danych dla AI.', { adapter: 'lever', full: true, everyMin: 20, bonus: 8 }],
  'userinterviews-studies': ['User Interviews: płatne badania', 'Rozmowy i testy produktów po angielsku. Na stronie badania sprawdź, czy przyjmuje osoby z Polski.', { type: 'html', render: true, everyMin: 20, bonus: 10, whole: true, html: { itemSelector: "a[href^='/projects/'][href$='/apply']:has(h2)", card: true, titleSelector: 'h2', urlSelector: "a[href^='/projects/'][href$='/apply']", paySelector: "aside, [role='complementary']", tagSelector: 'li', drop: "h2, aside, [role='complementary'], a, button" }, notRaw: ['\\b(TX|CA|NY|FL|USA?|UK)\\b'], not: [ 'deutschland', 'nurse', 'physician', 'medicare', 'in[- ]person'] }],
  'ashby-terac': ['Terac: płatne badania', 'Wywiady i badania. Większość jest dla USA, więc Czujka pokaże tylko szerzej dostępne.', { adapter: 'ashby', full: true, everyMin: 60, bonus: 0 }],
  'aitrainer-work-gigs': ['aitrainer.work: jednorazowe zadania', 'Zbiór krótkich zadań i ankiet z Terac i Mercor.', { ...at('article:has(h3):has(a[href])'), everyMin: 60, bonus: 6, full: true, detail: aitrainer }],
  'aitrainer-work-polish': ['aitrainer.work: praca z polskim', 'Zbiór ofert trenowania AI dla osób mówiących po polsku, z wielu platform. Stawki bywają szacunkowe.', { ...at("article:has(h3):has(a[href^='/jobs/'])"), everyMin: 60, bonus: 22, full: true, detail: aitrainer }],
  'lever-welo-poland': ['Welo Data: oferty dla Polski', 'Ocena i opisywanie danych dla AI.', { adapter: 'lever', full: true, everyMin: 20, bonus: 6 }],
  'lever-rws-trainai': ['RWS TrainAI', 'Projekty oceny danych i tekstów dużej firmy tłumaczeniowej.', { adapter: 'lever', team: 'TrainAI', full: true, everyMin: 45, bonus: 4 }],
  'ashby-lilt': ['LILT: trenowanie AI i języki', 'Zlecenia dla osób znających języki, także polski.', { adapter: 'ashby', full: true, everyMin: 360, maxMb: 25, bonus: 2 }],
  'ashby-10xteam': ['10x Team: trener AI na zlecenie', 'Praca 8–20 godzin w tygodniu przy ocenie odpowiedzi AI.', { adapter: 'ashby', full: true, everyMin: 120, bonus: -6, skipBoost: ['AI train*'] }],
  'greenhouse-meridial': ['Meridial: trener AI', 'Projekty firmy Invisible, często dostępne z całego świata.', { adapter: 'greenhouse', full: true, detail: { type: 'json', match: '(?:jobs/|gh_jid=)(\\d+)', url: 'https://boards-api.greenhouse.io/v1/boards/agency/jobs/$1', path: ['content'], gapSec: 10 }, everyMin: 60, bonus: 2, skipBoost: ['AI train*'] }],
  'workable-mindrift': ['Mindrift', 'Ocena i tworzenie danych dla AI.', { adapter: 'workable', full: true, everyMin: 180, bonus: 6, not: ['lab (test|report|result)', 'lab report', 'medical', 'in[- ]person'], detail: wk('toloka-ai') }],
  'workable-volga': ['Volga Partners: ocena AI i badania', 'Ocena odpowiedzi AI i płatne badania.', { adapter: 'workable', full: true, everyMin: 60, bonus: 2, detail: wk('volga-partners') }],
  'himalayas-annotation': ['Himalayas: opisywanie danych', 'Kontrakty zdalne otwarte dla Polski lub całego świata.', { adapter: 'himalayas', everyMin: 30, bonus: 2 }],
  'himalayas-ai-trainer': ['Himalayas: trener AI', 'Kontrakty m.in. z Mercor i Alignerr, otwarte dla Polski lub całego świata.', { adapter: 'himalayas', everyMin: 60, bonus: 2, gapSec: 10, skipBoost: ['AI train*'] }],
  'olx-dodatkowa-zdalna': ['OLX: praca dodatkowa zdalna', 'Ogłoszenia po polsku. Bez ofert prowizyjnych i sprzedażowych.', { ...olx, everyMin: 10, bonus: -5 }],
  'olx-tester-zdalna': ['OLX: zdalnie, tester', 'Ogłoszenia dla testerów.', { ...olx, everyMin: 30, bonus: 4, titleMust: ['tester', 'testow', '\\bgier\\b', '\\bgry\\b', '\\bqa\\b', 'ankiet'] }],
  'freelancer-proofreading-annotation': ['Freelancer: korekta, dane, transkrypcja', 'Drobne zlecenia po angielsku.', { ...fl, everyMin: 5, bonus: 2 }],
  'freelancer-testing': ['Freelancer: testowanie', 'Testy gier, stron i aplikacji.', { ...fl, everyMin: 10, bonus: 4 }],
  'freelancer-office': ['Freelancer: Excel i dane', 'Arkusze i wprowadzanie danych. Duża konkurencja.', { ...fl, everyMin: 10, bonus: -6 }],
  'freelancer-polish-language': ['Freelancer: zlecenia po polsku', 'Zlecenia napisane po polsku.', { ...fl, everyMin: 15, bonus: 12, lang: 'pl' }],
};
const olxUrl = (q) => `https://www.olx.pl/api/v1/offers/?offset=0&limit=40&category_id=4&query=${encodeURIComponent(q)}&sort_by=created_at:desc&filter_enum_workplace[0]=remote_work_possibility`;
const extra = [
  { id: 'olx-teksty', name: 'OLX: korekta i teksty zdalnie', category: 'gigs', lang: 'pl', type: 'json', url: olxUrl('korekta tekstów'), homepage: 'https://www.olx.pl/praca/q-korekta-tekst%C3%B3w/', note: 'Korekta, redakcja, przepisywanie, transkrypcje.', ...olx, everyMin: 30, bonus: 2, titleMust: ['korekt', 'redakc', 'redaktor', 'tekst', 'copywrit', 'przepis', 'transkry', 'tlumacz'] },
  { id: 'olx-dane', name: 'OLX: wprowadzanie danych zdalnie', category: 'gigs', lang: 'pl', type: 'json', url: olxUrl('wprowadzanie danych'), homepage: 'https://www.olx.pl/praca/q-wprowadzanie-danych/', note: 'Dane, Excel, przepisywanie.', ...olx, everyMin: 30, bonus: 2, titleMust: ['\\bdan(e|ych)\\b', 'excel', 'przepis', 'wprowadz', '\\bai\\b', 'anotac', 'adnotac'] },
];
const src = Object.entries(D).map(([id, [name, note, x]]) => { const f = feeds[id]; if (!f) throw new Error(id); return { id, name, category: f.category, lang: f.lang, type: 'json', url: f.url, homepage: f.homepage, note, ...x }; });
src.push(...extra); wr('zrodla.json', src);

const drop = new Set(['cloudresearch-connect', 'pawns']);
wr('platformy.json', rd('platforms.json').filter((p) => !drop.has(p.id)).map(({ polandSource, ...p }) => ({ ...p, sources: [...new Set([polandSource, ...(p.sources ?? [])].filter(Boolean))] })));
wr('ostrzezenia.json', rd('warnings.json').filter((w) => !/mturk|mechanical turk/.test(w.pattern)).map((w) => ({ pattern: w.pattern, reason: w.reason.replace(/ – /g, ': ') })));
const disc = Object.fromEntries(rd('discovery.json').map((x) => [x.id, x]));
wr('odkrywanie.json', [
  { id: 'aitrainer', name: 'aitrainer.work', mode: 'list', type: 'html', url: disc['disc-aitrainer-platforms'].url, category: 'ai', html: { itemSelector: "a[href^='/platforms/']:has(h3)", titleSelector: 'h3', urlSelector: ':self', textSelector: 'p' } },
  { id: 'github-ai', name: 'Lista platform AI na GitHubie', mode: 'list', type: 'markdown', section: '## Platforms', url: disc['disc-github-beyondlabs'].url, category: 'ai' },
  { id: 'hn-annotation', name: 'Hacker News', mode: 'mentions', type: 'json', itemsPath: 'hits', url: disc['disc-hn-annotation'].url, homepage: 'https://news.ycombinator.com/', fields: { id: 'objectID', title: 'title|story_title', url: 'url|story_url', description: 'story_text|comment_text', date: 'created_at' } },
  { id: 'hn-show', name: 'Hacker News (nowe serwisy)', mode: 'mentions', type: 'json', itemsPath: 'hits', url: disc['disc-hn-show'].url, homepage: 'https://news.ycombinator.com/', fields: { id: 'objectID', title: 'title', url: 'url', description: 'story_text', date: 'created_at' } },
]);
console.log(src.length, 'źródeł');

// Ten sam zestaw danych trafia na GitHuba, skąd zainstalowane aplikacje pobierają go bez instalacji.
import { createRequire } from 'node:module';
const A = createRequire(import.meta.url)('../data/aktualizacje.json'), g = (f) => JSON.parse(fs.readFileSync(new URL('../data/' + f, import.meta.url), 'utf8'));
fs.mkdirSync(new URL('../dane/', import.meta.url), { recursive: true });
// Do pakietu dokładamy tłumaczenia opisów stron, platform i ostrzeżeń.
const texts = new Set([...g('zrodla.json').flatMap((x) => [x.name, x.note]), ...g('platformy.json').flatMap((p) => [p.summary, p.payNote, p.payout, p.minPayout, p.notify, p.rulesNote, p.risk]), ...g('ostrzezenia.json').map((w) => w.reason)].filter(Boolean));
const I = new URL('../i18n/', import.meta.url), tr = {};
for (const f of fs.existsSync(I) ? fs.readdirSync(I).filter((x) => /^[a-z]{2}\.json$/.test(x)).sort() : []) tr[f.slice(0, 2)] = Object.fromEntries(Object.entries(JSON.parse(fs.readFileSync(new URL(f, I), 'utf8'))).filter(([k]) => texts.has(k)));
fs.writeFileSync(new URL('../dane/pakiet.json', import.meta.url), JSON.stringify({ wydanie: A.wydanie, minWersja: '0.4.0', sources: g('zrodla.json'), platforms: g('platformy.json'), warnings: g('ostrzezenia.json'), discovery: g('odkrywanie.json'), tr }, null, 1));
// Mały plik z samym numerem: aplikacja pobiera cały pakiet dopiero, gdy numer wzrośnie.
fs.writeFileSync(new URL('../dane/wydanie.json', import.meta.url), JSON.stringify({ wydanie: A.wydanie }) + '\n');
