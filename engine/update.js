// Aktualizacje z GitHuba: nowa wersja aplikacji oraz świeża lista stron i zasad (same dane, bez kodu).
import { LANGS, Msg } from '../ui/i18n.js';
import { createHash } from 'node:crypto';
import { getText } from './fetch.js';
import { isPublicHost } from './detect.js';
import { ADAPTERS } from './adapters.js';
import { CATEGORIES } from './score.js';

export const newer = (a, b) => {
  const p = (v) => String(v).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const x = p(a), y = p(b);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};
const FILES = { win32: 'Czujka-Windows.exe', darwin: 'Czujka-Mac.zip' };

export async function checkRelease({ repo, version, platform, fetchFn }) {
  const r = await getText(`https://api.github.com/repos/${repo}/releases/latest`, { fetchFn, accept: 'application/vnd.github+json' });
  const d = JSON.parse(r.body);
  if (d.draft || d.prerelease || !newer(d.tag_name, version)) return null;
  const a = (d.assets ?? []).find((x) => x.name === FILES[platform]);
  const base = `https://github.com/${repo}/releases/download/`;
  // Plik musi pochodzić z tego samego repozytorium i mieć sumę kontrolną.
  if (!a || !a.browser_download_url?.toLowerCase().startsWith(base.toLowerCase())) return null;
  return { version: String(d.tag_name).replace(/^v/i, ''), notes: String(d.body ?? '').split('<!--')[0].replace(/\r/g, '').trim().slice(0, 2000), url: a.browser_download_url, size: a.size, sha256: /^sha256:([0-9a-f]{64})$/i.exec(a.digest ?? '')?.[1]?.toLowerCase() ?? null };
}

export async function download(rel, { fetchFn, onProgress = () => {}, sink }) {
  if (!rel.sha256) throw new Msg('Wydanie nie ma sumy kontrolnej, więc go nie instaluję.');
  const res = await fetchFn(rel.url, { redirect: 'follow', credentials: 'omit', signal: AbortSignal.timeout(20 * 60e3) });
  if (!res.ok) throw new Msg('Serwis odpowiedział kodem {k}.', { k: String(res.status) });
  const h = createHash('sha256'); let got = 0;
  const rd = res.body.getReader();
  for (;;) {
    const { done, value } = await rd.read(); if (done) break;
    h.update(value); got += value.length;
    if (got > 400 * 1048576) throw new Msg('Plik aktualizacji jest podejrzanie duży.');
    await sink(value); onProgress(rel.size ? got / rel.size : 0);
  }
  if (h.digest('hex') !== rel.sha256) throw new Msg('Pobrany plik jest uszkodzony albo podmieniony. Nie instaluję go.');
}

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : undefined);
const okUrl = (u) => typeof u === 'string' && /^https:\/\//.test(u) && isPublicHost(u);
const okRe = (l) => Array.isArray(l) && l.length < 200 && l.every((x) => { try { return typeof x === 'string' && x.length < 200 && !!new RegExp(x); } catch { return false; } });
const okSel = (x) => x === undefined || (typeof x === 'string' && x.length < 300);
// Przepis na pełny opis oferty: albo poprawny, albo pomijany bez szkody dla reszty źródła.
function okDetail(d) {
  if (Array.isArray(d)) { const l = d.slice(0, 8).map(okDetail).filter(Boolean); return l.length ? l : undefined; }
  if (!d || typeof d !== 'object' || !['json', 'html'].includes(d.type)) return undefined;
  if (d.match !== undefined && !okRe([d.match])) return undefined;
  if (d.url !== undefined && !okUrl(String(d.url).replace(/\$\d/g, 'x'))) return undefined;
  if (d.type === 'json' && !(Array.isArray(d.path) && d.path.length < 12 && d.path.every((x) => typeof x === 'string' && x.length < 80))) return undefined;
  if (![d.select, d.cut, d.closed].every(okSel) || (d.heads && !(Array.isArray(d.heads) && d.heads.every((h) => typeof h === 'string')))) return undefined;
  return { ...d, gapSec: num(d.gapSec, 1, 120, 8) };
}
const num = (v, a, b, d) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

// Przyjmuje tylko znane pola o rozsądnych wartościach. Błędny pakiet odrzucamy w całości.
export function cleanPack(p, version) {
  if (!p || typeof p !== 'object' || !Number.isInteger(p.wydanie)) throw new Msg('Nieczytelna lista stron.');
  if (p.minWersja && newer(p.minWersja, version)) return null;
  const sources = (p.sources ?? []).map((s) => {
    if (!/^[\w-]{2,60}$/.test(s?.id ?? '') || !okUrl(s.url) || !CATEGORIES[s.category] || !['rss', 'json', 'html', 'links'].includes(s.type)) return null;
    if (s.adapter && !Object.hasOwn(ADAPTERS, s.adapter)) return null;
    for (const k of ['not', 'notRaw', 'must', 'titleMust']) if (s[k] && !okRe(s[k])) return null;
    const detail = okDetail(s.detail);
    return { ...s, detail, name: str(s.name, 80), note: str(s.note, 300), homepage: okUrl(s.homepage) ? s.homepage : new URL(s.url).origin, everyMin: num(s.everyMin, 5, 1440, 30), gapSec: num(s.gapSec, 0, 120, 0), bonus: num(s.bonus, -50, 40, 0), maxMb: num(s.maxMb, 1, 30, undefined) };
  }).filter(Boolean);
  const platforms = (p.platforms ?? []).filter((x) => /^[\w-]{2,60}$/.test(x?.id ?? '') && okUrl(x.url) && CATEGORIES[x.category]).map((x) => ({ ...x, signup: okUrl(x.signup) ? x.signup : x.url, sources: (x.sources ?? []).filter(okUrl) }));
  const warnings = (p.warnings ?? []).filter((w) => str(w?.pattern, 80)?.length > 3 && str(w?.reason, 300)).map((w) => ({ pattern: w.pattern, reason: w.reason }));
  const discovery = (p.discovery ?? []).filter((d) => okUrl(d?.url) && ['list', 'mentions'].includes(d.mode));
  if (sources.length < 5 || platforms.length < 5 || !warnings.length) throw new Msg('Nowa lista stron jest niepełna, więc zostaje dotychczasowa.');
  const tr = {};
  for (const [l, d] of Object.entries(p.tr ?? {})) if (LANGS[l] && d && typeof d === 'object') tr[l] = Object.fromEntries(Object.entries(d).filter(([k, v]) => typeof v === 'string' && v && v.length < 2000 && k.length < 2000).slice(0, 2000));
  return { wydanie: p.wydanie, sources, platforms, warnings, discovery, tr };
}
export async function checkPack({ repo, version, current, fetchFn }) {
  const base = `https://raw.githubusercontent.com/${repo}/main/dane/`;
  if (!(JSON.parse((await getText(base + 'wydanie.json', { fetchFn, accept: 'application/json' })).body).wydanie > current)) return null;
  const r = await getText(base + 'pakiet.json', { fetchFn, accept: 'application/json' });
  const p = cleanPack(JSON.parse(r.body), version);
  return p && p.wydanie > current ? p : null;
}
