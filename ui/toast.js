import { $, h, bird, gearIcons, call, _, loadLang } from './lib.js';
let t;
const hide = (ms) => { clearTimeout(t); t = setTimeout(() => call('toastClose'), ms); };
async function load() {
  await loadLang(); const { first: o, count, gearNames } = await call('toast'); if (!o) return;
  $('#t').replaceChildren(bird('alert'), h('span', {}, h('b', {}, o.title), h('span', { class: 'n' }, gearIcons(o.gear, gearNames), [_.pay(o.pay), _(o.sourceName)].filter(Boolean).join(', ')), count > 1 && h('span', { class: 'n' }, _.n(count - 1, 'i jeszcze {n} oferta|i jeszcze {n} oferty|i jeszcze {n} ofert'))));
  hide(14000);
}
$('#t').onclick = () => call('toastClick'); $('#x').onclick = () => call('toastClose');
document.body.onmouseenter = () => clearTimeout(t); document.body.onmouseleave = () => hide(5000);
window.czujka.on('toast', load); load();
