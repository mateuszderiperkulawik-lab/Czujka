import { $, h, svg, bird, crest, plural, clock, ago, day, call, host, LEVEL } from './lib.js';
import { qr } from './qr.js';
import { THEMES, palette, themeOf, isDark, apply } from './theme.js';

let V, page = 'oferty', tab = 'platformy', show = 'dopasowane', cat = '', q = '', open = new Set(), limit = 120, adding = false, draft = null;
const main = $('#main'), nav = $('#nav');
const PAGES = { oferty: 'Oferty', strony: 'Strony', ustawienia: 'Ustawienia' };

/* ---------- komunikaty ---------- */
let infoT;
// Nowe wpisy podświetlają się raz, gdy pojawią się na liście.
const shownIds = new Set(); let seenOnce = false;
function say(t, bad) { const i = $('#info'); i.textContent = t; i.className = 'jest' + (bad ? ' zle' : ''); clearTimeout(infoT); infoT = setTimeout(() => { i.className = ''; }, bad ? 8000 : 4200); }
const run = async (fn, ok) => { try { const r = await fn(); if (ok) say(typeof ok === 'function' ? ok(r) : ok); return r; } catch (e) { say(e.message.replace(/^Error invoking.*?: /, ''), true); } };
const act = (name, ...a) => run(() => call(name, ...a));

/* ---------- podmiana treści ---------- */
// Wymieniamy elementy tylko wtedy, gdy coś się zmieniło, żeby kliknięcie nie trafiło w znikający przycisk.
const last = new Map();
function swap(box, kids) {
  const t = document.createElement('div'); t.append(...kids);
  const sig = t.innerHTML + '|' + [...t.querySelectorAll('input,textarea,select,button')].map((e) => [e.checked, e.value, e.disabled]).join();
  if (last.get(box) === sig && box.firstChild) return false;
  last.set(box, sig); box.replaceChildren(...t.childNodes); return true;
}
let pressing = false, waiting = false;
addEventListener('pointerdown', () => { pressing = true; }, true);
for (const ev of ['pointerup', 'pointercancel', 'blur']) addEventListener(ev, () => setTimeout(() => { pressing = false; if (waiting) { waiting = false; draw(); } }, 60), true);

/* ---------- nawigacja ---------- */
const gearList = (g) => (g ?? []).filter((x) => V.gearNames[x.id]).map((x) => (x.sure ? '' : 'prawdopodobnie ') + V.gearNames[x.id]).join(', ');
const fits = (o) => o.score >= V.settings.minScore;
const fresh = () => V.offers.filter((o) => o.status === 'new' && fits(o)).length;
const left = (t) => { const x = Math.max(0, Math.round((t - Date.now()) / 1000)); return x < 60 ? `${x} s` : `${Math.floor(x / 60)} min ${String(x % 60).padStart(2, '0')} s`; };
const recent = () => { const r = V.status.round; return r && !r.active && Date.now() - r.doneAt < 12000 ? r : null; };
function result(r) {
  if (!r.total) return 'Wszystko było sprawdzone przed chwilą.';
  const bad = r.errors ? ` Bez odpowiedzi: ${r.errors}.` : '';
  return (r.good ? `Gotowe: ${plural(r.good, 'nowa pasująca oferta', 'nowe pasujące oferty', 'nowych pasujących ofert')}.` : r.fresh ? `Gotowe: ${plural(r.fresh, 'nowa oferta', 'nowe oferty', 'nowych ofert')}, ale słabo pasują.` : 'Gotowe, nic nowego.') + bad;
}
// Menu powstaje raz, a potem zmieniamy tylko teksty i pasek. Dzięki temu animacje nie skaczą.
let N;
function buildNav() {
  N = { bird: h('div'), line: h('div', { class: 'stan' }), tabs: {}, label: h('span'), now: h('div', { class: 'teraz', role: 'status' }) };
  N.check = h('button', { class: 'sprawdz', onclick: () => act('check') }, h('span', { class: 'pas' }), N.label);
  N.pause = h('button', { onclick: () => act('update', { paused: !V.settings.paused }) });
  for (const [k, t] of Object.entries(PAGES)) N.tabs[k] = h('button', { class: 'poz', onclick: () => go(k) }, t, h('span', { class: 'ile' }));
  nav.replaceChildren(h('div', { class: 'znak' }, N.bird, h('div', { class: 'nazwa' }, 'Czujka'), N.line), ...Object.values(N.tabs), h('div', { class: 'dol' }, N.now, N.check, N.pause));
}
const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
function drawNav() {
  if (!N) buildNav();
  const s = V.status, n = fresh(), r = s.round, done = recent();
  const mood = s.paused ? 'sleep' : r?.active ? 'szuka' : done?.good ? 'radosc' : n ? 'alert' : 'calm';
  if (N.mood !== mood) { N.mood = mood; N.bird.replaceChildren(bird(mood)); }
  text(N.line, s.paused ? 'Pilnowanie wstrzymane' : s.offline ? 'Brak internetu. Wrócę do pracy, gdy się pojawi.' : `Pilnuje ${plural(s.watching, 'strony', 'stron', 'stron')}. ${s.lastOk ? `Ostatnio sprawdzone ${ago(s.lastOk)}.` : 'Zaczyna pierwsze sprawdzanie.'}`);
  for (const [k, b] of Object.entries(N.tabs)) { b.setAttribute('aria-current', String(page === k)); text(b.lastChild, String({ oferty: n, strony: V.found.length }[k] || '')); }
  N.check.disabled = s.paused || !!r?.active; N.check.classList.toggle('trwa', !!r?.active);
  N.check.style.setProperty('--ile', r?.active ? Math.max(0.03, r.done / r.total) : 0);
  text(N.label, r?.active ? `Sprawdzam ${r.done} z ${r.total}` : 'Sprawdź teraz');
  text(N.now, s.paused || s.offline ? '' : r?.active ? (s.now.length ? 'Teraz: ' + s.now.join(', ') : 'Czekam na kolejną stronę…') : done ? result(done) : s.busy ? 'Teraz: ' + s.now.join(', ') : s.next ? `Następne za ${left(s.next.at)}: ${s.next.name}` : '');
  N.now.classList.toggle('wynik', !r?.active && !!done);
  text(N.pause, s.paused ? 'Wznów' : 'Wstrzymaj');
  const p = $('#stan-ofert'); if (p) { text(p, stateLine()); $('#kropka-ofert').classList.toggle('trwa', !!r?.active || s.busy); }
}
function stateLine() {
  const s = V.status, r = s.round;
  if (s.paused) return 'Pilnowanie jest wstrzymane. Nowe oferty nie przychodzą.';
  if (s.offline) return 'Brak internetu.';
  if (r?.active) return `Sprawdzam strony: ${r.done} z ${r.total}. Nowe oferty: ${r.fresh}.`;
  if (recent()) return result(recent());
  return `Sprawdzone ${s.lastOk ? 'o ' + clock(s.lastOk) : 'jeszcze nie'}.${s.next ? ` Następna strona za ${left(s.next.at)}.` : ''}`;
}
function go(p) { if (p !== 'ustawienia') { draft = null; if (mine) { mine = null; apply(V.settings.look); } } if (p === 'znalezione') { page = 'strony'; tab = 'znalezione'; } else if (PAGES[p]) page = p; main.scrollTop = 0; draw(true); main.focus({ preventScroll: true }); }

