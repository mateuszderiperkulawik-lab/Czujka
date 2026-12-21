import { $, h, svg, bird, crest, call, host, gearIcons, LEVEL, _, loadLang, rich } from './lib.js';
import { LANGS, LOCALE } from './i18n.js';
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
const run = async (fn, ok) => { try { const r = await fn(); if (ok) say(typeof ok === 'function' ? ok(r) : ok); return r; } catch (e) { say(_(e.code ?? e.message), true); } };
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
const fits = (o) => o.score >= V.settings.minScore;
const fresh = () => V.offers.filter((o) => o.status === 'new' && fits(o)).length;
const left = (t) => { const x = Math.max(0, Math.round((t - Date.now()) / 1000)); return x < 60 ? _('{s} s', { s: x }) : _('{m} min {s} s', { m: Math.floor(x / 60), s: String(x % 60).padStart(2, '0') }); };
const recent = () => { const r = V.status.round; return r && !r.active && Date.now() - r.doneAt < 12000 ? r : null; };
function result(r) {
  if (!r.total) return _('Wszystko było sprawdzone przed chwilą.');
  const bad = r.errors ? ' ' + _('Bez odpowiedzi: {n}.', { n: r.errors }) : '';
  return (r.good ? _.n(r.good, 'Gotowe: {n} nowa pasująca oferta.|Gotowe: {n} nowe pasujące oferty.|Gotowe: {n} nowych pasujących ofert.') : r.fresh ? _.n(r.fresh, 'Gotowe: {n} nowa oferta, ale słabo pasuje.|Gotowe: {n} nowe oferty, ale słabo pasują.|Gotowe: {n} nowych ofert, ale słabo pasują.') : _('Gotowe, nic nowego.')) + bad;
}
// Menu powstaje raz, a potem zmieniamy tylko teksty i pasek. Dzięki temu animacje nie skaczą.
let N;
function buildNav() {
  N = { bird: h('div'), line: h('div', { class: 'stan' }), tabs: {}, label: h('span'), now: h('div', { class: 'teraz', role: 'status' }) };
  N.check = h('button', { class: 'sprawdz', onclick: () => act('check') }, h('span', { class: 'pas' }), N.label);
  N.pause = h('button', { onclick: () => act('update', { paused: !V.settings.paused }) });
  for (const [k, t] of Object.entries(PAGES)) N.tabs[k] = h('button', { class: 'poz', onclick: () => go(k) }, _(t), h('span', { class: 'ile' }));
  nav.replaceChildren(h('div', { class: 'znak' }, N.bird, h('div', { class: 'nazwa' }, 'Czujka'), N.line), ...Object.values(N.tabs), h('div', { class: 'dol' }, N.now, N.check, N.pause));
}
const names = (l) => l.map((x) => _(x)).join(', ');
const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
function drawNav() {
  if (!N) buildNav();
  const s = V.status, n = fresh(), r = s.round, done = recent();
  const mood = s.paused ? 'sleep' : r?.active ? 'szuka' : done?.good ? 'radosc' : n ? 'alert' : 'calm';
  if (N.mood !== mood) { N.mood = mood; N.bird.replaceChildren(bird(mood)); }
  text(N.line, s.paused ? _('Pilnowanie wstrzymane') : s.offline ? _('Brak internetu. Wrócę do pracy, gdy się pojawi.') : _.n(s.watching, 'Pilnuje {n} strony.|Pilnuje {n} stron.|Pilnuje {n} stron.') + ' ' + (s.lastOk ? _('Ostatnie sprawdzenie: {t}.', { t: _.ago(s.lastOk) }) : _('Zaczyna pierwsze sprawdzanie.')));
  for (const [k, b] of Object.entries(N.tabs)) { b.setAttribute('aria-current', String(page === k)); text(b.lastChild, String({ oferty: n, strony: V.found.length }[k] || '')); }
  N.check.disabled = s.paused || !!r?.active; N.check.classList.toggle('trwa', !!r?.active);
  N.check.style.setProperty('--ile', r?.active ? Math.max(0.03, r.done / r.total) : 0);
  text(N.label, r?.active ? _('Sprawdzam {a} z {b}', { a: r.done, b: r.total }) : _('Sprawdź teraz'));
  text(N.now, s.paused || s.offline ? '' : r?.active ? (s.now.length ? _('Teraz: {x}', { x: names(s.now) }) : _('Czekam na kolejną stronę…')) : done ? result(done) : s.busy ? _('Teraz: {x}', { x: names(s.now) }) : s.next ? _('Następne za {t}: {x}', { t: left(s.next.at), x: s.next.name }) : '');
  N.now.classList.toggle('wynik', !r?.active && !!done);
  text(N.pause, s.paused ? _('Wznów') : _('Wstrzymaj'));
  const p = $('#stan-ofert'); if (p) { text(p, stateLine()); $('#kropka-ofert').classList.toggle('trwa', !!r?.active || s.busy); }
}
function stateLine() {
  const s = V.status, r = s.round;
  if (s.paused) return _('Pilnowanie jest wstrzymane. Nowe oferty nie przychodzą.');
  if (s.offline) return _('Brak internetu.');
  if (r?.active) return _('Sprawdzam strony: {a} z {b}. Nowe oferty: {n}.', { a: r.done, b: r.total, n: r.fresh });
  if (recent()) return result(recent());
  return (s.lastOk ? _('Sprawdzone o {t}.', { t: _.clock(s.lastOk) }) : _('Zaczyna pierwsze sprawdzanie.')) + (s.next ? ' ' + _('Następna strona za {t}.', { t: left(s.next.at) }) : '');
}
function go(p) { if (p !== 'ustawienia') { draft = null; if (mine) { mine = null; apply(V.settings.look); } } if (p === 'znalezione') { page = 'strony'; tab = 'znalezione'; } else if (PAGES[p]) page = p; main.scrollTop = 0; draw(true); main.focus({ preventScroll: true }); }

