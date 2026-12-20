import { $, h, crest, gearIcons, LEVEL, call, host, _, loadLang } from './lib.js';
let list = [], at = 0, names = {};
async function load() { await loadLang(); document.title = _('Nowa oferta'); const p = await call('popup'); list = p.list; names = p.gearNames; at = Math.min(p.at, Math.max(0, list.length - 1)); draw(); }
function draw() {
  const o = list[at], m = $('#m'); if (!o) return m.replaceChildren();
  if (o.status === 'new') { call('status', o.id, 'seen'); o.status = 'seen'; }
  const next = () => { if (at < list.length - 1) { at++; draw(); } else call('popupClose'); };
  const go = (e) => { e.preventDefault(); call('open', o.id); if (list.length === 1) setTimeout(() => call('popupClose'), 400); };
  m.replaceChildren(
    h('div', { class: 'tresc' },
      h('div', { class: 'gora' }, h('span', { class: 'm' }, crest(o.level), _(LEVEL[o.level])),
        list.length > 1 && h('span', {}, h('button', { onclick: () => { at--; draw(); }, disabled: at === 0, ariaLabel: _('Poprzednia oferta') }, '‹'), ' ' + _('{a} z {b}', { a: at + 1, b: list.length }) + ' ', h('button', { onclick: next, disabled: at === list.length - 1, ariaLabel: _('Następna oferta') }, '›'))),
      h('h1', { class: 'sel' }, o.title),
      o.pay && h('p', { class: 'stawka' }, _.pay(o.pay)),
      h('p', { class: 'quiet' }, `${_(o.sourceName)}, ${_.ago(o.date ?? o.foundAt)}${_.place(o) ? '. ' + _('Miejsce: {x}', { x: _.place(o) }) : ''}`),
      o.warn.map((w) => h('p', { class: 'uwaga' }, _(w))),
      o.ai?.note && h('p', {}, o.ai.note),
      gearIcons(o.gear, names, true) ?? (o.id !== 'proba' && h('p', { class: 'quiet' }, o.full ? _('Opis nie wspomina o kamerze, mikrofonie ani innym sprzęcie.') : _('Ta strona nie pokazuje wszystkich wymagań bez logowania. Sprawdź je przed zgłoszeniem.'))),
      (o.why.length || o.against.length) ? h('ul', {}, o.why.map((w) => h('li', {}, _(w))), o.against.map((w) => h('li', { class: 'quiet' }, _('Minus: {x}', { x: w })))) : null,
      o.text && h('p', { class: 'opis sel' }, o.text)),
    h('div', { class: 'dol' },
      h('a', { class: 'idz', href: o.url, onclick: go, title: o.url }, _('Otwórz stronę z zadaniem'), h('small', {}, host(o.url))),
      o.id !== 'proba' && h('div', { class: 'rzad' },
        h('button', { onclick: (e) => { o.saved = !o.saved; call('status', o.id, o.saved ? 'saved' : 'unsaved'); e.target.textContent = o.saved ? _('Usuń z zapisanych') : _('Zapisz na później'); } }, o.saved ? _('Usuń z zapisanych') : _('Zapisz na później')),
        h('button', { onclick: () => { call('status', o.id, 'hidden'); next(); } }, _('Nie dla mnie')))));
  $('.tresc').scrollTop = 0;
}
window.czujka.on('popup', load); window.czujka.on('lang', load);
addEventListener('keydown', (e) => { if (e.key === 'Escape') call('popupClose'); if (e.key === 'ArrowRight' && at < list.length - 1) { at++; draw(); } if (e.key === 'ArrowLeft' && at) { at--; draw(); } });
load();