/* ---------- oferty ---------- */
const pressed = (cur, opts, set) => h('div', { class: 'zakladki', role: 'group' }, opts.map(([k, t]) => h('button', { 'aria-pressed': String(cur === k), onclick: () => { set(k); draw(true); } }, t)));
const catSelect = () => h('select', { ariaLabel: 'Rodzaj pracy', onchange: (e) => { cat = e.target.value; draw(true); } }, h('option', { value: '' }, 'Każdy rodzaj'), Object.entries(V.categories).map(([k, t]) => h('option', { value: k, selected: cat === k }, t)));

function offersPage() {
  const ql = q.toLowerCase();
  const all = V.offers.filter((o) => (show === 'zapisane' ? o.saved : o.status !== 'hidden' && (show === 'wszystkie' || fits(o) || o.saved)) && (!cat || o.category === cat) && (!ql || (o.title + ' ' + o.text + ' ' + o.sourceName).toLowerCase().includes(ql)));
  const groups = new Map();
  for (const o of all.slice(0, limit)) { const d = day(o.foundAt); (groups.get(d) ?? groups.set(d, []).get(d)).push(o); }
  return [
    h('div', { class: 'naglowek' }, h('h1', {}, fresh() ? plural(fresh(), 'nowa oferta', 'nowe oferty', 'nowych ofert') : 'Oferty'), fresh() ? h('button', { onclick: () => act('seenAll') }, 'Oznacz jako przejrzane') : null),
    h('div', { class: 'pasek-stanu' }, h('span', { class: 'kropka', id: 'kropka-ofert' }), h('span', { id: 'stan-ofert' })),
    updateBox(), !V.settings.welcomed && welcome(),
    h('div', { class: 'pasek' }, pressed(show, [['dopasowane', 'Dopasowane'], ['wszystkie', 'Wszystkie'], ['zapisane', 'Zapisane']], (k) => { show = k; limit = 120; }), catSelect(),
      h('input', { type: 'search', id: 'szukaj', placeholder: 'Szukaj w ofertach', value: q, oninput: (e) => { q = e.target.value; draw(true); } })),
    ...(all.length ? [...groups].flatMap(([d, l]) => [h('h2', { class: 'dzien' }, d), h('div', { class: 'wpisy' }, l.map(offerRow))]) : [empty()]),
    all.length > limit && h('p', {}, h('button', { onclick: () => { limit += 200; draw(true); } }, 'Pokaż starsze')),
  ];
}
function empty() {
  if (q || cat) return h('div', { class: 'pusto' }, h('p', {}, 'Żadna oferta nie pasuje do tych filtrów.'), h('button', { onclick: () => { q = ''; cat = ''; draw(true); } }, 'Wyczyść filtry'));
  if (show === 'zapisane') return h('div', { class: 'pusto' }, h('p', {}, 'Nie masz zapisanych ofert. Przy każdej ofercie jest przycisk „Zapisz”.'));
  if (!V.status.lastOk) return h('div', { class: 'pusto' }, h('p', {}, V.status.offline ? 'Komputer nie ma połączenia z internetem. Czujka zacznie pracę, gdy tylko wróci.' : 'Pierwsze sprawdzanie trwa. Oferty pojawią się tu za chwilę.'));
  return h('div', { class: 'pusto' }, h('p', {}, 'Na razie nic dobrze nie pasuje. Gdy coś się pojawi, dostaniesz powiadomienie.'), show !== 'wszystkie' && h('button', { onclick: () => { show = 'wszystkie'; draw(true); } }, 'Pokaż wszystkie oferty'));
}
function offerRow(o) {
  const isOpen = open.has(o.id);
  const toggle = () => { isOpen ? open.delete(o.id) : open.add(o.id); if (o.status === 'new') { o.status = 'seen'; call('status', o.id, 'seen'); } draw(true); };
  const note = o.warn[0] ? h('span', { class: 'warn' }, ' Uwaga: ' + o.warn[0]) : null;
  return h('article', { class: `wpis ${o.status === 'new' ? 'nowy' : ''} ${!shownIds.has(o.id) && seenOnce ? 'swieza' : ''} ${o.status === 'opened' ? 'otwarta' : ''} ${isOpen ? 'rozwin' : ''}` },
    h('time', { class: 'godz' }, clock(o.foundAt)), crest(o.level),
    h('div', {}, h('button', { class: 'tyt', 'aria-expanded': String(isOpen), onclick: toggle }, o.title),
      h('p', { class: 'meta' }, o.pay && h('b', {}, o.pay + ', '), o.sourceName, o.location ? `, ${o.location}` : '', o.gear?.length ? `. Sprzęt: ${gearList(o.gear)}.` : '', note)),
    h('div', { class: 'akcje' }, h('button', { onclick: () => act('status', o.id, o.saved ? 'unsaved' : 'saved') }, o.saved ? 'Usuń z zapisanych' : 'Zapisz'), h('button', { onclick: () => act('status', o.id, 'hidden') }, 'Ukryj')),
    isOpen && h('div', { class: 'wiecej' },
      o.warn.map((w) => h('p', { class: 'uwaga' }, w)),
      h('p', {}, h('b', {}, LEVEL[o.level] + '. '), [o.ai?.note, ...o.why].filter(Boolean).join('. '), o.against.length ? h('span', { class: 'quiet' }, ' Minusy: ' + o.against.join(', ').toLowerCase() + '.') : null),
      o.text && h('p', { class: 'opis sel' }, o.text.length > 700 ? o.text.slice(0, 700) + '…' : o.text),
      h('div', { class: 'rzad' }, h('button', { class: 'main', onclick: () => act('open', o.id) }, 'Otwórz stronę z zadaniem'), h('span', { class: 'quiet' }, host(o.url)))));
}
function updateBox() {
  const u = V.app.update; if (!u.next) return null;
  const busy = u.progress != null;
  return h('section', { class: 'start nowa' }, h('div', { class: 'krok' }, h('h3', {}, `Jest nowa wersja: ${u.next.version}`), !u.ready && h('button', { class: 'main', disabled: busy, onclick: () => act('installUpdate') }, busy ? `Pobieram… ${Math.round(u.progress * 100)}%` : V.app.mac ? 'Pobierz' : 'Zaktualizuj'),
    h('p', {}, u.ready ? 'Plik jest w Pobranych i właśnie się rozpakował. Zamknij Czujkę, przeciągnij nową do Aplikacji i wybierz „Zastąp”. Ustawienia i oferty zostaną.' : u.next.notes || 'Ustawienia i oferty zostaną.'), u.error && h('p', { class: 'warn' }, u.error)));
}
function welcome() {
  return h('section', { class: 'start' }, h('h3', {}, 'Trzy rzeczy na start'),
    h('div', { class: 'krok' }, h('b', {}, 'Sprawdź powiadomienia'), h('button', { onclick: () => act('testNote') }, 'Wyślij próbne'), h('p', {}, V.app.systemBroken ? 'System zablokował zwykłe powiadomienia, więc Czujka pokazuje własne okienko w rogu ekranu. Możesz tak zostawić.' : 'Jeśli system zapyta o zgodę na powiadomienia, wybierz „Pozwól”. Potem kliknij próbne powiadomienie.')),
    h('div', { class: 'krok' }, h('b', {}, 'Podłącz iPhone’a'), h('button', { onclick: () => go('ustawienia') }, 'Pokaż jak'), h('p', {}, 'Zajmuje dwie minuty i nic nie kosztuje.')),
    h('div', { class: 'krok' }, h('b', {}, 'Załóż konta na najlepszych platformach'), h('button', { onclick: () => { tab = 'platformy'; go('strony'); } }, 'Zobacz polecane'), h('p', {}, 'Prolific i podobne serwisy pokazują zadania tylko po zalogowaniu. Przy każdym opisałam, jak włączyć jego własne powiadomienia.')),
    h('p', { class: 'krok' }, h('button', { class: 'link', onclick: () => act('update', { welcomed: true }) }, 'Schowaj tę listę')));
}

