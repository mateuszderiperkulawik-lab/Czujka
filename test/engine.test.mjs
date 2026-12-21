import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { Engine } from '../engine/engine.js';
import { parseSource } from '../engine/parse.js';
import { scoreOffer, findPay, DEFAULT_PROFILE, SUGGESTED } from '../engine/score.js';
// Ktoś, kto kliknął wszystkie propozycje słów.
const PROF = { about: '', boost: Object.values(SUGGESTED.boost).flat(), block: [] };
import { boardFrom, detectSource, isPublicHost } from '../engine/detect.js';
import { listed, mentions } from '../engine/discover.js';

import { makeT, LANGS } from '../ui/i18n.js';
const PL = makeT('pl'), P = (x) => PL.pay(x), tx = (l) => l.map((x) => PL(x));
const D = (f) => JSON.parse(fs.readFileSync(new URL('../data/' + f, import.meta.url)));
const SRC = Object.fromEntries(D('zrodla.json').map((s) => [s.id, s])), WARN = D('ostrzezenia.json');
// Useme blokuje czytniki, więc nie ma go w aplikacji, ale jego układ strony dobrze sprawdza odczyt HTML.
const U = { category: 'gigs', lang: 'pl', type: 'html', url: 'https://useme.com/pl/jobs/', html: { itemSelector: "article:has(a[href^='/pl/jobs/'])", titleSelector: "a[href^='/pl/jobs/']:not([href*='/category/'])", urlSelector: "a[href^='/pl/jobs/']:not([href*='/category/'])", paySelector: "[title='Budżet']" } };
SRC['useme-copywriting'] = { ...U, id: 'useme-copywriting', bonus: 10 }; SRC['useme-prace-biurowe'] = { ...U, id: 'useme-prace-biurowe', bonus: 12 };
const now = Date.now(), iso = (h) => new Date(now - h * 3600e3).toISOString();
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'czujka-'));
const res = (body, { status = 200, headers = {} } = {}) => new Response(status === 304 ? null : typeof body === 'string' ? body : JSON.stringify(body), { status, headers });

test('adaptery rozumieją prawdziwe próbki', () => {
  const lev = parseSource(JSON.stringify([{ id: 'a', text: 'Paid Online User Research Survey Polish Native Speakers', createdAt: 1796306370106, country: 'PL', categories: { commitment: 'Freelance / Independent Contractor', location: 'Poland', allLocations: ['Poland'] }, salaryRange: { currency: 'USD', interval: 'one-time', min: 27, max: 27 }, hostedUrl: 'https://jobs.eu.lever.co/lionbridge/a' }]), SRC['lever-lionbridge-poland']);
  assert.equal(P(lev[0].pay), '27 $ jednorazowo'); assert.equal(lev[0].location, 'Polska'); assert.equal(lev[0].date, 1796306370106);
  const fl = parseSource(JSON.stringify({ result: { projects: [{ id: 1, title: 'Proofread Business Word Document', seo_url: 'business-writing/Proofread', type: 'hourly', budget: { minimum: 750, maximum: 1250 }, currency: { code: 'INR', exchange_rate: 0.010833 }, time_submitted: 1797767353, language: 'en' }] } }), SRC['freelancer-proofreading-annotation']);
  assert.equal(P(fl[0].pay), '8,1–14 $ / h'); assert.equal(fl[0].date, 1797767353000); assert.equal(fl[0].url, 'https://www.freelancer.com/projects/business-writing/Proofread');
  const olx = parseSource(JSON.stringify({ data: [{ id: 1, title: 'Partner handlowy', url: 'https://www.olx.pl/a', created_time: iso(1), params: [{ key: 'remuneration_system', value: { key: 'commission_only' } }] }, { id: 2, title: 'Wprowadzanie danych', url: 'https://www.olx.pl/b', created_time: iso(1), description: '<p>Praca</p>', params: [{ key: 'salary', value: { from: 2000, to: 4000, currency: 'PLN', type: 'monthly' } }] }] }), SRC['olx-dodatkowa-zdalna']);
  assert.equal(olx.length, 1); assert.equal(P(olx[0].pay), '2000–4000 zł / mies.');
  const ut = parseSource(JSON.stringify([{ id: 1, slug: 'es', title: 'X [España]', state: 'published', countries: ['Spain'] }, { id: 2, slug: 'pl', title: 'Game test', state: 'published', published_at: iso(2), countries: ['Poland', 'Spain'], content: 'Earn $15' }, { id: 3, slug: 'old', title: 'Game', state: 'archived', countries: ['Poland'] }]), SRC['utest-projects']);
  assert.deepEqual(ut.map((x) => x.url), ['https://www.utest.com/projects/pl']);
  const wk = parseSource(JSON.stringify({ jobs: [{ title: 'Polish Game Tester', shortcode: 'A', url: 'https://apply.workable.com/j/A', published_on: '2026-12-18', country: 'France', telecommuting: true }, { title: 'Polish Game Tester', shortcode: 'B', url: 'https://apply.workable.com/j/B', published_on: '2026-12-18', country: 'Poland', telecommuting: true }] }), SRC['workable-side-lqa']);
  assert.equal(wk.length, 1); assert.equal(wk[0].url, 'https://apply.workable.com/j/B'); assert.equal(wk[0].location, 'Polska');
  const hi = parseSource(JSON.stringify({ jobs: [{ guid: 'https://himalayas.app/a', title: 'AI Trainer', employmentType: 'Contractor', pubDate: 1796293147, locationRestrictions: [], minSalary: 20, maxSalary: 40, currency: 'USD', salaryPeriod: 'hourly' }, { guid: 'https://himalayas.app/b', title: 'B', employmentType: 'Contractor', locationRestrictions: ['India'] }] }), SRC['himalayas-ai-trainer']);
  assert.equal(hi.length, 1); assert.equal(P(hi[0].pay), '20–40 $ / h');
});