/* ---------- oferty ---------- */
const pressed = (cur, opts, set) => h('div', { class: 'zakladki', role: 'group' }, opts.map(([k, t]) => h('button', { 'aria-pressed': String(cur === k), onclick: () => { set(k); draw(true); } }, t)));
const catSelect = () => h('select', { ariaLabel: _('Rodzaj pracy'), onchange: (e) => { cat = e.target.value; draw(true); } }, h('option', { value: '' }, _('Każdy rodzaj')), Object.entries(V.categories).map(([k, t]) => h('option', { value: k, selected: cat === k }, _(t))));

function offersPage() {
  const ql = q.toLowerCase();
  const all = V.offers.filter((o) => (show === 'zapisane' ? o.saved : o.status !== 'hidden' && (show === 'wszystkie' || fits(o) || o.saved)) && (!cat || o.category === cat) && (!ql || (o.title + ' ' + o.text + ' ' + o.sourceName).toLowerCase().includes(ql)));
  const groups = new Map();
  for (const o of all.slice(0, limit)) { const d = _.day(o.foundAt); (groups.get(d) ?? groups.set(d, []).get(d)).push(o); }
  return [
    h('div', { class: 'naglowek' }, h('h1', {}, fresh() ? _.n(fresh(), '{n} nowa oferta|{n} nowe oferty|{n} nowych ofert') : _('Oferty')), fresh() ? h('button', { onclick: () => act('seenAll') }, _('Oznacz jako przejrzane')) : null),
    h('div', { class: 'pasek-stanu' }, h('span', { class: 'kropka', id: 'kropka-ofert' }), h('span', { id: 'stan-ofert' })),
    updateBox(), !V.settings.welcomed && welcome(), !V.settings.profile.boost.length && !V.settings.profile.about && askWhat(),
    h('div', { class: 'pasek' }, pressed(show, [['dopasowane', _('Dopasowane')], ['wszystkie', _('Wszystkie')], ['zapisane', _('Zapisane')]], (k) => { show = k; limit = 120; }), catSelect(),
      h('input', { type: 'search', id: 'szukaj', placeholder: _('Szukaj w ofertach'), value: q, oninput: (e) => { q = e.target.value; draw(true); } })),
    ...(all.length ? [...groups].flatMap(([d, l]) => [h('h2', { class: 'dzien' }, d), h('div', { class: 'wpisy' }, l.map(offerRow))]) : [empty()]),
    all.length > limit && h('p', {}, h('button', { onclick: () => { limit += 200; draw(true); } }, _('Pokaż starsze'))),
  ];
}
function empty() {
  if (q || cat) return h('div', { class: 'pusto' }, h('p', {}, _('Żadna oferta nie pasuje do tych filtrów.')), h('button', { onclick: () => { q = ''; cat = ''; draw(true); } }, _('Wyczyść filtry')));
  if (show === 'zapisane') return h('div', { class: 'pusto' }, h('p', {}, _('Nie masz zapisanych ofert. Przy każdej ofercie jest przycisk „Zapisz”.')));
  if (!V.status.lastOk) return h('div', { class: 'pusto' }, h('p', {}, V.status.offline ? _('Komputer nie ma połączenia z internetem. Czujka zacznie pracę, gdy tylko wróci.') : _('Pierwsze sprawdzanie trwa. Oferty pojawią się tu za chwilę.')));
  return h('div', { class: 'pusto' }, h('p', {}, _('Na razie nic dobrze nie pasuje. Gdy coś się pojawi, dostaniesz powiadomienie.')), show !== 'wszystkie' && h('button', { onclick: () => { show = 'wszystkie'; draw(true); } }, _('Pokaż wszystkie oferty')));
}
function offerRow(o) {
  const isOpen = open.has(o.id);
  const toggle = () => { isOpen ? open.delete(o.id) : open.add(o.id); if (o.status === 'new') { o.status = 'seen'; call('status', o.id, 'seen'); } draw(true); };
  const note = o.warn[0] ? h('span', { class: 'warn' }, '. ' + _('Uwaga: {x}', { x: o.warn[0] })) : null;
  return h('article', { class: `wpis ${o.status === 'new' ? 'nowy' : ''} ${!shownIds.has(o.id) && seenOnce ? 'swieza' : ''} ${o.status === 'opened' ? 'otwarta' : ''} ${isOpen ? 'rozwin' : ''}` },
    h('time', { class: 'godz' }, _.clock(o.foundAt)), crest(o.level),
    h('div', {}, h('div', { class: 'tyt-rz' }, h('button', { class: 'tyt', 'aria-expanded': String(isOpen), onclick: toggle }, o.title), gearIcons(o.gear, V.gearNames)),
      h('p', { class: 'meta' }, o.pay && h('b', {}, _.pay(o.pay) + ', '), _(o.sourceName), _.place(o) && ', ' + _.place(o), note)),
    h('div', { class: 'akcje' }, h('button', { onclick: () => act('status', o.id, o.saved ? 'unsaved' : 'saved') }, o.saved ? _('Usuń z zapisanych') : _('Zapisz')), h('button', { onclick: () => act('status', o.id, 'hidden') }, _('Ukryj'))),
    isOpen && h('div', { class: 'wiecej' },
      o.warn.map((w) => h('p', { class: 'uwaga' }, _(w))),
      h('p', {}, h('b', {}, _(LEVEL[o.level]) + '. '), [o.ai?.note, ...o.why.map((w) => _(w))].filter(Boolean).join('. '), o.against.length ? h('span', { class: 'quiet' }, '. ' + _('Minusy: {x}', { x: o.against.map((w) => _(w)).join('; ') }) + '.') : null),
      gearLine(o),
      o.text && h('p', { class: 'opis sel' }, o.text.length > 700 ? o.text.slice(0, 700) + _('…') : o.text),
      h('div', { class: 'rzad' }, h('button', { class: 'main', onclick: () => act('open', o.id) }, _('Otwórz stronę z zadaniem')), h('span', { class: 'quiet' }, host(o.url)))));
}
// Trzy uczciwe odpowiedzi: wiemy co, opis o tym milczy albo strona nie pokazała pełnego opisu.
const gearLine = (o) => gearIcons(o.gear, V.gearNames, true) ?? h('p', { class: 'quiet' }, o.full ? _('Opis nie wspomina o kamerze, mikrofonie ani innym sprzęcie.') : _('Ta strona nie pokazuje wszystkich wymagań bez logowania. Sprawdź je przed zgłoszeniem.'));
function updateBox() {
  const u = V.app.update; if (!u.next) return null;
  const busy = u.progress != null;
  return h('section', { class: 'start nowa' }, h('div', { class: 'krok' }, h('h3', {}, _('Jest nowa wersja: {v}', { v: u.next.version })), !u.ready && h('button', { class: 'main', disabled: busy, onclick: () => act('installUpdate') }, busy ? _('Pobieram… {n}%', { n: Math.round(u.progress * 100) }) : V.app.mac ? _('Pobierz') : _('Zaktualizuj')),
    h('p', {}, u.ready ? _('Plik jest w Pobranych i właśnie się rozpakował. Zamknij Czujkę, przeciągnij nową do Aplikacji i wybierz „Zastąp”. Ustawienia i oferty zostaną.') : u.next.notes || _('Ustawienia i oferty zostaną.')), u.error && h('p', { class: 'warn' }, _(u.error))));
}
// Bez słów i opisu Czujka nie wie, czego szukasz, więc o tym mówi, zamiast po cichu oceniać gorzej.
const askWhat = () => h('section', { class: 'start' }, h('div', { class: 'krok' }, h('h3', {}, _('Powiedz Czujce, czego szukasz')), h('button', { class: 'main', onclick: () => { go('ustawienia'); requestAnimationFrame(() => $('#czego-szukasz')?.scrollIntoView({ block: 'start' })); } }, _('Wybierz w Ustawieniach'))),
  h('p', {}, _('Na razie Czujka ocenia oferty tylko po języku, kraju i stawce. Wybierz, czym chcesz się zajmować, a dopasowanie będzie trafniejsze.')));
