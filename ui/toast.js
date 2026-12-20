import { $, h, bird, call, plural } from './lib.js';
let t;
const hide = (ms) => { clearTimeout(t); t = setTimeout(() => call('toastClose'), ms); };
async function load() {
  const { first: o, count } = await call('toast'); if (!o) return;
  $('#t').replaceChildren(bird('alert'), h('span', {}, h('b', {}, o.title), h('span', { class: 'n' }, [o.pay, o.sourceName].filter(Boolean).join(', ')), count > 1 && h('span', { class: 'n' }, `i jeszcze ${plural(count - 1, 'oferta', 'oferty', 'ofert')}`)));
  hide(14000);
}
$('#t').onclick = () => call('toastClick'); $('#x').onclick = () => call('toastClose');
document.body.onmouseenter = () => clearTimeout(t); document.body.onmouseleave = () => hide(5000);
window.czujka.on('toast', load); load();
