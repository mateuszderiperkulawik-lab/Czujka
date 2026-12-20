// Grzeczne pobieranie: przedstawia się, pyta tylko o zmiany i zwalnia, gdy serwis o to prosi.
import { m, Msg } from '../ui/i18n.js';
export const UA = 'Czujka/1.0 (osobisty czytnik ogloszen; desktop)';
const MAX_MB = 6;

export class HttpError extends Error {
  constructor(status, retryAfterMs) { super('HTTP ' + status); this.status = status; this.retryAfterMs = retryAfterMs; }
}

export async function getText(url, { fetchFn = fetch, cache = {}, timeout = 25000, accept, headers = {}, method = 'GET', body, maxMb = MAX_MB } = {}) {
  const h = { 'User-Agent': UA, 'Accept-Language': 'pl,en;q=0.8', Accept: accept ?? 'application/rss+xml, application/atom+xml, application/json, text/html;q=0.9, */*;q=0.5', ...headers };
  if (cache.etag) h['If-None-Match'] = cache.etag;
  if (cache.lastModified) h['If-Modified-Since'] = cache.lastModified;
  const res = await fetchFn(url, { method, headers: h, body, redirect: 'follow', signal: AbortSignal.timeout(timeout), credentials: 'omit', cache: 'no-store' });
  if (res.status === 304) return { status: 304, body: null, cache };
  if (!res.ok) {
    const ra = res.headers.get('retry-after');
    const ms = ra ? (/^\d+$/.test(ra) ? Number(ra) * 1000 : Date.parse(ra) - Date.now()) : 0;
    res.body?.cancel?.().catch(() => {});
    throw new HttpError(res.status, Number.isFinite(ms) && ms > 0 ? ms : 0);
  }
  const chunks = []; let size = 0;
  if (res.body?.getReader) {
    const r = res.body.getReader();
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      size += value.length;
      if (size > maxMb * 1048576) { r.cancel().catch(() => {}); throw new Msg('Strona jest za duża, żeby jej pilnować'); }
      chunks.push(value);
    }
  }
  const buf = Buffer.concat(chunks);
  const type = res.headers.get('content-type') ?? '';
  const cs = (/charset=["']?([\w-]+)/i.exec(type) ?? /<(?:meta|\?xml)[^>]+(?:charset|encoding)=["']?([\w-]+)/i.exec(buf.subarray(0, 1024).toString('latin1')))?.[1];
  let text;
  try { text = new TextDecoder(cs || 'utf-8').decode(buf); } catch { text = buf.toString('utf8'); }
  return { status: res.status, body: text, type, url: res.url || url, cache: { etag: res.headers.get('etag') ?? undefined, lastModified: res.headers.get('last-modified') ?? undefined } };
}

export function explain(e) {
  if (e?.code && Array.isArray(e.code)) return e.code;
  if (e instanceof HttpError) {
    if (e.status === 429) return m('Serwis prosi o rzadsze sprawdzanie. Czujka sama zwolni.');
    if (e.status === 401 || e.status === 403) return m('Serwis nie wpuszcza czytnika (kod {k}).', { k: String(e.status) });
    if (e.status === 404 || e.status === 410) return m('Pod tym adresem nie ma już listy (kod {k}).', { k: String(e.status) });
    if (e.status >= 500) return m('Serwis ma awarię (kod {k}).', { k: String(e.status) });
    return m('Serwis odpowiedział kodem {k}.', { k: String(e.status) });
  }
  const x = String(e?.cause?.code ?? e?.message ?? e);
  if (e?.name === 'TimeoutError' || /timeout|ETIMEDOUT/i.test(x)) return m('Serwis nie odpowiedział na czas.');
  if (/INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|NAME_NOT_RESOLVED|NETWORK_CHANGED/i.test(x)) return m('Brak połączenia z internetem albo strona nie istnieje.');
  if (/JSON|Unexpected token/i.test(x)) return m('Serwis zmienił format odpowiedzi.');
  return m(x.slice(0, 160));
}
export const isOffline = (e) => /INTERNET_DISCONNECTED|ENOTFOUND|EAI_AGAIN|NAME_NOT_RESOLVED|NETWORK_CHANGED|ENETUNREACH/i.test(String(e?.cause?.code ?? '') + String(e?.message ?? ''));
