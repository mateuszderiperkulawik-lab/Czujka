// Powiadomienia na telefon przez ntfy. Wysyłamy tylko treść publicznych ogłoszeń.
import { Msg } from '../ui/i18n.js';
import { randomBytes } from 'node:crypto';
const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
export function newTopic() {
  const b = [...randomBytes(16)].map((x) => ABC[x % ABC.length]).join('');
  return 'czujka-' + b.slice(0, 5) + '-' + b.slice(5, 10) + '-' + b.slice(10, 15);
}
export const validTopic = (t) => /^[\w-]{6,64}$/.test(String(t));

export async function pushPhone({ server, topic, title, message, click, priority = 4, tags = ['moneybag'], fetchFn = fetch, dedupe = true }) {
  if (!validTopic(topic)) throw new Msg('Nieprawidłowa nazwa kanału telefonu.');
  const base = server.replace(/\/+$/, '');
  if (dedupe && click) {
    // Gdy Czujka działa na dwóch komputerach z tym samym kanałem, telefon dostaje ofertę tylko raz.
    try {
      const r = await fetchFn(`${base}/${topic}/json?poll=1&since=12h`, { signal: AbortSignal.timeout(10000), credentials: 'omit' });
      if (r.ok && (await r.text()).split('\n').some((l) => { try { return JSON.parse(l).click === click; } catch { return false; } })) return 'dup';
    } catch { /* brak historii nie blokuje wysyłki */ }
  }
  const res = await fetchFn(base + '/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ topic, title, message, priority, tags, ...(click && { click }) }), signal: AbortSignal.timeout(15000), credentials: 'omit' });
  if (!res.ok) throw res.status === 429 ? new Msg('Przekroczony dzienny limit darmowych powiadomień ntfy.') : new Msg('Serwis odpowiedział kodem {k}.', { k: String(res.status) });
  return 'sent';
}