function welcome() {
  return h('section', { class: 'start' }, h('div', { class: 'krok' }, h('h3', {}, _('Trzy rzeczy na start')), langSelect()),
    h('div', { class: 'krok' }, h('b', {}, _('Sprawdź powiadomienia')), h('button', { onclick: () => act('testNote') }, _('Wyślij próbne')), h('p', {}, V.app.systemBroken ? _('System zablokował zwykłe powiadomienia, więc Czujka pokazuje własne okienko w rogu ekranu. Możesz tak zostawić.') : _('Jeśli system zapyta o zgodę na powiadomienia, wybierz „Pozwól”. Potem kliknij próbne powiadomienie.'))),
    h('div', { class: 'krok' }, h('b', {}, _('Podłącz iPhone’a')), h('button', { onclick: () => go('ustawienia') }, _('Pokaż jak')), h('p', {}, _('Zajmuje dwie minuty i nic nie kosztuje.'))),
    h('div', { class: 'krok' }, h('b', {}, _('Załóż konta na najlepszych platformach')), h('button', { onclick: () => { tab = 'platformy'; go('strony'); } }, _('Zobacz polecane')), h('p', {}, _('Prolific i podobne serwisy pokazują zadania tylko po zalogowaniu. Przy każdym opisałam, jak włączyć jego własne powiadomienia.'))),
    h('p', { class: 'krok' }, h('button', { class: 'link', onclick: () => act('update', { welcomed: true }) }, _('Schowaj tę listę'))));
}

