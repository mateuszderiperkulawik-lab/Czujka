import { $, h, crest, LEVEL, ago, call, host } from './lib.js';
let list = [], at = 0, names = {};
const gear = (g) => g.filter((x) => names[x.id]).map((x) => (x.sure ? '' : 'prawdopodobnie ') + names[x.id]).join(', ');
async function load() { const p = await call('popup'); list = p.list; names = p.gearNames; at = Math.min(p.at, Math.max(0, list.length - 1)); draw(); }
function draw() {
  const o = list[at], m = $('#m'); if (!o) return m.replaceChildren();
  if (o.status === 'new') { call('status', o.id, 'seen'); o.status = 'seen'; }
  const next = () => { if (at < list.length - 1) { at++; draw(); } else call('popupClose'); };
  const go = (e) => { e.preventDefault(); call('open', o.id); if (list.length === 1) setTimeout(() => call('popupClose'), 400); };
  m.replaceChildren(
    h('div', { class: 'tresc' },
      h('div', { class: 'gora' }, h('span', { class: 'm' }, crest(o.level), LEVEL[o.level]),
        list.length > 1 && h('span', {}, h('button', { onclick: () => { at--; draw(); }, disabled: at === 0, ariaLabel: 'Poprzednia oferta' }, '‹'), ` ${at + 1} z ${list.length} `, h('button', { onclick: next, disabled: at === list.length - 1, ariaLabel: 'Następna oferta' }, '›'))),
      h('h1', { class: 'sel' }, o.title),
      o.pay && h('p', { class: 'stawka' }, o.pay),
      h('p', { class: 'quiet' }, `${o.sourceName}, ${ago(o.date ?? o.foundAt)}${o.location ? '. Miejsce: ' + o.location : ''}`),
      o.warn.map((w) => h('p', { class: 'uwaga' }, w)),
      o.ai?.note && h('p', {}, o.ai.note),
      o.gear?.length ? h('p', {}, h('b', {}, 'Potrzebny sprzęt: '), gear(o.gear)) : null,
      (o.why.length || o.against.length) ? h('ul', {}, o.why.map((w) => h('li', {}, w)), o.against.map((w) => h('li', { class: 'quiet' }, 'Minus: ' + w))) : null,
      o.text && h('p', { class: 'opis sel' }, o.text)),
    h('div', { class: 'dol' },
      h('a', { class: 'idz', href: o.url, onclick: go, title: o.url }, 'Otwórz stronę z zadaniem', h('small', {}, host(o.url))),
      o.id !== 'proba' && h('div', { class: 'rzad' },
        h('button', { onclick: (e) => { o.saved = !o.saved; call('status', o.id, o.saved ? 'saved' : 'unsaved'); e.target.textContent = o.saved ? 'Usuń z zapisanych' : 'Zapisz na później'; } }, o.saved ? 'Usuń z zapisanych' : 'Zapisz na później'),
        h('button', { onclick: () => { call('status', o.id, 'hidden'); next(); } }, 'Nie dla mnie'))));
  $('.tresc').scrollTop = 0;
}
window.czujka.on('popup', load);
addEventListener('keydown', (e) => { if (e.key === 'Escape') call('popupClose'); if (e.key === 'ArrowRight' && at < list.length - 1) { at++; draw(); } if (e.key === 'ArrowLeft' && at) { at--; draw(); } });
load();