/* ---------- strony ---------- */
function sitesPage() {
  const tabs = [['platformy', `Polecane platformy (${V.platforms.length})`], ['pilnowane', `Pilnowane automatycznie (${V.status.watching})`], ['znalezione', `Nowo znalezione (${V.found.length})`]];
  return [
    h('div', { class: 'naglowek' }, h('h1', {}, 'Strony'), h('button', { onclick: bulk }, 'Dodaj wiele naraz')),
    h('form', { class: 'pasek', onsubmit: addOne }, h('input', { type: 'search', id: 'adres', placeholder: 'Wklej adres strony z ofertami, np. https://…', required: true }), h('button', { class: 'main', disabled: adding }, adding ? 'Sprawdzam stronę…' : 'Dodaj stronę')),
    h('div', { class: 'pasek' }, pressed(tab, tabs, (k) => { tab = k; }), tab !== 'znalezione' && catSelect()),
    ...{ platformy: platforms, pilnowane: watched, znalezione: foundList }[tab](),
  ];
}
async function addOne(e) {
  e.preventDefault(); const url = $('#adres').value.trim(); if (!url) return;
  adding = true; draw(true);
  await run(() => call('addSite', url), (r) => { if (r.status === 'watched') tab = 'pilnowane'; if (r.status === 'listed') tab = 'platformy'; $('#adres').value = ''; return { watched: `Pilnuję strony „${r.name}”.`, listed: `„${r.name}” nie ma publicznej listy ofert, więc trafia do katalogu bez automatycznego pilnowania.`, dup: `„${r.name}” już jest na liście.` }[r.status]; });
  adding = false; await load(); draw(true);
}
function bulk() {
  const d = $('#dlg'), ta = h('textarea', { rows: 9, placeholder: 'Wklej tu odpowiedź z czatu albo listę adresów' });
  const ok = h('button', { class: 'main' }, 'Dodaj strony');
  d.replaceChildren(h('form', { onsubmit: async (e) => { e.preventDefault(); if (!ta.value.trim()) return; ok.disabled = true; ok.textContent = 'Sprawdzam strony…';
    const r = await run(() => call('importText', ta.value)); d.close();
    if (r) { say(r.total ? `Pilnowane: ${r.watched}, do katalogu: ${r.listed}, już były: ${r.dup}, nieudane: ${r.failed.length}.` : 'Nie znalazłam w tym tekście żadnych adresów.', !r.total); load(); } } },
    h('h3', {}, 'Dodaj wiele stron naraz'), h('p', {}, 'Skopiuj gotowe polecenie, wklej je w Claude albo Gemini, a odpowiedź wklej poniżej. Polecenie zawiera już listę stron, które znasz.'),
    h('p', {}, h('button', { type: 'button', onclick: () => run(() => call('copyPrompt'), 'Skopiowano polecenie.') }, 'Skopiuj polecenie')), ta,
    h('div', { class: 'rzad' }, h('button', { type: 'button', onclick: () => d.close() }, 'Anuluj'), ok)));
  d.showModal();
}
const PL_OK = { yes: 'Przyjmuje osoby z Polski', no: 'Nie przyjmuje osób z Polski', unclear: 'Nie wiadomo, czy przyjmuje osoby z Polski' };
function platforms() {
  const l = V.platforms.filter((p) => !cat || p.category === cat).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return [h('p', { class: 'quiet pasek' }, 'Tu zadania widać dopiero po zalogowaniu, więc Czujka ich nie sprawdza. Załóż konto i włącz powiadomienia danej platformy. Większość przyjmuje tylko osoby pełnoletnie. Kolejność: od najlepiej pasujących do Ciebie.'),
    h('div', { class: 'lista' }, l.map((p) => {
      const isOpen = open.has('p' + p.id), acc = !!V.settings.accounts[p.id];
      const row = (t, v) => (v ? [h('dt', {}, t), h('dd', { class: 'sel' }, v)] : []);
      return h('article', { class: 'poz-l' + (acc ? ' konto' : '') },
        h('div', {}, h('h3', {}, p.name), h('p', {}, p.summary), h('p', { class: 'male quiet' }, V.categories[p.category], '. ', h('span', { class: p.poland === 'yes' ? '' : 'warn' }, PL_OK[p.poland] ?? PL_OK.unclear), '. ', h('button', { class: 'link', 'aria-expanded': String(isOpen), onclick: () => { isOpen ? open.delete('p' + p.id) : open.add('p' + p.id); draw(true); } }, isOpen ? 'Zwiń' : 'Stawki, wypłaty, powiadomienia'))),
        h('div', { class: 'prawo' }, h('button', { onclick: () => act('openUrl', p.signup || p.url) }, acc ? 'Otwórz' : 'Załóż konto')),
        isOpen && h('dl', {}, row('Stawki', p.payNote), row('Wypłata', [p.payout, p.minPayout && `od ${p.minPayout}`].filter(Boolean).join(', ')), row('Powiadomienia', p.notify), row('Zasady', p.rulesNote), p.confidence && p.confidence !== 'high' && row('Pewność opisu', p.confidence === 'low' ? 'Niska. Sprawdź szczegóły na stronie platformy.' : 'Średnia. Część informacji nie jest potwierdzona u źródła.'), p.risk ? [h('dt', { class: 'warn' }, 'Na co uważać'), h('dd', { class: 'sel' }, p.risk)] : [],
          p.sources?.length ? [h('dt', {}, 'Źródła'), h('dd', {}, p.sources.slice(0, 4).map((u, i) => [i ? ', ' : '', h('button', { class: 'link', title: u, onclick: () => act('openUrl', u) }, host(u))]))] : [],
          h('dt', {}, 'Konto'), h('dd', {}, h('button', { class: 'link', onclick: () => act('update', { accounts: { [p.id]: !acc } }) }, acc ? 'Jednak nie mam tu konta' : 'Mam tu konto'), p.origin === 'user' && [', ', h('button', { class: 'link', onclick: () => act('removePlatform', p.id) }, 'usuń z listy')])));
    }))];
}
function watched() {
  const l = V.sources.filter((s) => !cat || s.category === cat).sort((a, b) => (b.origin !== 'builtin') - (a.origin !== 'builtin') || (b.fails >= 3) - (a.fails >= 3) || a.name.localeCompare(b.name, 'pl'));
  return [h('p', { class: 'quiet pasek' }, 'Te strony Czujka sprawdza sama, bez logowania i bez AI.'),
    h('div', { class: 'lista' }, l.map((s) => h('article', { class: 'poz-l' },
      h('div', {}, h('h3', {}, h('button', { class: 'link', onclick: () => act('openUrl', s.homepage) }, s.name)), s.note && h('p', {}, s.note),
        h('p', { class: 'male quiet' }, s.busy && h('span', { class: 'kropka trwa' }), s.busy ? 'Sprawdzam… ' : '', `${V.categories[s.category]}. Co ${s.everyMin} min. `, !s.on ? (s.off ? 'Wyłączone.' : 'Wyłączony cały rodzaj pracy.') : s.error ? h('span', { class: 'warn' }, s.error) : s.lastOk ? `Sprawdzone ${ago(s.lastOk)}, następne o ${clock(s.nextAt)}.` : 'Czeka na pierwsze sprawdzenie.', s.origin !== 'builtin' && [' ', h('button', { class: 'link', onclick: () => act('removeSource', s.id) }, 'Usuń')])),
      h('div', { class: 'prawo' }, h('input', { type: 'checkbox', checked: !s.off, ariaLabel: `Pilnuj: ${s.name}`, onchange: (e) => act('setSource', s.id, e.target.checked) })))))];
}
function foundList() {
  const s = V.status;
  return [h('div', { class: 'pasek' }, h('button', { disabled: s.discovering, onclick: () => run(() => call('discover'), (n) => n ? `Nowe strony: ${n}.` : 'Tym razem nic nowego.') }, s.discovering ? 'Szukam nowych stron…' : 'Szukaj teraz'), h('span', { class: 'quiet' }, s.discoverError || (s.discoveredAt ? `Ostatnie szukanie: ${ago(s.discoveredAt)}. ` : '') + (V.settings.discover.on ? `Czujka szuka sama co ${V.settings.discover.everyH} godz.` : 'Samodzielne szukanie jest wyłączone.'))),
    V.found.length ? h('div', { class: 'lista' }, V.found.map((f) => h('article', { class: 'poz-l' },
      h('div', {}, h('h3', {}, h('button', { class: 'link', onclick: () => act('openUrl', f.url) }, f.name)), h('p', {}, f.note || f.desc),
        h('p', { class: 'male quiet' }, `${V.categories[f.category]}. `, f.aiIdea ? 'Podpowiedź Gemini. ' : f.list ? `Źródło: ${f.list}. ` : `Wzmianki w sieci: ${f.n}. `, f.source ? 'Da się pilnować automatycznie. ' : 'Trafi do polecanych platform, bez automatycznego pilnowania. ', h('span', { class: 'warn' }, 'Niesprawdzona, zajrzyj najpierw.'))),
      h('div', { class: 'prawo' }, h('button', { onclick: () => act('acceptFound', f.id) }, 'Dodaj'), h('button', { onclick: () => act('ignoreFound', f.id) }, 'Odrzuć'))))) :
      h('div', { class: 'pusto' }, h('p', {}, 'Tu trafiają strony, o których ludzie piszą w sieci, a których nie masz jeszcze na liście. Powiadomię Cię, gdy coś znajdę.'))];
}