test('strony HTML: Useme, aitrainer, User Interviews', () => {
  const us = parseSource(`<main><article><a href="/pl/jobs/category/x,1/">Copywriting</a><h2><a href="/pl/jobs/korekta-ksiazki,148816/">Korekta językowa książki dla dzieci</a></h2><p>Szukam korektora…</p><div title="Budżet">300,00 PLN</div><span>Znika za 8 dni</span></article></main>`, SRC['useme-copywriting']);
  assert.equal(us[0].url, 'https://useme.com/pl/jobs/korekta-ksiazki,148816/'); assert.equal(P(us[0].pay), '300,00 PLN'); assert.match(us[0].title, /^Korekta/);
  const at = parseSource(`<article><a href="/jobs/mercor/bilingual"><h3>Bilingual Polish Generalist</h3></a><p>$40-44<button>?</button></p><p>/hr</p><a href="/jobs/polish">Polish</a></article>`, SRC['aitrainer-work-polish']);
  assert.equal(at[0].url, 'https://aitrainer.work/jobs/mercor/bilingual'); assert.equal(P(at[0].pay), '40–44 $');
  const ui = parseSource(`<div><div class="c"><a href="/projects/Yr7/apply"><h2>40 minute Android Playtest</h2></a><aside>$15</aside></div><div class="c"><a href="/projects/Zz/apply"><h2>Survey</h2></a></div></div>`, SRC['userinterviews-studies']);
  assert.equal(ui.length, 2); assert.equal(ui[0].title, '40 minute Android Playtest'); assert.equal(P(ui[0].pay), '15 $');
});

test('RSS i Atom, także z podwójnie zakodowanym HTML', () => {
  const s = { id: 'r', type: 'rss', url: 'https://x.pl/feed' };
  const r = parseSource('<?xml version="1.0"?><rss><channel><title>t</title><item><title><![CDATA[Tester & gracz]]></title><link>https://x.pl/1?utm_source=rss</link><description>&lt;p&gt;Opis &amp;amp; więcej&lt;/p&gt;</description><pubDate>Sun, 20 Dec 2026 05:51:14 +0200</pubDate></item></channel></rss>', s);
  assert.equal(r[0].title, 'Tester & gracz'); assert.equal(r[0].text, 'Opis & więcej'); assert.ok(r[0].date);
  const a = parseSource('<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>t3_1</id><title>[TASK] Proofread</title><link href="https://x.pl/2"/><updated>2026-12-20T10:00:00+00:00</updated><content type="html">&lt;b&gt;hej&lt;/b&gt;</content></entry></feed>', s);
  assert.equal(a[0].url, 'https://x.pl/2'); assert.equal(a[0].text, 'hej');
  assert.equal(parseSource('<rss><channel><item><title>x</title><link>javascript:alert(1)</link></item></channel></rss>', s).length, 0);
});

const sc = (title, src = 'freelancer-proofreading-annotation', x = {}) => scoreOffer({ title, text: '', tags: '', location: '', pay: '', date: now, ...x }, SRC[src], { warnings: WARN, now, profile: PROF });
test('ocena: dobre oferty przechodzą próg, złe nie', () => {
  const good = [['Paid Online User Research Survey Polish Native Speakers', 'lever-lionbridge-poland', { location: 'Polska', pay: '27 $ jednorazowo' }], ['Korekta językowa polskiej książki dla dzieci (ok. 35 tys. znaków)', 'useme-copywriting', { pay: '300,00 PLN' }], ['40 minute - Android Playtest Opportunity', 'userinterviews-studies', { pay: '$15' }], ['Game Tester needed for indie game', 'freelancer-testing', { pay: '20–50 $' }], ['Bilingual Polish Generalist Expert — AI Safety', 'aitrainer-work-polish', { pay: '$40-44' }], ['Wprowadzanie danych do Excela', 'useme-prace-biurowe', { pay: '250,00 PLN' }], ['Polish LQA Tester - Freelance Remote', 'workable-side-lqa', { location: 'Polska' }]];
  const bad = [['Remote Audio Tasks – German Language', 'lever-lionbridge-poland', { location: 'Polska' }], ['Native-level Malay listener — pronunciation check', undefined, {}], ['Senior Backend Engineer', 'ashby-terac', { location: 'United States', tags: 'Full time' }], ['Surgeon - AI trainer', 'ashby-10xteam', {}], ['Data entry clerk (US only)', 'freelancer-office', {}], ['[FOR HIRE] I will do data entry', undefined, {}], ['Tester - opłata rejestracyjna 50 zł, napisz na Telegram', 'olx-tester-zdalna', {}], ['Napisanie pracy magisterskiej z korektą', 'useme-copywriting', { pay: '1500 PLN' }]];
  for (const [t, s, x] of good) assert.ok(sc(t, s, x).score >= 58, `${t}: ${JSON.stringify(sc(t, s, x))}`);
  for (const [t, s, x] of bad) assert.ok(sc(t, s, x).score < 58, `${t}: ${JSON.stringify(sc(t, s, x))}`);
  assert.equal(scoreOffer({ title: 'Krypto tester', text: '', tags: '' }, SRC['olx-tester-zdalna'], { profile: { ...DEFAULT_PROFILE, block: ['krypto'] }, warnings: [] }).score, 0);
  assert.equal(findPay('Dam 50 zł / h za testy'), '50 zł / h'); assert.equal(findPay('$10-$20 per hour'), '$10-$20 per hour'); assert.equal(findPay('brak'), '');
});

const mini = (over = {}) => ({ id: 's1', name: 'Źródło', category: 'testing', lang: 'en', type: 'json', url: 'https://a.example.com/api', homepage: 'https://a.example.com', fields: { id: 'id', title: 'title', url: 'https://a.example.com/{id}', date: 'd' }, everyMin: 5, ...over });
const make = (fetchFn, o = {}) => { const e = new Engine({ dir: o.dir ?? tmp(), fetchFn, gapMs: 0, getKey: o.getKey, builtin: { sources: [mini(o.src)], platforms: [], warnings: WARN, discovery: o.discovery ?? [] } }); e.settings.discover.on = false; e.settings.quiet.on = false; e.notes = []; e.on('notify', (n) => e.notes.push(n)); return e; };
const items = (...n) => n.map((i) => ({ id: i, title: `Game tester Polish numer ${i}`, d: iso(1) }));