/* ---------- strony ---------- */
function sitesPage() {
  const tabs = [['platformy', _('Polecane platformy ({n})', { n: V.platforms.length })], ['pilnowane', _('Pilnowane automatycznie ({n})', { n: V.status.watching })], ['znalezione', _('Nowo znalezione ({n})', { n: V.found.length })]];
  return [
    h('div', { class: 'naglowek' }, h('h1', {}, _('Strony')), h('button', { onclick: bulk }, _('Dodaj wiele naraz'))),
    h('form', { class: 'pasek', onsubmit: addOne }, h('input', { type: 'search', id: 'adres', placeholder: _('Wklej adres strony z ofertami, np. https://…'), required: true }), h('button', { class: 'main', disabled: adding }, adding ? _('Sprawdzam stronę…') : _('Dodaj stronę'))),
    h('div', { class: 'pasek' }, pressed(tab, tabs, (k) => { tab = k; }), tab !== 'znalezione' && catSelect()),
    ...{ platformy: platforms, pilnowane: watched, znalezione: foundList }[tab](),
  ];
}
async function addOne(e) {
  e.preventDefault(); const url = $('#adres').value.trim(); if (!url) return;
  adding = true; draw(true);
  await run(() => call('addSite', url), (r) => { if (r.status === 'watched') tab = 'pilnowane'; if (r.status === 'listed') tab = 'platformy'; $('#adres').value = ''; return { watched: _('Pilnuję strony „{x}”.', { x: r.name }), listed: _('„{x}” nie ma publicznej listy ofert, więc trafia do katalogu bez automatycznego pilnowania.', { x: r.name }), dup: _('„{x}” już jest na liście.', { x: r.name }) }[r.status]; });
  adding = false; await load(); draw(true);
}
function bulk() {
  const d = $('#dlg'), ta = h('textarea', { rows: 9, placeholder: _('Wklej tu odpowiedź z czatu albo listę adresów') });
  const ok = h('button', { class: 'main' }, _('Dodaj strony'));
  d.replaceChildren(h('form', { onsubmit: async (e) => { e.preventDefault(); if (!ta.value.trim()) return; ok.disabled = true; ok.textContent = _('Sprawdzam strony…');
    const r = await run(() => call('importText', ta.value)); d.close();
    if (r) { say(r.total ? _('Pilnowane: {a}, do katalogu: {b}, już były: {c}, nieudane: {d}.', { a: r.watched, b: r.listed, c: r.dup, d: r.failed.length }) : _('Nie znalazłam w tym tekście żadnych adresów.'), !r.total); load(); } } },
    h('h3', {}, _('Dodaj wiele stron naraz')), h('p', {}, _('Skopiuj gotowe polecenie, wklej je w Claude albo Gemini, a odpowiedź wklej poniżej. Polecenie zawiera już listę stron, które znasz.')),
    h('p', {}, h('button', { type: 'button', onclick: () => run(() => call('copyPrompt'), _('Skopiowano polecenie.')) }, _('Skopiuj polecenie'))), ta,
    h('div', { class: 'rzad' }, h('button', { type: 'button', onclick: () => d.close() }, _('Anuluj')), ok)));
  d.showModal();
}
const PL_OK = { yes: 'Przyjmuje osoby z Polski', no: 'Nie przyjmuje osób z Polski', unclear: 'Nie wiadomo, czy przyjmuje osoby z Polski' };
function platforms() {
  const l = V.platforms.filter((p) => !cat || p.category === cat).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  return [h('p', { class: 'quiet pasek' }, _('Tu zadania widać dopiero po zalogowaniu, więc Czujka ich nie sprawdza. Załóż konto i włącz powiadomienia danej platformy. Większość przyjmuje tylko osoby pełnoletnie. Kolejność: od najlepiej pasujących do Ciebie.')),
    h('div', { class: 'lista' }, l.map((p) => {
      const isOpen = open.has('p' + p.id), acc = !!V.settings.accounts[p.id];
      const row = (t, v) => (v ? [h('dt', {}, t), h('dd', { class: 'sel' }, v)] : []);
      return h('article', { class: 'poz-l' + (acc ? ' konto' : '') },
        h('div', {}, h('h3', {}, p.name), h('p', {}, _(p.summary)), h('p', { class: 'male quiet' }, _(V.categories[p.category]), '. ', h('span', { class: p.poland === 'yes' ? '' : 'warn' }, _(PL_OK[p.poland] ?? PL_OK.unclear)), '. ', h('button', { class: 'link', 'aria-expanded': String(isOpen), onclick: () => { isOpen ? open.delete('p' + p.id) : open.add('p' + p.id); draw(true); } }, isOpen ? _('Zwiń') : _('Stawki, wypłaty, powiadomienia')))),
        h('div', { class: 'prawo' }, h('button', { onclick: () => act('openUrl', p.signup || p.url) }, acc ? _('Otwórz') : _('Załóż konto'))),
        isOpen && h('dl', {}, row(_('Stawki'), _(p.payNote)), row(_('Wypłata'), _(p.payout)), !/^brak potwierdzonych danych$/i.test(p.minPayout ?? '') && row(_('Najmniejsza wypłata'), _(p.minPayout)), row(_('Powiadomienia'), _(p.notify)), row(_('Zasady'), _(p.rulesNote)), p.confidence && p.confidence !== 'high' && row(_('Pewność opisu'), p.confidence === 'low' ? _('Niska. Sprawdź szczegóły na stronie platformy.') : _('Średnia. Część informacji nie jest potwierdzona u źródła.')), p.risk ? [h('dt', { class: 'warn' }, _('Na co uważać')), h('dd', { class: 'sel' }, _(p.risk))] : [],
          p.sources?.length ? [h('dt', {}, _('Źródła')), h('dd', {}, p.sources.slice(0, 4).map((u, i) => [i ? ', ' : '', h('button', { class: 'link', title: u, onclick: () => act('openUrl', u) }, host(u))]))] : [],
          h('dt', {}, _('Konto')), h('dd', {}, h('button', { class: 'link', onclick: () => act('update', { accounts: { [p.id]: !acc } }) }, acc ? _('Jednak nie mam tu konta') : _('Mam tu konto')), p.origin === 'user' && [', ', h('button', { class: 'link', onclick: () => act('removePlatform', p.id) }, _('usuń z listy'))])));
    }))];
}
function watched() {
  const l = V.sources.filter((s) => !cat || s.category === cat).sort((a, b) => (b.origin !== 'builtin') - (a.origin !== 'builtin') || (b.fails >= 3) - (a.fails >= 3) || _(a.name).localeCompare(_(b.name), LOCALE[_.lang]));
  return [h('p', { class: 'quiet pasek' }, _('Te strony Czujka sprawdza sama, bez logowania i bez AI.')),
    h('div', { class: 'lista' }, l.map((s) => h('article', { class: 'poz-l' },
      h('div', {}, h('h3', {}, h('button', { class: 'link', onclick: () => act('openUrl', s.homepage) }, _(s.name))), s.note && h('p', {}, _(s.note)),
        h('p', { class: 'male quiet' }, s.busy && h('span', { class: 'kropka trwa' }), s.busy ? _('Sprawdzam…') + ' ' : '', _(V.categories[s.category]) + '. ' + _('Co {n} min.', { n: s.everyMin }) + ' ', !s.on ? (s.off ? _('Wyłączone.') : _('Wyłączony cały rodzaj pracy.')) : s.error ? h('span', { class: 'warn' }, _(s.error)) : s.lastOk ? _('Ostatnie sprawdzenie: {t}. Następne o {u}.', { t: _.ago(s.lastOk), u: _.clock(s.nextAt) }) : _('Czeka na pierwsze sprawdzenie.'), s.origin !== 'builtin' && [' ', h('button', { class: 'link', onclick: () => act('removeSource', s.id) }, _('Usuń'))])),
      h('div', { class: 'prawo' }, h('input', { type: 'checkbox', checked: !s.off, ariaLabel: _('Pilnuj: {x}', { x: s.name }), onchange: (e) => act('setSource', s.id, e.target.checked) })))))];
}
function foundList() {
  const s = V.status;
  return [h('div', { class: 'pasek' }, h('button', { disabled: s.discovering, onclick: () => run(() => call('discover'), (n) => n ? _('Nowe strony: {n}.', { n }) : _('Tym razem nic nowego.')) }, s.discovering ? _('Szukam nowych stron…') : _('Szukaj teraz')), h('span', { class: 'quiet' }, _(s.discoverError) || (s.discoveredAt ? _('Ostatnie szukanie: {t}.', { t: _.ago(s.discoveredAt) }) + ' ' : '') + (V.settings.discover.on ? _.n(V.settings.discover.everyH, 'Czujka szuka sama co {n} godz.|Czujka szuka sama co {n} godz.|Czujka szuka sama co {n} godz.') : _('Samodzielne szukanie jest wyłączone.')))),
    V.found.length ? h('div', { class: 'lista' }, V.found.map((f) => h('article', { class: 'poz-l' },
      h('div', {}, h('h3', {}, h('button', { class: 'link', onclick: () => act('openUrl', f.url) }, f.name)), h('p', {}, f.note || f.desc),
        h('p', { class: 'male quiet' }, _(V.categories[f.category]) + '. ', f.aiIdea ? _('Podpowiedź Gemini.') : f.list ? _('Źródło: {x}.', { x: f.list }) : _('Wzmianki w sieci: {n}.', { n: f.n }), ' ', f.source ? _('Da się pilnować automatycznie.') : _('Trafi do polecanych platform, bez automatycznego pilnowania.'), ' ', h('span', { class: 'warn' }, _('Niesprawdzona, zajrzyj najpierw.')))),
      h('div', { class: 'prawo' }, h('button', { onclick: () => act('acceptFound', f.id) }, _('Dodaj')), h('button', { onclick: () => act('ignoreFound', f.id) }, _('Odrzuć')))))) :
      h('div', { class: 'pusto' }, h('p', {}, _('Tu trafiają strony, o których ludzie piszą w sieci, a których nie masz jeszcze na liście. Powiadomię Cię, gdy coś znajdę.')))];
}