/* ---------- ustawienia ---------- */
const field = (label, op, ctl, wide) => h('div', { class: 'pole' + (wide ? ' szer' : '') }, h('div', { class: 'et' }, label), op && h('p', { class: 'op' }, op), h('div', { class: 'ster' }, ctl));
const sw = (label, checked, fn) => h('input', { type: 'checkbox', checked, ariaLabel: label, onchange: (e) => fn(e.target.checked) });
const up = (p) => act('update', p);
function settingsPage() {
  const s = V.settings, a = V.app, words = (l) => l.join(', '), split = (t) => [...new Set(t.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))].slice(0, 200);
  const mins = [['45', 'Dużo, także luźno pasujące'], ['58', 'Tylko pasujące'], ['72', 'Tylko bardzo dobrze pasujące']];
  const cur = mins.reduce((x, y) => (Math.abs(y[0] - s.minScore) < Math.abs(x[0] - s.minScore) ? y : x))[0];
  const auto = { on: 'Włączone.', off: 'Wyłączone.', approve: 'System czeka na Twoją zgodę.', dev: 'Działa po zainstalowaniu aplikacji.' }[a.autostart];
  const D = draft ??= { about: s.profile.about, boost: words(s.profile.boost), block: words(s.profile.block), dirty: false };
  const keep = (k) => (e) => { D[k] = e.target.value; D.dirty = true; };
  const about = h('textarea', { rows: 3, value: D.about, oninput: keep('about') }), boost = h('textarea', { rows: 4, value: D.boost, oninput: keep('boost') }), block = h('textarea', { rows: 2, value: D.block, oninput: keep('block'), placeholder: 'np. krypto, kasyno' });
  const key = h('input', { type: 'password', id: 'klucz', placeholder: a.hasKey ? 'Klucz jest zapisany' : 'Wklej klucz z Google AI Studio', ariaLabel: 'Klucz Gemini', autocomplete: 'off' });
  const topic = h('input', { type: 'text', id: 'kanal', value: s.phone.topic, ariaLabel: 'Nazwa kanału' });
  return [
    h('div', { class: 'naglowek' }, h('h1', {}, 'Ustawienia')), updateBox(),
    h('h2', {}, 'Wygląd'), lookBox(),
    h('h2', {}, 'Powiadomienia'), h('div', { class: 'ust' },
      field('O czym powiadamiać', null, h('select', { ariaLabel: 'O czym powiadamiać', onchange: (e) => up({ minScore: Number(e.target.value), phone: { minScore: Number(e.target.value) } }) }, mins.map(([v, t]) => h('option', { value: v, selected: v === cur }, t)))),
      field('Wygląd', a.systemBroken ? 'System odrzucił zwykłe powiadomienie, dlatego Czujka używa własnego okienka.' : 'Kliknięcie powiadomienia otwiera okienko oferty z linkiem do zadania.', h('select', { ariaLabel: 'Wygląd powiadomień', onchange: (e) => up({ notify: e.target.value }) }, [['system', 'Powiadomienia systemowe'], ['window', 'Okienko Czujki w rogu ekranu'], ['both', 'Jedno i drugie']].map(([v, t]) => h('option', { value: v, selected: s.notify === v }, t)))),
      field('Dźwięk', null, sw('Dźwięk', s.sound, (v) => up({ sound: v }))),
      field('Cisza nocna', 'Oferty znalezione w tym czasie dostaniesz w jednym powiadomieniu po jej zakończeniu.', [s.quiet.on && [h('input', { type: 'time', value: s.quiet.from, ariaLabel: 'Początek ciszy', onchange: (e) => e.target.value && up({ quiet: { from: e.target.value } }) }), 'do', h('input', { type: 'time', value: s.quiet.to, ariaLabel: 'Koniec ciszy', onchange: (e) => e.target.value && up({ quiet: { to: e.target.value } }) })], sw('Cisza nocna', s.quiet.on, (v) => up({ quiet: { on: v } }))]),
      field('Próba', null, [h('button', { onclick: () => act('notifySettings') }, 'Ustawienia systemu'), h('button', { onclick: () => act('testNote') }, 'Wyślij próbne')])),
    h('h2', {}, 'iPhone'), h('div', { class: 'ust' },
      field('Wysyłaj oferty na telefon', V.status.phoneError ? h('span', { class: 'warn' }, V.status.phoneError) : 'Działa, gdy ten komputer jest włączony i ma internet.', sw('Wysyłaj oferty na telefon', s.phone.on, (v) => up({ phone: { on: v } }))),
      s.phone.on && h('div', { class: 'tel' }, h('div', { class: 'qr' }, qr(`${s.phone.server}/${s.phone.topic}`, svg)), h('ol', {},
        h('li', {}, 'Zainstaluj na iPhonie darmową aplikację ntfy z App Store i zezwól jej na powiadomienia.'),
        h('li', {}, 'Stuknij w niej plus i wpisz nazwę kanału: ', h('code', {}, s.phone.topic)),
        h('li', {}, 'Wróć tutaj i ', h('button', { class: 'link', onclick: () => run(() => call('testPhone'), 'Wysłano. Powiadomienie powinno przyjść w kilka sekund.') }, 'wyślij próbne powiadomienie'), '.'),
        h('li', { class: 'quiet' }, 'Nazwa kanału działa jak hasło, więc jej nie udostępniaj. Kod QR otwiera ten sam kanał w przeglądarce telefonu.'))),
      s.phone.on && field('Nazwa kanału', 'Na drugim komputerze wpisz tę samą nazwę. Telefon nie dostanie wtedy tych samych ofert dwa razy.', [topic, h('button', { onclick: () => /^[\w-]{6,64}$/.test(topic.value.trim()) ? run(() => { delete topic.dataset.w; return call('update', { phone: { topic: topic.value.trim() } }); }, 'Zapisano kanał.') : say('Nazwa może mieć od 6 do 64 znaków: litery bez polskich znaków, cyfry i myślniki.', true) }, 'Zapisz')], true)),
    h('h2', {}, 'Czego szukasz'), h('div', { class: 'ust' },
      ...Object.entries(V.categories).map(([k, t]) => field(t, null, sw(t, s.categories[k], (v) => up({ categories: { [k]: v } })))),
      field('O Tobie', 'Z tego opisu korzysta tylko Gemini, jeśli je włączysz. Nie wpisuj danych osobowych.', about, true),
      field('Słowa, które podnoszą ocenę', 'Oddzielaj przecinkami. Gwiazdka zastępuje końcówkę: „test*” znajdzie też „tester” i „testowanie”.', boost, true),
      field('Słowa, które odrzucają ofertę', null, block, true),
      h('div', { class: 'pole szer' }, h('div', { class: 'ster' }, h('button', { class: 'main', onclick: () => run(() => call('update', { profile: { about: about.value.trim(), boost: split(boost.value), block: split(block.value) } }).then(() => { draft = null; }), 'Zapisano. Oferty ocenione na nowo.') }, 'Zapisz słowa i opis')))),
    h('h2', {}, 'Twój sprzęt'), h('div', { class: 'ust' }, h('div', { class: 'pole szer' }, h('p', { class: 'op' }, s.gear.set ? 'Oferty, które wymagają czegoś innego, dostają niższą ocenę.' : 'Zaznacz, co masz. Od tej chwili oferty wymagające czegoś innego dostaną niższą ocenę. Na razie Czujka tylko pokazuje wymagany sprzęt.'),
      h('div', { class: 'sprzet' }, Object.entries(V.gearNames).map(([k, t]) => h('label', {}, h('input', { type: 'checkbox', checked: !!s.gear[k], onchange: (e) => up({ gear: { [k]: e.target.checked } }) }), t === 'iPhone' ? t : t[0].toUpperCase() + t.slice(1)))),
      h('p', { class: 'op' }, 'Czujka rozpoznaje sprzęt z opisu oferty. Jeśli opis o nim nie wspomina, nic nie pokaże.'))),
    h('h2', {}, 'Pomoc Gemini (opcjonalna)'), h('div', { class: 'ust' },
      field('Klucz Gemini', ['Bez klucza wszystko działa, tylko oceny są prostsze. Klucz bezpłatnego planu utworzysz w ', h('button', { class: 'link', onclick: () => act('openUrl', 'https://aistudio.google.com/apikey') }, 'Google AI Studio'), '. Subskrypcja Gemini Pro go nie zastępuje. W bezpłatnym planie Google może używać przesłanych treści do ulepszania swoich usług.'],
        [key, h('button', { onclick: () => run(() => call('setKey', key.value).then((m) => { key.value = ''; return m; }), (m) => m ? `Klucz działa. Model: ${m}.` : 'Usunięto klucz.') }, 'Zapisz klucz'), a.hasKey && h('button', { onclick: () => run(() => call('setKey', ''), 'Usunięto klucz.') }, 'Usuń')], true),
      field('Używaj Gemini', V.status.ai.error ? h('span', { class: 'warn' }, V.status.ai.error) : 'Ocenia tylko oferty z pogranicza i sprawdza nowo znalezione strony.', sw('Używaj Gemini', s.ai.on, (v) => up({ ai: { on: v } }))),
      field('Limit zapytań na dobę', `Dzisiaj: ${plural(V.status.ai.calls, 'zapytanie', 'zapytania', 'zapytań')}, zużyte tokeny: ${V.status.ai.tokens.toLocaleString('pl-PL')}. Jedno zapytanie ocenia do 15 ofert.`, h('input', { type: 'number', min: 1, max: 200, value: s.ai.daily, ariaLabel: 'Limit zapytań na dobę', onchange: (e) => up({ ai: { daily: Number(e.target.value) } }) }))),
    h('h2', {}, 'Działanie w tle'), h('div', { class: 'ust' },
      field('Uruchamiaj razem z komputerem', auto, [a.autostart === 'approve' && h('button', { onclick: () => act('loginSettings') }, 'Otwórz ustawienia systemu'), sw('Uruchamiaj razem z komputerem', s.autostart, (v) => up({ autostart: v }))]),
      field('Samodzielnie szukaj nowych stron', null, [h('select', { ariaLabel: 'Jak często szukać', onchange: (e) => up({ discover: { everyH: Number(e.target.value) } }) }, [6, 12, 24, 72].map((n) => h('option', { value: n, selected: s.discover.everyH === n }, n < 24 ? `co ${n} godz.` : n === 24 ? 'raz dziennie' : 'co 3 dni'))), sw('Samodzielnie szukaj nowych stron', s.discover.on, (v) => up({ discover: { on: v } }))]),
      field('Zamknięcie okna', a.mac ? 'Czujka działa dalej. Znajdziesz ją przy zegarze na górnym pasku.' : 'Czujka działa dalej. Znajdziesz ją przy zegarze, czasem pod strzałką.', h('span', { class: 'quiet' }, `Wersja ${a.version}`)),
      a.update.on && field('Aktualizacje', a.update.next ? `Dostępna wersja ${a.update.next.version}.` : a.update.error ? h('span', { class: 'warn' }, a.update.error) : a.update.at ? `Masz najnowszą wersję. Sprawdzone ${ago(a.update.at)}.` : 'Czujka sprawdza je sama. Lista stron odświeża się bez instalowania.', [h('button', { onclick: () => run(() => call('checkUpdate'), (v) => (v ? `Jest wersja ${v}.` : 'Masz najnowszą wersję.')) }, 'Sprawdź'), sw('Aktualizacje', s.updates.on, (v) => up({ updates: { on: v } }))]),
      field('Coś nie działa?', 'Zapisz raport i wyślij go w rozmowie z Claude. Nie ma w nim klucza Gemini ani nazwy kanału telefonu.', h('button', { onclick: () => run(() => call('report'), (ok) => ok ? 'Zapisano raport.' : 'Nie zapisano raportu.') }, 'Zapisz raport'))),
  ];
}

