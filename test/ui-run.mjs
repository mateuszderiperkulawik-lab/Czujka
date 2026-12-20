// Uruchamia prawdziwą aplikację z podstawionymi ofertami i robi zdjęcia okien.
import { app, nativeTheme } from 'electron';
import fs from 'node:fs';
const OUT = process.env.OUT ?? '/tmp/shots'; fs.mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
process.env.CZUJKA_TEST = '1';
nativeTheme.themeSource = process.env.THEME ?? 'light';
import('../main.js').then(() => app.whenReady()).then(run).catch((e) => { console.log('PADLO', e); app.exit(1); });
async function run() { await wait(800);
const { engine: e, showPopup, showToast, notifyOffers, windows } = globalThis.czujka;
e.fetchFn = async () => new Response('[]'); e.renderFn = async () => '<a>';
const F = JSON.parse(fs.readFileSync(new URL('../badania/feeds.json', import.meta.url), 'utf8'));
const now = Date.now(); let k = 0;
for (const s of e.sources()) {
  const f = F.find((x) => x.id === s.id), r = e.rt(s.id);
  const items = (f?.sampleItems ?? []).map((i) => { const loc = Array.isArray(i.countries) ? i.countries.join(', ') : typeof i.location === 'string' ? i.location : i.location?.name ?? i.categories?.location ?? i.country ?? ''; const t = i.title ?? i.text; return { id: t, title: t.replace(/ \(found by.*/, ''), url: (i.href ? new URL(i.href, s.homepage).href : i.hostedUrl ?? i.url ?? s.homepage + '/' + k++), text: i.description ?? 'Opis zadania ze strony. Trzeba sprawdzić tekst, zaznaczyć błędy i oddać poprawioną wersję do piątku. Kontakt i rozliczenie przez serwis.', tags: '', location: /Poland/.test(loc) ? 'Polska' : loc, pay: typeof i.pay === 'string' ? i.pay : '', date: now - 36e5 }; });
  r.ready = true; const fresh = e.intake(s, r, items); Object.assign(r, { lastOk: now - 2 * 6e4, error: '', fails: 0, nextAt: now + 36e5, count: items.length });
  for (const o of fresh) { o.foundAt = now - (k++ % 9) * 37 * 6e4 - (k % 4 === 0 ? 864e5 : 0); if (k % 3) o.status = 'seen'; }
}
e.state.offers.sort((a, b) => a.foundAt - b.foundAt);
Object.assign(e.rt('olx-tester-zdalna'), { error: 'Serwis ma awarię (kod 503).', fails: 4 });
e.state.offers.push({ ...e.state.offers.at(-1), id: 'zla', title: 'Tester aplikacji bankowych, zarobek od ręki', url: 'https://example.com/x', sourceName: 'OLX: zdalnie, tester', score: 60, level: 'good', pay: '300 zł / h', location: 'Polska, zdalnie', foundAt: now, status: 'new', why: ['W tytule: tester'], warn: ['Nikt uczciwy nie prosi o kod BLIK. Podanie kodu to oddanie pieniędzy.'] });
e.state.found.push({ id: 'f1', site: 'x', name: 'Babel Audio', desc: 'Nagrania rozmów i ocena mowy. Typical pay: $18/hr', url: 'https://aitrainer.work/platforms/babel-audio', category: 'ai', list: 'aitrainer.work', n: 0, ctx: [], status: 'new' }, { id: 'f2', site: 'y', name: 'Sovrano AI', desc: 'Barcelona-based network, 23 European languages', url: 'https://aitrainer.work/platforms/sovrano-ai', category: 'ai', list: 'aitrainer.work', n: 0, ctx: [], status: 'new' });
e.settings.phone.on = true; e.emit('changed'); await wait(900);
const { win } = windows(); const js = (c, w = win) => w.webContents.executeJavaScript(c);
const errs = []; win.webContents.on('console-message', (ev) => { if (['warning', 'error'].includes(ev.level)) errs.push(ev.message); });
const shot = async (w, n) => { await wait(350); fs.writeFileSync(`${OUT}/${n}.png`, (await w.webContents.capturePage()).toPNG()); };
await shot(win, '1-oferty');
await js(`document.querySelector('.krok .link').click()`); await wait(500); await js(`document.querySelectorAll('.tyt')[1].click()`); await shot(win, '2-oferta');
globalThis.czujka.upd.next = { version: '1.2.0', notes: 'Nowe źródła ofert i drobne poprawki.' }; e.emit('changed'); await wait(500); await js(`document.querySelector('#main').scrollTop=0`); await shot(win, '0-aktualizacja'); globalThis.czujka.upd.next = null;
const go = async (p, t) => { win.webContents.send('go', p); await wait(400); if (t) { await js(`[...document.querySelectorAll('.zakladki button')].find(b=>b.textContent.startsWith('${t}')).click()`); await wait(200); } };
await go('strony', 'Polecane'); await js(`document.querySelector('.poz-l .link').click()`); await shot(win, '3-platformy');
await go('strony', 'Pilnowane'); await shot(win, '4-pilnowane'); await go('strony', 'Nowo'); await shot(win, '5-znalezione');
await js(`[...document.querySelectorAll('button')].find(b=>b.textContent==='Dodaj wiele naraz').click()`); await shot(win, '6-dialog'); await js(`document.querySelector('dialog').close()`);
await go('ustawienia'); await shot(win, '7-ustawienia'); await js(`document.querySelector('#main').scrollTop=640`); await shot(win, '8-ustawienia'); await js(`document.querySelector('.sprzet').scrollIntoView({block:'center'})`); await shot(win, '8b-sprzet'); await js(`document.querySelector('#main').scrollTop=9999`); await shot(win, '9-ustawienia');
const good = e.state.offers.filter((o) => o.score > 70).slice(-3); showPopup([e.state.offers.at(-1), ...good]); await wait(900); await shot(windows().popup, '10-popup');
await js(`document.querySelectorAll('.gora button')[1].click()`, windows().popup); await shot(windows().popup, '11-popup');
showToast(good); await wait(900); await shot(windows().toast, '12-toast');
// Runda „Sprawdź teraz” z udawaną siecią: po drodze robimy zdjęcie postępu i sprawdzamy wynik.
await go('oferty'); for (const r of Object.values(e.state.src)) { r.lastTry = 0; r.hold = 0; }
e.gapMs = 60; e.fetchFn = async () => { await wait(350 + Math.random() * 700); return new Response('[]'); };
await js(`document.querySelector('.sprawdz').click()`); await wait(1900); await shot(win, '20-runda'); console.log('RUNDA W TRAKCIE', await js(`document.querySelector('.sprawdz').textContent + ' | ' + document.querySelector('.teraz').textContent`));
for (let i = 0; i < 100 && e.round.active; i++) await wait(400); await wait(500); console.log('RUNDA KONIEC', JSON.stringify(e.view().status.round), await js(`document.querySelector('.teraz').textContent`));
e.round = null; for (const [id, r] of Object.entries(e.state.src)) if (r.fails) Object.assign(r, { fails: 0, error: '', lastOk: now });
for (const [w, hh] of [[430, 640], [740, 620], [1500, 940]]) { win.setSize(w, hh); await wait(500); await go('oferty'); await shot(win, `21-${w}-oferty`); await go('strony', 'Polecane'); await shot(win, `21-${w}-strony`); console.log(w, await js(`document.documentElement.dataset.uklad + ' ' + getComputedStyle(document.documentElement).fontSize + ' przewijanie w bok: ' + (document.querySelector('#main').scrollWidth - document.querySelector('#main').clientWidth)`)); }
win.setSize(1080, 760); await go('ustawienia'); await shot(win, '22-wyglad');
for (const t of ['zimorodek', 'kanarek', 'papuga', 'kontrast']) { await js(`[...document.querySelectorAll('.motyw')].find(b=>b.textContent.toLowerCase().includes('${t}')).click()`); await wait(400); await go('oferty'); await shot(win, '23-' + t); await go('ustawienia'); }
await js(`(()=>{const c=document.querySelectorAll('input[type=color]'); const set=(i,v)=>{c[i].value=v;c[i].dispatchEvent(new Event('input',{bubbles:true}))}; set(0,'#ffcc00'); set(1,'#ffff66'); set(2,'#ffee00')})()`); await wait(300); await js(`[...document.querySelectorAll('.wlasny button')][0].click()`); await wait(600); await shot(win, '24-wlasny'); console.log('WLASNY', JSON.stringify(e.settings.look));
e.update({ paused: true }); await wait(500); await shot(win, '14-pauza');
await go('oferty'); const b1 = await js(`window.__b = document.querySelector('#nav button.poz'); 1`); e.emit('changed'); await wait(500); console.log('PRZYCISK STABILNY', await js(`window.__b === document.querySelector('#nav button.poz')`));
console.log('BLEDY', JSON.stringify(errs)); console.log('WIDOK', JSON.stringify(e.view().status));
app.exit(0);
}