test('pierwsze sprawdzenie nie powiadamia, kolejne powiadamia raz', async () => {
  let list = items(1, 2); const e = make(async () => res(list));
  await e.poll(e.sources()[0]); assert.equal(e.notes.length, 0); assert.equal(e.state.offers.length, 2);
  list = items(3, 1, 2); await e.poll(e.sources()[0]); assert.equal(e.notes.length, 1); assert.equal(e.notes[0].offers[0].url, 'https://a.example.com/3');
  await e.poll(e.sources()[0]); assert.equal(e.notes.length, 1);
  list = items(...Array.from({ length: 9 }, (_, i) => 10 + i)); await e.poll(e.sources()[0]);
  assert.equal(e.notes[1].offers.length, 3); assert.equal(e.notes[1].more, 6);
});
test('po ponownym uruchomieniu pamięta, co już było', async () => {
  const dir = tmp(); let list = items(1); const a = make(async () => res(list), { dir });
  await a.poll(a.sources()[0]); a.stop();
  list = items(2, 1); const b = make(async () => res(list), { dir }); await b.poll(b.sources()[0]);
  assert.equal(b.notes.length, 1); assert.equal(b.notes[0].all.length, 1);
  fs.writeFileSync(path.join(dir, 'stan.json'), '{zepsuty'); b.stop();
  fs.writeFileSync(path.join(dir, 'stan.json'), '{zepsuty'); const c = make(async () => res(list), { dir }); assert.ok(c.state.offers.length >= 1);
});
test('429, błędy i brak sieci: czeka, a nie męczy serwisu', async () => {
  let mode = 429; const e = make(async () => { if (mode === 'off') throw new Error('net::ERR_INTERNET_DISCONNECTED'); return res('x', { status: mode, headers: { 'retry-after': '1800' } }); });
  const s = e.sources()[0]; await e.poll(s); assert.ok(e.rt('s1').nextAt - Date.now() >= 1790e3); assert.match(PL(e.rt('s1').error), /rzadsze/);
  mode = 500; await e.poll(s); await e.poll(s); assert.equal(e.rt('s1').fails, 3); assert.equal(e.view().status.broken, 1);
  mode = 'off'; await e.poll(s); assert.equal(e.rt('s1').fails, 3); assert.equal(e.view().status.offline, true);
});
test('304 nie psuje listy, a pełna lista usuwa nieaktualne oferty', async () => {
  let list = items(1, 2), code = 200; const e = make(async (_u, o) => (code === 304 ? (assert.equal(o.headers['If-None-Match'], 'v1'), res('', { status: 304 })) : res(list, { headers: { etag: 'v1' } })), { src: { full: true } });
  const s = e.sources()[0]; await e.poll(s); code = 304; await e.poll(s); assert.equal(e.view().offers.length, 2);
  code = 200; list = items(2); await e.poll(s); assert.deepEqual(e.view().offers.map((o) => o.url), ['https://a.example.com/2']);
});
test('cisza nocna wstrzymuje i oddaje zbiorczo', async () => {
  let list = items(1); const e = make(async () => res(list)); const s = e.sources()[0]; await e.poll(s);
  e.settings.quiet = { on: true, from: '00:00', to: '23:59' }; list = items(1, 2, 3); await e.poll(s); assert.equal(e.notes.length, 0); assert.equal(e.held.length, 2);
  e.settings.quiet.on = false; e.releaseHeld(); assert.equal(e.held.length, 0); assert.equal(e.notes.length, 1); assert.equal(e.notes[0].more, 1);
  assert.equal(((q) => { e.settings.quiet = q; return e.inQuiet(new Date(2026, 0, 1, 23, 0)); })({ on: true, from: '22:30', to: '07:30' }), true);
  assert.equal(e.inQuiet(new Date(2026, 0, 1, 12, 0)), false);
});
test('telefon: wysyła klikalne powiadomienie i nie dubluje', async () => {
  let list = items(1); const sent = []; let log = '';
  const e = make(async (u, o) => { if (u.startsWith('https://ntfy.sh')) { if (o?.method === 'POST') { sent.push(JSON.parse(o.body)); return res({}); } return res(log); } return res(list); });
  e.settings.phone.on = true; const s = e.sources()[0]; await e.poll(s); list = items(1, 2); await e.poll(s); await new Promise((r) => setTimeout(r, 30));
  assert.equal(sent.length, 1); assert.equal(sent[0].click, 'https://a.example.com/2'); assert.match(sent[0].topic, /^czujka-/);
  log = JSON.stringify({ click: 'https://a.example.com/3' }); list = items(1, 2, 3); await e.poll(s); await new Promise((r) => setTimeout(r, 30)); assert.equal(sent.length, 1);
});
test('uczenie: ukrywanie obniża podobne oferty', async () => {
  const e = make(async () => res(items(1))); await e.poll(e.sources()[0]); const before = e.state.offers[0].score;
  for (let i = 0; i < 5; i++) { const o = { ...e.state.offers[0], id: 'x' + i, learned: null, status: 'seen' }; e.state.offers.push(o); e.setStatus(o.id, 'hidden'); }
  e.rescore(); assert.ok(e.state.offers[0].score < before);
});
test('Gemini: paczka, limit dzienny i powiadomienie po podwyższeniu oceny', async () => {
  let calls = 0; const e = make(async (u) => { if (u.includes('generativelanguage')) { if (u.includes('models?')) return res({ models: [{ name: 'models/gemini-3.1-flash-lite', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }); calls++; return res({ candidates: [{ content: { parts: [{ text: '[{"n":0,"s":95,"p":"Warto"}]' }] } }], usageMetadata: { totalTokenCount: 700 } }); } return res([]); }, { getKey: () => 'k' });
  e.settings.ai.daily = 1; const o = { id: 'o', sourceId: 's1', sourceName: 'Z', title: 'Zadanie', text: '', score: 50, level: 'maybe', warn: [], why: [], against: [], status: 'new', foundAt: Date.now() };
  e.state.offers.push(o); e.announce([o]); assert.equal(e.notes.length, 0); await e.runAi(true);
  assert.equal(calls, 1); assert.equal(o.score, 77); assert.equal(e.notes.length, 1); assert.equal(e.ai.modelName, 'gemini-3.1-flash-lite'); assert.equal(e.ai.ready, false); assert.equal(e.state.ai.tokens, 700);
});
test('dodawanie stron: RSS, tablica firmy, lista odnośników, logowanie, adres lokalny', async () => {
  const pages = { 'https://blog.example.org/zlecenia': '<html><head><title>Zlecenia | X</title><link rel="alternate" type="application/rss+xml" href="/feed"></head></html>', 'https://blog.example.org/feed': '<rss><channel><title>F</title><item><title>a</title><link>https://blog.example.org/1</link></item></channel></rss>', 'https://boards-api.greenhouse.io/v1/boards/acme/jobs': '{"jobs":[]}', 'https://lista.example.net/oferty': '<title>Lista</title>' + Array.from({ length: 7 }, (_, i) => `<a href="/oferta/${i}">Zadanie testowe numer ${i}</a>`).join(''), 'https://login.example.com/': '<title>Panel</title><meta name="description" content="Opis"><form></form>' };
  const f = async (u) => (pages[u] ? res(pages[u], { headers: { 'content-type': 'text/html' } }) : res('', { status: 404 }));
  assert.equal((await detectSource('blog.example.org/zlecenia', { fetchFn: f })).source.url, 'https://blog.example.org/feed');
  assert.equal((await detectSource('https://job-boards.greenhouse.io/acme/jobs/1', { fetchFn: f })).source.adapter, 'greenhouse');
  assert.equal((await detectSource('https://lista.example.net/oferty', { fetchFn: f })).source.type, 'links');
  assert.equal((await detectSource('https://login.example.com/', { fetchFn: f })).source, null);
  await assert.rejects(detectSource('http://192.168.0.1/admin', { fetchFn: f }), /adres/); assert.equal(isPublicHost('http://localhost:80'), false);
  assert.equal(boardFrom('https://jobs.eu.lever.co/lionbridge').url, 'https://api.eu.lever.co/v0/postings/lionbridge?mode=json');
  const e = make(f); const r = await e.importText('Oto lista:\n```json\n[{"name":"Lista","url":"https://lista.example.net/oferty","category":"testing","note":"ok"},{"name":"P","url":"https://login.example.com/","category":"surveys"},{"url":"https://nic.example.com/"}]\n```');
  assert.deepEqual([r.watched, r.listed, r.failed.length, r.total], [1, 1, 1, 3]); assert.equal(e.catalog.sources[0].category, 'testing');
  assert.equal((await e.addSite('https://lista.example.net/oferty')).status, 'dup');
});
test('odkrywanie: spisy i wzmianki, bez znanych i bez kasyn', async () => {
  const md = '# x\n[Nie](https://nie.example.com)\n## Platforms\n| Name | What |\n|---|---|\n| [Nowa](https://rev.example.com/nowa) | Paid annotation | $10 |\n| [Prolific](https://rev.example.com/p) | Studies | $8 |\n## Koniec\n| [Zła](https://z.example.com) | a | b |';
  assert.deepEqual(listed(md, { type: 'markdown', section: '## Platforms' }).map((x) => x.name), ['Nowa', 'Prolific']);
  const hn = { hits: [1, 2].map((i) => ({ objectID: i, story_title: 'Paid tasks ' + i, comment_text: `I earn from paid annotation tasks at <a href="https:&#x2F;&#x2F;www.dobra-platforma.com&#x2F;x">https:&#x2F;&#x2F;www.dobra-platforma.com&#x2F;x</a> and casino` + (i === 1 ? '' : '') })) };
  const src = D('odkrywanie.json').find((x) => x.id === 'hn-annotation');
  assert.ok(mentions(JSON.stringify(hn), src).some((m) => m.url.startsWith('https://www.dobra-platforma.com')));
  hn.hits.forEach((h) => { h.comment_text = h.comment_text.replace(' and casino', ''); });
  const f = async (u) => (u.includes('readme') ? res(md) : u.includes('algolia') ? res(hn) : u === 'https://www.dobra-platforma.com/' ? res('<title>Dobra Platforma</title><meta name="description" content="Get paid for annotation tasks">') : res('', { status: 404 }));
  const e = make(f, { discovery: [{ id: 'gh', name: 'GH', mode: 'list', type: 'markdown', section: '## Platforms', url: 'https://raw.githubusercontent.com/readme', category: 'ai' }, src] });
  e.builtin.platforms.push({ id: 'prolific', name: 'Prolific', url: 'https://www.prolific.com' });
  const n = await e.discover(true); assert.deepEqual(e.view().found.map((x) => x.name).sort(), ['Dobra Platforma', 'Nowa']); assert.equal(n, 2);
  assert.equal(await e.discover(true), 0); e.acceptFound(e.view().found[0].id); assert.equal(e.view().found.length, 1); e.ignoreFound(e.view().found[0].id); assert.equal(await e.discover(true), 0);
});

test('przegląd: polish jako czasownik, języki obce po polsku, OLX bez dopasowania', () => {
  for (const [t, src] of [['Edit & polish my English manuscript'], ['Nail Polish product photos'], ['Tłumacz języka niemieckiego', 'useme-copywriting'], ['Tłumaczenie z polskiego na niemiecki', 'useme-copywriting']]) assert.ok(!sc(t, src).why.some((w) => /Polski|po polsku/.test(PL(w))) || sc(t, src).score < 58, t + JSON.stringify(sc(t, src)));
  for (const t of ['Kosmetyczka', 'Kierowca kat. B', 'Opiekunka do dziecka', 'Agent nieruchomości']) assert.ok(sc(t, 'olx-dodatkowa-zdalna', { location: 'Zdalnie', pay: '2000–4000 zł / mies.', tags: 'Praca dodatkowa' }).score < 58, t + JSON.stringify(sc(t, 'olx-dodatkowa-zdalna', { location: 'Zdalnie', pay: 'x', tags: 'Praca dodatkowa' })));
  for (const t of ['Wprowadzanie danych, praca zdalna', 'Tester gier z domu', 'Korekta tekstów']) assert.ok(sc(t, 'olx-dodatkowa-zdalna', { location: 'Zdalnie', tags: 'Praca dodatkowa' }).score >= 58, t);
  assert.ok(sc('Proofread our blog', undefined, { text: 'We are a US based company looking for help' }).score >= 58);
  assert.equal(findPay('Mam 3 zlecenia'), ''); assert.equal(findPay('Zapłacę 120 zł za całość'), '120 zł');
  assert.ok(!sc('Offers page tester').against.some((x) => /szuka pracy/.test(PL(x))));
  for (const t of ['AI Writing Evaluator - Polish', 'Polish Language Reviewer', 'Translate English to Polish', 'Native Polish speakers wanted']) assert.ok(tx(sc(t).why).includes('Dla osób mówiących po polsku'), t);
  for (const [t, s, x] of [['Entry-Level AI Data Rater - Swedish (Poland)', 'lever-welo-poland', { location: 'Polska', pay: '10 $ / h' }], ['Polish AI Hebrew-English Book Translation', undefined, { pay: '250–750 $' }], ['Mainland China & Russia Labor and Payroll Compliance SME - AI Evaluator', 'workable-volga', { location: 'Polska' }], ['DevOps Lead - AI Trainer - Freelance', 'ashby-10xteam', { location: 'Polska' }], ['Search Engine Evaluator - English (India)', 'lever-rws-trainai', { location: 'New Delhi, Mumbai' }], ['Mass Communication Research Paper', undefined, { pay: '135 $' }]]) assert.ok(sc(t, s, x).score < 58, t + JSON.stringify(sc(t, s, x)));
  assert.ok(sc('LQA Game Tester (Polish) - Freelance Remote', 'workable-side-lqa', { location: 'Portugal' }).score >= 58);
});
test('przegląd: oferty z ciszy nocnej i kolejka telefonu przeżywają restart', async () => {
  const dir = tmp(); let list = items(1), down = true; const sent = [];
  const f = async (u, o) => { if (u.startsWith('https://ntfy.sh')) { if (o?.method !== 'POST') return res(''); if (down) throw new Error('timeout'); sent.push(JSON.parse(o.body)); return res({}); } return res(list); };
  const a = make(f, { dir }); a.settings.phone.on = true; await a.poll(a.sources()[0]);
  a.settings.quiet = { on: true, from: '00:00', to: '23:59' }; list = items(1, 2); await a.poll(a.sources()[0]); a.stop();
  const b = make(f, { dir }); assert.equal(b.held.length, 1); b.settings.phone.on = true; b.releaseHeld(); assert.equal(b.notes.length, 1);
  await new Promise((r) => setTimeout(r, 30)); assert.equal(sent.length, 0); assert.equal(b.state.phoneQ.length, 1); assert.match(PL(b.phoneError), /czas/); b.stop();
  down = false; const c = make(f, { dir }); c.settings.phone.on = true; await c.drainPhone(); assert.equal(sent.length, 1); assert.equal(c.state.phoneQ.length, 0);
});
test('przegląd: powtarzany tytuł, pusta strona, martwa domena, zapisane, ponowna ocena', async () => {
  let list = items(1); const e = make(async () => res(list)); const s = e.sources()[0]; await e.poll(s);
  for (const i of [2, 3, 4]) { for (const k of Object.keys(e.state.urls)) e.state.urls[k] -= 3 * 864e5; list = [{ id: i, title: 'Game tester Polish numer 1', d: iso(1) }]; await e.poll(s); }
  assert.equal(e.notes.length, 3);
  let html = '<p>Just a moment…</p>'; const h = make(async () => res(html), { src: { type: 'html', html: { itemSelector: 'article', titleSelector: 'h3', urlSelector: 'a' } } }); const hs = h.sources()[0];
  await h.poll(hs); assert.equal(h.rt('s1').ready, false); assert.match(PL(h.rt('s1').error), /listy ofert/);
  html = '<article><a href="/1"><h3>Polish game tester</h3></a></article>'; await h.poll(hs); assert.equal(h.notes.length, 0); html = '<p>x</p>'; await h.poll(hs); assert.equal(h.rt('s1').fails, 1);
  const d = make(async () => { throw new Error('net::ERR_NAME_NOT_RESOLVED'); }); d.isOnline = () => true; await d.poll(d.sources()[0]); assert.equal(d.rt('s1').fails, 1); assert.equal(d.offline, false);
  const o = e.state.offers[0]; e.setStatus(o.id, 'saved'); e.setStatus(o.id, 'opened'); assert.equal(o.saved, true); e.setStatus(o.id, 'unsaved'); assert.equal(o.saved, false);
  Object.assign(o, { rawPay: '27 $ jednorazowo', adj: [{ d: -30, t: 'Praca na miejscu, nie z domu' }] }); e.rescore(); assert.equal(P(o.pay), '27 $ jednorazowo'); assert.ok(tx(o.against).includes('Praca na miejscu, nie z domu'));
});
test('po aktualizacji oferty są oceniane od nowa', async () => {
  const dir = tmp(); const a = make(async () => res(items(1)), { dir }); await a.poll(a.sources()[0]); a.state.offers[0].score = 5; a.state.offers[0].level = 'none'; a.state.version = '1'; assert.equal(a.view().offers.length, 0); a.stop();
  const b = new Engine({ dir, fetchFn: async () => res([]), version: '2', builtin: { sources: [mini()], platforms: [], warnings: WARN, discovery: [] } }); assert.ok(b.state.offers[0].score > 50); assert.equal(b.view().offers.length, 1); b.stop();
});
test('przegląd: komentarze HTML nie zawieszają sprawdzania adresu', async () => {
  const t = Date.now(); await detectSource('https://zla.example.org/', { fetchFn: async () => res('<!-- a -->'.repeat(5000) + '<'.repeat(200000), { headers: { 'content-type': 'text/html' } }) }).catch(() => {}); assert.ok(Date.now() - t < 4000, String(Date.now() - t));
});
import { findGear, missingGear } from '../engine/gear.js';
import { newer, cleanPack, checkRelease, download } from '../engine/update.js';
import { createHash } from 'node:crypto';
test('sprzęt: rozpoznaje wymagania, przeczenia i alternatywy', () => {
  const ids = (t, x = '') => findGear(t, x).map((g) => g.id + (g.sure ? '' : '?')).sort().join();
  assert.equal(ids('Usability test', 'You need a webcam and a microphone.'), 'camera,mic');
  assert.equal(ids('Ankieta', 'Nie potrzebujesz kamerki ani nic więcej'), '');
  assert.equal(ids('Survey', 'No camera or microphone required'), ids('Survey', 'No camera or microphone required'));
  assert.ok(!ids('Survey', 'No camera required').includes('camera'));
  assert.equal(ids('Remote Audio Tasks – Polish Language'), 'mic?'); assert.equal(ids('Record POV Videos with Your Phone'), 'camera?,phone');
  assert.equal(ids('40 minute - Android Playtest Opportunity'), 'android'); assert.equal(ids('Test gry', 'Wymagane słuchawki i mikrofon, PS5 lub Xbox'), 'headset,mic,playstation,xbox');
  assert.equal(ids('Korekta książki dla dzieci'), ''); assert.equal(ids('Wymiana okien', 'windows and doors'), '');
  const both = findGear('Test', 'iOS or Android phone'); assert.deepEqual(both, [{ id: 'phone', sure: true }]); assert.equal(missingGear(both, { iphone: true }).length, 0); assert.equal(missingGear(both, {}).length, 1); assert.equal(missingGear(both, null).length, 0);
  const o = { title: 'Game tester', text: 'Android phone required', tags: '', location: '', pay: '', date: now };
  const a = scoreOffer(o, SRC['freelancer-testing'], { warnings: [] }), b = scoreOffer(o, SRC['freelancer-testing'], { warnings: [], have: { iphone: true } }); assert.ok(a.score - b.score >= 25); assert.ok(tx(b.against).some((x) => /Androidem/.test(x)));
});
test('aktualizacje: wersje, pochodzenie pliku, suma kontrolna, sprawdzanie listy stron', async () => {
  assert.ok(newer('1.10.0', '1.9.9')); assert.ok(newer('v1.1', '1.0.2')); assert.ok(!newer('1.0.2', '1.0.2')); assert.ok(!newer('1.0.1', '1.0.2'));
  const bytes = Buffer.from('instalator'), sum = createHash('sha256').update(bytes).digest('hex');
  const rel = (x = {}) => ({ tag_name: 'v1.2.0', body: 'Zmiany', assets: [{ name: 'Czujka-Windows.exe', size: bytes.length, digest: 'sha256:' + sum, browser_download_url: 'https://github.com/ktos/czujka/releases/download/v1.2.0/Czujka-Windows.exe', ...x }] });
  const f = (d) => async (u) => (u.includes('api.github') ? res(d) : new Response(bytes)), arg = { repo: 'ktos/czujka', version: '1.1.0', platform: 'win32' };
  const r = await checkRelease({ ...arg, fetchFn: f(rel()) }); assert.equal(r.version, '1.2.0');
  assert.equal(await checkRelease({ ...arg, version: '1.2.0', fetchFn: f(rel()) }), null);
  assert.equal(await checkRelease({ ...arg, fetchFn: f(rel({ browser_download_url: 'https://zly.example.com/Czujka-Windows.exe' })) }), null);
  const got = []; await download(r, { fetchFn: f(rel()), sink: async (b) => got.push(b) }); assert.equal(Buffer.concat(got).toString(), 'instalator');
  await assert.rejects(download({ ...r, sha256: 'a'.repeat(64) }, { fetchFn: f(rel()), sink: async () => {} }), /uszkodzony/); await assert.rejects(download({ ...r, sha256: null }, { fetchFn: f(rel()), sink: async () => {} }), /sumy/);
  const pack = JSON.parse(fs.readFileSync(new URL('../dane/pakiet.json', import.meta.url)));
  const p = cleanPack({ ...pack, wydanie: 7 }, '0.4.0'); assert.equal(p.sources.length, pack.sources.length); assert.equal(p.platforms.length, pack.platforms.length); assert.equal(p.discovery.length, pack.discovery.length);
  assert.equal(cleanPack({ ...pack, minWersja: '9.0.0' }, '0.4.0'), null); assert.throws(() => cleanPack({ ...pack, sources: [{ id: 'x1', url: 'http://localhost/', category: 'ai', type: 'json' }] }, '0.4.0'), /niepełna/);
  const dir = tmp(); const e = new Engine({ dir, fetchFn: async () => res([]), builtin: { wydanie: 1, sources: [mini()], platforms: [], warnings: [], discovery: [] } }); e.settings.paused = true; e.applyPack(p); assert.ok(e.sources().length > 5); e.stop();
  const e2 = new Engine({ dir, fetchFn: async () => res([]), builtin: { wydanie: 1, sources: [mini()], platforms: [], warnings: [], discovery: [] } }); assert.equal(e2.builtin.wydanie, 7);
  const e3 = new Engine({ dir, fetchFn: async () => res([]), builtin: { wydanie: 9, sources: [mini()], platforms: [], warnings: [], discovery: [] } }); assert.equal(e3.sources().length, 1);
});

test('„Sprawdź teraz”: postęp, wynik i szacunek dla serwisu, który prosił o przerwę', async () => {
  let list = items(1); const urls = [];
  const e = new Engine({ dir: tmp(), gapMs: 0, fetchFn: async (u) => { urls.push(u); return u.includes('c.example') ? res('', { status: 500 }) : res(list); }, builtin: { sources: [mini(), mini({ id: 's2', url: 'https://b.example.com/api' }), mini({ id: 's3', url: 'https://c.example.com/api' })], platforms: [], warnings: [], discovery: [] } });
  e.settings.discover.on = false; for (const s of e.sources()) await e.poll(s); for (const r of Object.values(e.state.src)) r.lastTry = 0;
  Object.assign(e.rt('s2'), { limited: true, hold: Date.now() + 1e6, nextAt: Date.now() + 1e6 }); urls.length = 0; list = items(1, 2);
  e.checkNow(); assert.equal(e.view().status.round.total, 2); assert.equal(e.view().status.round.active, true);
  for (let i = 0; i < 60 && e.round.active; i++) await new Promise((r) => setTimeout(r, 50));
  const r = e.view().status.round; assert.deepEqual([r.active, r.done, r.good, r.errors], [false, 2, 1, 1]); assert.ok(!urls.some((u) => u.includes('b.example')));
  e.checkNow(); assert.equal(e.view().status.round.total, 0); e.stop();
});
import { detailFor, detailText } from '../engine/details.js';
test('pełny opis: wymagania z treści oferty trafiają do powiadomienia i na listę', async () => {
  const long = 'We are looking for people who like talking. '.repeat(8);
  const src = { ...mini({ fields: { id: 'id', title: 'title', url: 'url', date: 'date' } }), detail: { type: 'json', match: 'jobs/(\\d+)', url: 'https://api.example.com/jobs/$1', path: ['content', 'lists'], gapSec: 1 } };
  assert.equal(detailFor({ url: 'https://x.example.com/jobs/77?a=1' }, src).url, 'https://api.example.com/jobs/77'); assert.equal(detailFor({ url: 'https://x.example.com/o/77' }, src), null);
  assert.equal(detailFor({ url: 'http://127.0.0.1/a' }, { url: 'https://a.example.com/', detail: { type: 'html' } }), null);
  assert.match(detailText('<nav>webcam</nav><main><p>Opis</p><ul><li>You need a microphone</li></ul>' + 'x '.repeat(60) + '</main>', { type: 'html' }), /Opis[\s\S]*microphone/); assert.ok(!/webcam/.test(detailText('<nav>webcam</nav><main>' + 'abc '.repeat(60) + '</main>', { type: 'html' })));
  let list = [], asked = 0, fail = 0;
  const fetchFn = async (u) => { if (!String(u).startsWith('https://api.')) return res(list); asked++; if (fail) return new Response('', { status: fail }); return res({ content: '&lt;p&gt;' + long + '&lt;/p&gt;', lists: [{ text: 'Requirements', content: '<li>Webcam and microphone</li>' }] }); };
  const e = new Engine({ dir: tmp(), fetchFn, gapMs: 0, builtin: { sources: [src], platforms: [], warnings: [], discovery: [] } }), notes = []; e.settings.profile = PROF; e.on('notify', (n) => notes.push(n));
  const item = (id, title) => ({ id, title, url: `https://x.example.com/jobs/${id}`, description: '', date: new Date().toISOString() });
  list = [item(1, 'Game tester remote')]; await e.poll(src); assert.equal(e.state.offers[0].full, undefined); await e.fillOne(); assert.equal(e.state.offers[0].gear.map((g) => g.id).sort().join(), 'camera,mic'); assert.ok(e.state.offers[0].full && e.state.offers[0].text.length <= 1200);
  list = [item(2, 'Game tester needed'), ...list]; await e.poll(src); assert.equal(notes.length, 1); assert.match(e.lines(notes[0].offers[0]).join(), /kamerka/); assert.equal(asked, 2);
  // Odmowa: oferta i tak przychodzi, a serwis dostaje spokój.
  fail = 403; list = [item(3, 'Mobile game tester'), item(4, 'Console game tester'), ...list]; await e.poll(src); assert.equal(notes.length, 2); assert.equal(asked, 3); await e.fillOne(); assert.equal(asked, 3);
  e.settings.gear = { set: true, mic: true }; e.rescore(); assert.ok(e.state.offers[0].gear.find((g) => g.id === 'camera').lack); assert.ok(!e.state.offers[0].gear.find((g) => g.id === 'mic').lack); e.stop();
});
test('pakiet z GitHuba: błędny przepis na opis odpada, reszta źródła zostaje', () => {
  const pack = JSON.parse(fs.readFileSync(new URL('../dane/pakiet.json', import.meta.url))), one = (detail) => cleanPack({ ...pack, sources: pack.sources.map((s, i) => (i ? s : { ...s, detail })) }, '0.4.0').sources[0];
  assert.equal(one({ type: 'json', url: 'http://localhost/$1', path: ['a'] }).detail, undefined); assert.equal(one({ type: 'json', match: '(', path: ['a'] }).detail, undefined); assert.ok(one({ type: 'html', select: 'main' }).detail);
});
test('sprzęt: prawdziwe zwroty z serwisów i przeczenia', () => {
  const ids = (x) => findGear('Study', x).map((g) => g.id + (g.sure ? '' : '?')).join();
  for (const [want, ...l] of [
    ['camera,mic', 'DEVICE REQUIREMENTS\nAudio, Video, Screen', 'Your audio, video, and screen will be recorded during the session', 'laptopa z działającą kamerą i mikrofonem', 'You will need a desktop or laptop with a webcam and microphone'],
    ['camera', 'DEVICE REQUIREMENTS\nComputer with webcam, Smartphone, Tablet', 'keep your camera on for the entire session', 'You cannot take part without a webcam', 'If you don’t have a webcam, you can’t join'],
    ['mic', 'będziesz mówić na głos wszystko, co myślisz', 'Needs smartphone or computer with a microphone', 'you will record your answers out loud'],
    ['mic,phone', 'DEVICE REQUIREMENTS\nSmartphone, Audio, Screen'], ['phone', 'Needs smartphone', 'Smartphone con iOS o Android'], ['headset,android', 'All you need is your Android device (OS10+), headphones, and internet'],
    ['', 'No webcam or microphone needed', 'You don’t need a microphone', 'You will not be asked to turn on your camera', 'Webcam (optional)', 'Camera: not required', 'A microphone isn’t necessary', 'Bez kamery i mikrofonu', 'Nie potrzebujesz mikrofonu', 'Kamera nie jest wymagana', 'Kamerka (opcjonalnie)', 'DEVICE REQUIREMENTS\nComputer', 'The platforms include PC, Xbox Series X/S, PS5, Nintendo Switch', 'You cannot use a tablet or a smartphone.'],
  ]) for (const x of l) assert.equal(ids(x), want, x);
  assert.equal(findGear('LQA Tester', 'PS5, Xbox and a microphone required', ['mic']).map((g) => g.id).join(), 'mic');
});
test('wymagania ze strony: User Interviews, Lever, Himalayas, aitrainer.work', () => {
  const card = (id, t, dev, fmt = 'Online') => `<div class="k"><div><a href="/projects/${id}/apply"><h2>${t}</h2></a><aside><p>$100</p><p>30 MINUTES</p></aside></div><div><ul><li>1-on-1 Interview</li><li>${fmt}</li></ul><div><p>We want to learn how people shop.</p><a href="/projects/${id}/apply">view more</a></div><div><div><h3>DEVICE REQUIREMENTS</h3>${dev}</div><div><h3>STUDY DEADLINE</h3>29 Dec 2026</div></div></div><a href="/projects/${id}/apply">Apply</a></div>`;
  const ui = parseSource(`<html><body><nav><a href="/studies">Studies</a></nav><main><section>${card('a1', 'Shopping habits', 'Computer with webcam')}${card('b2', 'Coffee study', 'Smartphone, Audio, Screen', 'In-person')}</section></main></body></html>`, SRC['userinterviews-studies']);
  assert.equal(ui.length, 2); assert.equal(ui[0].title, 'Shopping habits'); assert.equal(P(ui[0].pay), '100 $ za 30 min'); assert.match(ui[0].text, /how people shop[\s\S]*Computer with webcam/); assert.ok(!/Coffee|Apply/.test(ui[0].text)); assert.match(ui[1].tags, /In-person/);
  const g = (o, s) => scoreOffer(o, s, { warnings: [] }).gear.map((x) => x.id + (x.sure ? '' : '?')).join(); assert.equal(g(ui[0], SRC['userinterviews-studies']), 'camera,mic?'); assert.equal(g(ui[1], SRC['userinterviews-studies']), 'mic,phone');
  const lv = parseSource(JSON.stringify([{ id: 'x', text: 'Audio Collection', hostedUrl: 'https://jobs.lever.co/rws/x', categories: { team: 'TrainAI' }, descriptionPlain: 'Join us.', lists: [{ text: 'Technical Requirements', content: '<li>Computer microphone or headset with microphone</li>' }] }]), SRC['lever-rws-trainai']); assert.match(lv[0].text, /Technical Requirements\s+Computer microphone/);
  const hi = parseSource(JSON.stringify({ jobs: [{ guid: 'https://himalayas.app/a', title: 'Annotator', excerpt: 'Short', description: '<p>Long text with a webcam</p>', locationRestrictions: [], employmentType: 'Contractor' }] }), SRC['himalayas-annotation']); assert.match(hi[0].text, /webcam/);
  const d = detailFor({ url: 'https://aitrainer.work/jobs/rws/audio' }, SRC['aitrainer-work-polish']); const page = `<main><article><section><h2>Before you apply</h2><dl><dt>You need</dt><dd>High-quality headphones</dd></dl></section><div><h2>Requirements</h2><ul><li>Native Polish ${'x '.repeat(40)}</li></ul></div><div><h2>Common questions</h2><p>An XLR microphone</p></div></article></main>`;
  assert.match(detailText(page, d.d), /headphones/); assert.ok(!/XLR/.test(detailText(page, d.d)));
  assert.equal(detailFor({ url: 'https://work.mercor.com/explore?listingId=list_AAA-b&referralCode=x' }, SRC['aitrainer-work-gigs']).url, 'https://work.mercor.com/jobs/list_AAA-b'); assert.equal(detailFor({ url: 'https://terac.com/opportunities/ZfaK_yT?ref=ai' }, SRC['aitrainer-work-gigs']).url, 'https://terac.com/opportunities/ZfaK_yT');
  assert.equal(detailFor({ url: 'https://apply.workable.com/j/92D414E410' }, SRC['workable-side-lqa']).url, 'https://apply.workable.com/api/v2/accounts/sideinc/jobs/92D414E410');
});
test('opis i słowa: puste na start, propozycje obejmują dawną listę, stare wzory znikają', async () => {
  const OLD = ['testowanie gier', 'game test*', 'playtest*', 'beta test*', 'tester*', 'usability', 'bug*', 'QA', 'korekt*', 'proofread*', 'redakcj*', 'analiz* tekst*', 'text analysis', 'annotat*', 'labeling', 'labelling', 'evaluat*', 'rater*', 'data entry', 'wprowadzanie danych', 'przepis*', 'excel', 'word', 'powerpoint', 'ms office', 'tłumacz*', 'translat*', 'transkryp*', 'transcri*', 'virtual assistant', 'wirtualna asyst*', 'ankiet*', 'survey*', 'badani*', 'paid study', 'research study', 'participants', 'feedback', 'AI train*', 'prompt*', 'tajemniczy klient', 'mystery shopp*', 'copyedit*', 'copy editor', 'players needed', 'gameplay', 'gamer*'];
  assert.deepEqual(DEFAULT_PROFILE, { about: '', boost: [], block: [] });
  for (const w of OLD) assert.ok(PROF.boost.includes(w), w);
  const flat = Object.values(SUGGESTED.block).flat(); assert.equal(new Set(flat).size, flat.length);
  const plain = scoreOffer({ title: 'Game tester needed', text: '', tags: '' }, SRC['freelancer-testing'], { warnings: [] }), mine = scoreOffer({ title: 'Game tester needed', text: '', tags: '' }, SRC['freelancer-testing'], { warnings: [], profile: PROF });
  assert.ok(mine.score > plain.score && !plain.why.length);
  const dir = tmp(); fs.writeFileSync(path.join(dir, 'ustawienia.json'), JSON.stringify({ profile: { about: 'Osoba z Polski, polski ojczysty, angielski C1. Interesują ją…', boost: OLD, block: ['kasyno'] } }));
  const e = new Engine({ dir, fetchFn: async () => res([]), builtin: { sources: [mini()], platforms: [], warnings: [], discovery: [] } });
  assert.deepEqual(e.settings.profile, { about: '', boost: [], block: ['kasyno'] }); e.stop();
  const own = tmp(); fs.writeFileSync(path.join(own, 'ustawienia.json'), JSON.stringify({ profile: { about: 'Lubię gry.', boost: [...OLD, 'figma'] } }));
  const e2 = new Engine({ dir: own, fetchFn: async () => res([]), builtin: { sources: [mini()], platforms: [], warnings: [], discovery: [] } }); assert.equal(e2.settings.profile.boost.length, OLD.length + 1); assert.equal(e2.settings.profile.about, 'Lubię gry.'); e2.stop();
});