/* ---------- wygląd ---------- */
const setLook = (p) => { if (p.theme) mine = null; apply({ ...V.settings.look, ...p }); V.settings.look = { ...V.settings.look, ...p }; return act('update', { look: p }); };
function themeCard(id, t) {
  const p = palette(t, isDark()), L = V.settings.look;
  const card = h('div', { class: 'kartka' }, h('i'), h('i'), h('i')), box = h('div', { class: 'podglad' }, h('div'), card), b = bird('calm');
  box.style.background = p.mgla; box.firstChild.style.cssText = `background:${p.zielen};display:grid`; card.style.background = p.papier;
  [p.tusz, p.cichy, p.fiolet].forEach((c, i) => { card.children[i].style.background = c; });
  for (const k of ['grzbiet', 'brzuch', 'ogon']) b.style.setProperty('--ptak-' + k, p['ptak-' + k]);
  box.firstChild.append(b);
  return h('button', { class: 'motyw', 'aria-pressed': String(L.theme === id), onclick: () => setLook({ theme: id }) }, box, h('b', {}, t.name));
}
let mine = null;
function lookBox() {
  const L = V.settings.look, cur = themeOf(L), own = L.custom.find((c) => c.id === L.theme);
  mine ??= { name: own?.name ?? '', bok: cur.bok, tlo: cur.tlo, akcent: cur.akcent };
  const preview = () => apply({ theme: 'proba', custom: [{ id: 'proba', ...mine }] });
  const color = (k, t) => h('label', {}, t, h('input', { type: 'color', value: mine[k], oninput: (e) => { mine[k] = e.target.value; preview(); } }));
  const save = (id) => { const c = { id, name: mine.name.trim() || 'Mój motyw', bok: mine.bok, tlo: mine.tlo, akcent: mine.akcent }; mine = null; say('Zapisano motyw.'); return setLook({ theme: id, custom: [...L.custom.filter((x) => x.id !== id), c] }); };
  return h('div', { class: 'ust' },
    h('div', { class: 'pole szer' }, h('div', { class: 'et' }, 'Motyw'), h('div', { class: 'motywy' }, Object.entries(THEMES).map(([k, t]) => themeCard(k, t)), L.custom.map((t) => themeCard(t.id, t)))),
    field('Jasny czy ciemny', null, pressed(L.mode, [['system', 'Jak w systemie'], ['light', 'Jasny'], ['dark', 'Ciemny']], (k) => setLook({ mode: k }))),
    field('Wielkość', 'Czujka sama dopasowuje się do okna. Tu możesz ją dodatkowo zmniejszyć albo powiększyć.', pressed(String(L.size), [['0.85', 'Mniejsza'], ['1', 'Zwykła'], ['1.2', 'Większa'], ['1.4', 'Największa']], (k) => setLook({ size: Number(k) }))),
    field('Własne kolory', 'Wybierz trzy kolory, a resztę Czujka dobierze tak, żeby tekst był czytelny.', h('div', { class: 'wlasny' }, color('bok', 'Menu'), color('tlo', 'Tło'), color('akcent', 'Przyciski'),
      h('label', {}, 'Nazwa', h('input', { type: 'text', value: mine.name, maxLength: 30, placeholder: 'Mój motyw', oninput: (e) => { mine.name = e.target.value; } })),
      h('button', { class: 'main', disabled: L.custom.length >= 12, onclick: () => save('wlasny-' + Date.now().toString(36)) }, 'Zapisz jako nowy'),
      own && h('button', { onclick: () => save(own.id) }, 'Zapisz zmiany'), own && h('button', { onclick: () => { mine = null; setLook({ theme: 'czajka', custom: L.custom.filter((x) => x.id !== own.id) }); } }, 'Usuń ten motyw')), true));
}