/* ---------- ustawienia ---------- */
const field = (label, op, ctl, wide) => h('div', { class: 'pole' + (wide ? ' szer' : '') }, h('div', { class: 'et' }, label), op && h('p', { class: 'op' }, op), h('div', { class: 'ster' }, ctl));
const sw = (label, checked, fn) => h('input', { type: 'checkbox', checked, ariaLabel: label, onchange: (e) => fn(e.target.checked) });
const up = (p) => act('update', p);
// Nazwy grup są tłumaczone, a słowa do wyszukiwania przychodzą z silnika (po polsku i po angielsku).
const WORD_TIPS = () => [['games', _('Testowanie gier')], ['apps', _('Testowanie aplikacji i stron')], ['studies', _('Badania i ankiety')], ['ai', _('Trenowanie i ocena AI')], ['texts', _('Korekta i analiza tekstu')], ['translate', _('Tłumaczenia')], ['transcribe', _('Transkrypcja i przepisywanie')], ['office', _('Excel, Office i wprowadzanie danych')], ['voice', _('Nagrania głosu')], ['assistant', _('Wirtualna asystencja i obsługa klienta')], ['mystery', _('Tajemniczy klient')], ['moderation', _('Moderacja treści')]];
const BLOCK_TIPS = () => [['crypto', _('Kryptowaluty')], ['gambling', _('Hazard i zakłady')], ['selling', _('MLM i sprzedaż telefoniczna')], ['adult', _('Treści dla dorosłych')]];
const ABOUT_TIPS = () => [_('Mieszkam w Polsce i mówię po polsku.'), _('Znam angielski na poziomie B2.'), _('Znam angielski na poziomie C1.'), _('Lubię testować gry i aplikacje.'), _('Dobrze piszę i poprawiam teksty.'), _('Znam Excel i pakiet Office.'), _('Mam kamerkę i mikrofon.'), _('Chętnie biorę udział w płatnych badaniach i ankietach.'), _('Szukam krótkich zadań w wolnym czasie, nie etatu.')];
function settingsPage() {
  const s = V.settings, a = V.app, words = (l) => l.join(', '), split = (t) => [...new Set(t.split(/[,\n]/).map((x) => x.trim()).filter(Boolean))].slice(0, 200);
  const mins = [['45', _('Dużo, także luźno pasujące')], ['58', _('Tylko pasujące')], ['72', _('Tylko bardzo dobrze pasujące')]];
  const cur = mins.reduce((x, y) => (Math.abs(y[0] - s.minScore) < Math.abs(x[0] - s.minScore) ? y : x))[0];
  const auto = { on: _('Włączone.'), off: _('Wyłączone.'), approve: _('System czeka na Twoją zgodę.'), dev: _('Działa po zainstalowaniu aplikacji.') }[a.autostart];
  const D = draft ??= { about: s.profile.about, boost: words(s.profile.boost), block: words(s.profile.block), dirty: false };
  const keep = (k) => (e) => { D[k] = e.target.value; D.dirty = true; };
  const about = h('textarea', { rows: 3, value: D.about, oninput: keep('about'), placeholder: _('Napisz kilka zdań o tym, co umiesz i czego szukasz.') }), boost = h('textarea', { rows: 3, value: D.boost, oninput: keep('boost'), placeholder: _('np. tester*, ankiet*, transkryp*') }), block = h('textarea', { rows: 2, value: D.block, oninput: keep('block'), placeholder: _('np. krypto, kasyno') });
  const saveProfile = () => run(() => call('update', { profile: { about: about.value.trim(), boost: split(boost.value), block: split(block.value) } }).then(() => { draft = null; }), _('Zapisano. Oferty ocenione na nowo.'));
  // Propozycje: zdanie dopisuje się do opisu, grupa słów do listy. Drugie kliknięcie je usuwa, a zmiana od razu się zapisuje.
  const same = (a, b) => a.toLowerCase() === b.toLowerCase(), has = (box, w) => split(box.value).some((x) => same(x, w));
  const tips = (items) => h('div', { class: 'propozycje', role: 'group', ariaLabel: _('Propozycje') }, h('span', { class: 'et-p' }, _('Dodaj jednym kliknięciem:')), items);
  const chip = (on, label, fn, title) => h('button', { 'aria-pressed': String(on), title, onclick: fn }, label);
  const wordTips = (box, kind, groups) => tips(groups.map(([id, label]) => {
    const l = V.suggest[kind][id], on = l.every((w) => has(box, w));
    return chip(on, label, () => { const cur = split(box.value); box.value = (on ? cur.filter((x) => !l.some((w) => same(w, x))) : [...cur, ...l.filter((w) => !has(box, w))]).join(', '); saveProfile(); }, l.join(', '));
  }));
  const aboutTips = tips(ABOUT_TIPS().map((t) => { const on = about.value.includes(t); return chip(on, t, () => { about.value = on ? about.value.replace(t, ' ').replace(/\s{2,}/g, ' ').trim() : (about.value.trim() + ' ' + t).trim(); saveProfile(); }); }));
  const key = h('input', { type: 'password', id: 'klucz', placeholder: a.hasKey ? _('Klucz jest zapisany') : _('Wklej klucz z Google AI Studio'), ariaLabel: _('Klucz Gemini'), autocomplete: 'off' });
  const topic = h('input', { type: 'text', id: 'kanal', value: s.phone.topic, ariaLabel: _('Nazwa kanału') });
  return [
    h('div', { class: 'naglowek' }, h('h1', {}, _('Ustawienia'))), updateBox(),
    h('h2', {}, _('Wygląd i język')), lookBox(),
    h('h2', {}, _('Powiadomienia')), h('div', { class: 'ust' },
      field(_('O czym powiadamiać'), null, h('select', { ariaLabel: _('O czym powiadamiać'), onchange: (e) => up({ minScore: Number(e.target.value), phone: { minScore: Number(e.target.value) } }) }, mins.map(([v, t]) => h('option', { value: v, selected: v === cur }, t)))),
      field(_('Wygląd'), a.systemBroken ? _('System odrzucił zwykłe powiadomienie, dlatego Czujka używa własnego okienka.') : _('Kliknięcie powiadomienia otwiera okienko oferty z linkiem do zadania.'), h('select', { ariaLabel: _('Wygląd powiadomień'), onchange: (e) => up({ notify: e.target.value }) }, [['system', _('Powiadomienia systemowe')], ['window', _('Okienko Czujki w rogu ekranu')], ['both', _('Jedno i drugie')]].map(([v, t]) => h('option', { value: v, selected: s.notify === v }, t)))),
      field(_('Dźwięk'), null, sw(_('Dźwięk'), s.sound, (v) => up({ sound: v }))),
      field(_('Cisza nocna'), _('Oferty znalezione w tym czasie dostaniesz w jednym powiadomieniu po jej zakończeniu.'), [s.quiet.on && [h('input', { type: 'time', value: s.quiet.from, ariaLabel: _('Początek ciszy'), onchange: (e) => e.target.value && up({ quiet: { from: e.target.value } }) }), '–', h('input', { type: 'time', value: s.quiet.to, ariaLabel: _('Koniec ciszy'), onchange: (e) => e.target.value && up({ quiet: { to: e.target.value } }) })], sw(_('Cisza nocna'), s.quiet.on, (v) => up({ quiet: { on: v } }))]),
      field(_('Próba'), null, [h('button', { onclick: () => act('notifySettings') }, _('Ustawienia systemu')), h('button', { onclick: () => act('testNote') }, _('Wyślij próbne'))])),
    h('h2', {}, 'iPhone'), h('div', { class: 'ust' },
      field(_('Wysyłaj oferty na telefon'), V.status.phoneError ? h('span', { class: 'warn' }, _(V.status.phoneError)) : _('Działa, gdy ten komputer jest włączony i ma internet.'), sw(_('Wysyłaj oferty na telefon'), s.phone.on, (v) => up({ phone: { on: v } }))),
      s.phone.on && h('div', { class: 'tel' }, h('div', { class: 'qr' }, qr(`${s.phone.server}/${s.phone.topic}`, svg)), h('ol', {},
        h('li', {}, _('Zainstaluj na iPhonie darmową aplikację ntfy z App Store i zezwól jej na powiadomienia.')),
        h('li', {}, rich('Stuknij w niej plus i wpisz nazwę kanału: {x}', { x: h('code', {}, s.phone.topic) })),
        h('li', {}, rich('Wróć tutaj i {x}.', { x: h('button', { class: 'link', onclick: () => run(() => call('testPhone'), _('Wysłano. Powiadomienie powinno przyjść w kilka sekund.')) }, _('wyślij próbne powiadomienie')) })),
        h('li', { class: 'quiet' }, _('Nazwa kanału działa jak hasło, więc jej nie udostępniaj. Kod QR otwiera ten sam kanał w przeglądarce telefonu.')))),
      s.phone.on && field(_('Nazwa kanału'), _('Na drugim komputerze wpisz tę samą nazwę. Telefon nie dostanie wtedy tych samych ofert dwa razy.'), [topic, h('button', { onclick: () => /^[\w-]{6,64}$/.test(topic.value.trim()) ? run(() => { delete topic.dataset.w; return call('update', { phone: { topic: topic.value.trim() } }); }, _('Zapisano kanał.')) : say(_('Nazwa może mieć od 6 do 64 znaków: litery bez polskich znaków, cyfry i myślniki.'), true) }, _('Zapisz'))], true)),
    h('h2', { id: 'czego-szukasz' }, _('Czego szukasz')), h('div', { class: 'ust' },
      ...Object.entries(V.categories).map(([k, t]) => field(_(t), null, sw(_(t), s.categories[k], (v) => up({ categories: { [k]: v } })))),
      field(_('Słowa, które podnoszą ocenę'), _('Kliknij, czym chcesz się zajmować. Każda propozycja dodaje słowa po polsku i po angielsku, bo w tych językach są ogłoszenia. Drugie kliknięcie je usuwa.') + ' ' + _('Oddzielaj przecinkami. Gwiazdka zastępuje końcówkę: „test*” znajdzie też „tester” i „testowanie”.'), [boost, wordTips(boost, 'boost', WORD_TIPS())], true),
      field(_('Słowa, które odrzucają ofertę'), _('Oferty z tymi słowami Czujka od razu odrzuci.'), [block, wordTips(block, 'block', BLOCK_TIPS())], true),
      field(_('O Tobie'), _('Z tego opisu korzysta tylko Gemini, jeśli je włączysz. Nie wpisuj danych osobowych.'), [about, aboutTips], true),
      h('div', { class: 'pole szer' }, h('div', { class: 'ster' }, h('button', { class: 'main', onclick: saveProfile }, _('Zapisz słowa i opis'))))),
    h('h2', {}, _('Twój sprzęt')), h('div', { class: 'ust' }, h('div', { class: 'pole szer' }, h('p', { class: 'op' }, s.gear.set ? _('Oferty, które wymagają czegoś innego, dostają niższą ocenę.') : _('Zaznacz, co masz. Od tej chwili oferty wymagające czegoś innego dostaną niższą ocenę. Na razie Czujka tylko pokazuje wymagany sprzęt.')),
      h('div', { class: 'sprzet' }, Object.entries(V.gearNames).map(([k, t]) => h('label', {}, h('input', { type: 'checkbox', checked: !!s.gear[k], onchange: (e) => up({ gear: { [k]: e.target.checked } }) }), ((x) => (t === 'iPhone' ? x : x[0].toLocaleUpperCase() + x.slice(1)))(_(t))))),
      h('p', { class: 'op' }, _('Czujka rozpoznaje sprzęt z opisu oferty. Jeśli opis o nim nie wspomina, nic nie pokaże.')))),
    h('h2', {}, _('Pomoc Gemini (opcjonalna)')), h('div', { class: 'ust' },
      field(_('Klucz Gemini'), rich('Bez klucza wszystko działa, tylko oceny są prostsze. Klucz bezpłatnego planu utworzysz w {x}. Subskrypcja Gemini Pro go nie zastępuje. W bezpłatnym planie Google może używać przesłanych treści do ulepszania swoich usług.', { x: h('button', { class: 'link', onclick: () => act('openUrl', 'https://aistudio.google.com/apikey') }, 'Google AI Studio') }),
        [key, h('button', { onclick: () => run(() => call('setKey', key.value).then((m) => { key.value = ''; return m; }), (m) => m ? _('Klucz działa. Model: {x}.', { x: m }) : _('Usunięto klucz.')) }, _('Zapisz klucz')), a.hasKey && h('button', { onclick: () => run(() => call('setKey', ''), _('Usunięto klucz.')) }, _('Usuń'))], true),
      field(_('Używaj Gemini'), V.status.ai.error ? h('span', { class: 'warn' }, _(V.status.ai.error)) : _('Ocenia tylko oferty z pogranicza i sprawdza nowo znalezione strony.'), sw(_('Używaj Gemini'), s.ai.on, (v) => up({ ai: { on: v } }))),
      field(_('Limit zapytań na dobę'), _('Dzisiejsze zapytania: {n}. Zużyte tokeny: {x}. Jedno zapytanie ocenia do 15 ofert.', { n: V.status.ai.calls, x: V.status.ai.tokens }), h('input', { type: 'number', min: 1, max: 200, value: s.ai.daily, ariaLabel: _('Limit zapytań na dobę'), onchange: (e) => up({ ai: { daily: Number(e.target.value) } }) }))),
    h('h2', {}, _('Działanie w tle')), h('div', { class: 'ust' },
      field(_('Uruchamiaj razem z komputerem'), auto, [a.autostart === 'approve' && h('button', { onclick: () => act('loginSettings') }, _('Otwórz ustawienia systemu')), sw(_('Uruchamiaj razem z komputerem'), s.autostart, (v) => up({ autostart: v }))]),
      field(_('Samodzielnie szukaj nowych stron'), null, [h('select', { ariaLabel: _('Jak często szukać'), onchange: (e) => up({ discover: { everyH: Number(e.target.value) } }) }, [6, 12, 24, 72].map((n) => h('option', { value: n, selected: s.discover.everyH === n }, n < 24 ? _.n(n, 'co {n} godz.|co {n} godz.|co {n} godz.') : n === 24 ? _('raz dziennie') : _('co 3 dni')))), sw(_('Samodzielnie szukaj nowych stron'), s.discover.on, (v) => up({ discover: { on: v } }))]),
      field(_('Zamknięcie okna'), a.mac ? _('Czujka działa dalej. Znajdziesz ją przy zegarze na górnym pasku.') : _('Czujka działa dalej. Znajdziesz ją przy zegarze, czasem pod strzałką.'), h('span', { class: 'quiet' }, _('Wersja {v}', { v: a.version }))),
      a.update.on && field(_('Aktualizacje'), a.update.next ? _('Dostępna wersja {v}.', { v: a.update.next.version }) : a.update.error ? h('span', { class: 'warn' }, _(a.update.error)) : a.update.at ? _('Masz najnowszą wersję. Ostatnie sprawdzenie: {t}.', { t: _.ago(a.update.at) }) : _('Czujka sprawdza je sama. Lista stron odświeża się bez instalowania.'), [h('button', { onclick: () => run(() => call('checkUpdate'), (v) => (v ? _('Dostępna wersja {v}.', { v }) : _('Masz najnowszą wersję.'))) }, _('Sprawdź')), sw(_('Aktualizacje'), s.updates.on, (v) => up({ updates: { on: v } }))]),
      field(_('Coś nie działa?'), _('Zapisz raport i wyślij go w rozmowie z Claude. Nie ma w nim klucza Gemini ani nazwy kanału telefonu.'), h('button', { onclick: () => run(() => call('report'), (ok) => ok ? _('Zapisano raport.') : _('Nie zapisano raportu.')) }, _('Zapisz raport')))),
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
  return h('button', { class: 'motyw', 'aria-pressed': String(L.theme === id), onclick: () => setLook({ theme: id }) }, box, h('b', {}, THEMES[id] ? _(t.name) : t.name));
}
let mine = null;
const langSelect = () => h('select', { ariaLabel: 'Language', onchange: (e) => act('update', { lang: e.target.value }) }, [['auto', _('Jak w systemie')], ...Object.entries(LANGS)].map(([k, t]) => h('option', { value: k, selected: V.settings.lang === k, lang: k === 'auto' ? null : k }, t)));
function lookBox() {
  const L = V.settings.look, cur = themeOf(L), own = L.custom.find((c) => c.id === L.theme);
  mine ??= { name: own?.name ?? '', bok: cur.bok, tlo: cur.tlo, akcent: cur.akcent };
  const preview = () => apply({ theme: 'proba', custom: [{ id: 'proba', ...mine }] });
  const color = (k, t) => h('label', {}, t, h('input', { type: 'color', value: mine[k], oninput: (e) => { mine[k] = e.target.value; preview(); } }));
  const save = (id) => { const c = { id, name: mine.name.trim() || _('Mój motyw'), bok: mine.bok, tlo: mine.tlo, akcent: mine.akcent }; mine = null; say(_('Zapisano motyw.')); return setLook({ theme: id, custom: [...L.custom.filter((x) => x.id !== id), c] }); };
  return h('div', { class: 'ust' },
    field(LANGS[_.lang] === 'English' ? 'Language' : `${_('Język')} / Language`, _('Zmienia język aplikacji i powiadomień. Oferty zostają w języku, w którym je napisano.'), langSelect()),
    h('div', { class: 'pole szer' }, h('div', { class: 'et' }, _('Motyw')), h('div', { class: 'motywy' }, Object.entries(THEMES).map(([k, t]) => themeCard(k, t)), L.custom.map((t) => themeCard(t.id, t)))),
    field(_('Jasny czy ciemny'), null, pressed(L.mode, [['system', _('Jak w systemie')], ['light', _('Jasny')], ['dark', _('Ciemny')]], (k) => setLook({ mode: k }))),
    field(_('Wielkość'), _('Czujka sama dopasowuje się do okna. Tu możesz ją dodatkowo zmniejszyć albo powiększyć.'), pressed(String(L.size), [['0.85', _('Mniejsza')], ['1', _('Zwykła')], ['1.2', _('Większa')], ['1.4', _('Największa')]], (k) => setLook({ size: Number(k) }))),
    field(_('Czcionka'), _('Systemowa jest najostrzejsza. Atkinson Hyperlegible ma litery, które trudno ze sobą pomylić.'), pressed(L.font, [['system', _('Systemowa')], ['atkinson', 'Atkinson'], ['hanken', 'Hanken']], (k) => setLook({ font: k }))),
    field(_('Własne kolory'), _('Wybierz trzy kolory, a resztę Czujka dobierze tak, żeby tekst był czytelny.'), h('div', { class: 'wlasny' }, color('bok', _('Menu')), color('tlo', _('Tło')), color('akcent', _('Przyciski')),
      h('label', {}, _('Nazwa'), h('input', { type: 'text', value: mine.name, maxLength: 30, placeholder: _('Mój motyw'), oninput: (e) => { mine.name = e.target.value; } })),
      h('button', { class: 'main', disabled: L.custom.length >= 12, onclick: () => save('wlasny-' + Date.now().toString(36)) }, _('Zapisz jako nowy')),
      own && h('button', { onclick: () => save(own.id) }, _('Zapisz zmiany')), own && h('button', { onclick: () => { mine = null; setLook({ theme: 'czajka', custom: L.custom.filter((x) => x.id !== own.id) }); } }, _('Usuń ten motyw'))), true));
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
window.czujka.on('lang', async () => { await loadLang(); draft = null; N = null; last.clear(); V = await call('view'); draw(true); });
window.czujka.on('go', async (p) => { V = await call('view'); go(p); });
setInterval(() => { if (V && !document.hidden) drawNav(); }, 1000);
await loadLang(); V = await call('view'); for (const o of V.offers) shownIds.add(o.id); seenOnce = true;
go(location.hash.slice(1) || 'oferty');