/* ---------- rysowanie ---------- */
function draw(force) {
  if (!force && pressing) { waiting = true; return; }
  drawNav();
  // Nie przerysowujemy ekranu pod palcami, gdy ktoś właśnie pisze albo wybiera z listy.
  const f = document.activeElement;
  if (!force && main.contains(f) && /INPUT|TEXTAREA|SELECT/.test(f.tagName) && f.type !== 'checkbox') return;
  const id = f?.id, sel = id === 'szukaj' || id === 'adres' ? [f.selectionStart, f.value] : null, top = main.scrollTop;
  const typed = ['klucz', 'kanal'].map((i) => document.getElementById(i)).filter((e) => e && e.value !== e.defaultValue && e.dataset.w).map((e) => [e.id, e.value]);
  if (!swap(main, { oferty: offersPage, strony: sitesPage, ustawienia: settingsPage }[page]().filter(Boolean))) return;
  drawNav();
  for (const [i, v] of typed) { const e = document.getElementById(i); if (e) { e.value = v; e.dataset.w = 1; } }
  main.scrollTop = top;
  if (sel) { const e = document.getElementById(id); if (e) { if (id === 'adres' && !e.value) e.value = adding ? sel[1] : ''; e.focus(); e.setSelectionRange(sel[0], sel[0]); } }
}
async function load() { V = await call('view'); draw(); setTimeout(() => { for (const o of V.offers) shownIds.add(o.id); seenOnce = true; }, 4200); }
main.addEventListener('input', (e) => { if (['klucz', 'kanal'].includes(e.target.id)) e.target.dataset.w = 1; });
window.czujka.on('changed', load);
window.czujka.on('go', async (p) => { V = await call('view'); go(p); });
setInterval(() => { if (V && !document.hidden) drawNav(); }, 1000);
V = await call('view'); for (const o of V.offers) shownIds.add(o.id); seenOnce = true;
go(location.hash.slice(1) || 'oferty');
