// Serce Czujki: pilnuje źródeł, wyłapuje nowości i decyduje, o czym powiadomić.
import { Msg } from '../ui/i18n.js';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import { JsonFile } from './store.js';
import { getText, explain, isOffline } from './fetch.js';
import { parseSource } from './parse.js';
import { scoreOffer, findPay, levelOf, learnFrom, DEFAULT_PROFILE, SUGGESTED, CATEGORIES } from './score.js';
import { canonUrl, fold, hash, siteOf } from './text.js';
import { Ai } from './ai.js';
import { Discoverer } from './discover.js';
import { detectSource } from './detect.js';
import { GEAR } from './gear.js';
import { fetchDetail, detailFor } from './details.js';
import { makeT, LANGS } from '../ui/i18n.js';
import { newTopic, pushPhone, validTopic } from './phone.js';

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
// Skrót dawnej, wpisanej na sztywno listy słów (wersje do 1.3.0).
const OLD_BOOST = 'a408c48530677157';
export const DEFAULTS = {
  welcomed: false, paused: false, minScore: 58, notify: 'system', sound: true, autostart: true,
  quiet: { on: false, from: '22:30', to: '07:30' },
  phone: { on: false, server: 'https://ntfy.sh', topic: '', minScore: 58 },
  ai: { on: true, daily: 12 },
  discover: { on: true, everyH: 12 },
  categories: { surveys: true, ai: true, gigs: true, testing: true },
  profile: DEFAULT_PROFILE, off: {}, accounts: {},
  // Dopóki użytkownik nie zaznaczy, co ma, sprzęt tylko pokazujemy, bez wpływu na ocenę.
  gear: { set: false, mic: true, camera: true, headset: true, iphone: true, mac: true, windows: true },
  updates: { on: true },
  look: { theme: 'czajka', mode: 'system', size: 1, font: 'system', custom: [] },
  lang: 'auto',
};

export class Engine extends EventEmitter {
  constructor({ dir, fetchFn, renderFn, isOnline = () => false, builtin, getKey = () => '', gapMs = 2500, version = '', T = null }) {
    super();
    this.packF = new JsonFile(path.join(dir, 'pakiet.json'), { wydanie: 0 });
    const pack = this.packF.data;
    if (pack.wydanie > (builtin.wydanie ?? 0) && pack.sources?.length) builtin = { ...builtin, ...pack };
    this.fetchFn = fetchFn; this.renderFn = renderFn; this.isOnline = isOnline; const pl = makeT('pl'); this.T = T ?? (() => pl); this.builtin = builtin; this.gapMs = gapMs;
    this.settingsF = new JsonFile(path.join(dir, 'ustawienia.json'), DEFAULTS);
    this.stateF = new JsonFile(path.join(dir, 'stan.json'), { src: {}, offers: [], urls: {}, learn: {}, ai: {}, found: [], ignored: [], ignoredNames: [], phoneQ: [], disc: {} });
    this.catalogF = new JsonFile(path.join(dir, 'strony.json'), { sources: [], platforms: [] });
    const s = this.settings;
    for (const k of ['quiet', 'phone', 'ai', 'discover', 'categories', 'profile', 'gear', 'updates', 'look']) s[k] = { ...structuredClone(DEFAULTS[k]), ...s[k] };
    // Do wersji 1.3.0 Czujka wpisywała gotowy opis i słowa jednej osoby. Niezmienione czyścimy, żeby każdy wpisał własne.
    if (s.profile.about?.startsWith('Osoba z Polski, polski ojczysty, angielski C1.')) { s.profile.about = ''; this.settingsF.save(false); }
    if (hash(String(s.profile.boost)) === OLD_BOOST) { s.profile.boost = []; this.settingsF.save(false); }
    if (!validTopic(s.phone.topic)) { s.phone.topic = newTopic(); this.settingsF.save(false); }
    this.ai = new Ai({ getKey: () => (s.ai.on ? getKey() : ''), usage: this.state.ai, limit: () => this.settings.ai.daily, lang: () => LANGS[this.T().lang], fetchFn, onUse: () => this.stateF.save() });
    // Po aktualizacji aplikacji oceniamy zapisane oferty nowymi regułami i czytamy listy od nowa, żeby uzupełnić opisy.
    if (version && this.state.version !== version) { if (this.state.version || this.state.offers.length) { this.rescore(); for (const r of Object.values(this.state.src)) delete r.etag, delete r.lastModified; } this.state.version = version; this.stateF.save(); }
    this.hosts = new Map(); this.samples = new Map(); this.running = new Set(); this.aiQueue = new Map(); this.aiLast = 0; this.offline = false; this.started = 0;
  }
  // Oferty wstrzymane przez ciszę nocną są zapisane na dysku, więc przetrwają ponowne uruchomienie.
  get held() { return this.state.offers.filter((o) => o.held); }
  get settings() { return this.settingsF.data; }
  get state() { return this.stateF.data; }
  get catalog() { return this.catalogF.data; }

  sources() { return [...this.builtin.sources.map((s) => ({ origin: 'builtin', ...s })), ...this.catalog.sources]; }
  have() { return this.settings.gear.set ? this.settings.gear : null; }
  isOn(s) { return (this.settings.off[s.id] ?? !!s.defaultOff) === false && this.settings.categories[s.category] !== false; }
  platforms() { return [...this.builtin.platforms, ...this.catalog.platforms]; }
  knownSites() {
    return new Set([...this.sources().flatMap((s) => [siteOf(s.homepage ?? s.url), siteOf(s.url)]), ...this.platforms().map((p) => siteOf(p.url)), ...this.state.found.map((f) => f.site), ...this.state.ignored].filter(Boolean));
  }
  changed(soon = true) { this.stateF.save(soon ? 800 : 60000); this.emit('changed'); }

  start() {
    this.started = Date.now();
    // Po starcie rozkładamy pierwsze sprawdzenia w czasie, zaczynając od tych, które czekają najdłużej.
    let n = 0;
    for (const s of this.sources()) { const r = this.rt(s.id); if (r.nextAt <= Date.now() || !r.nextAt) r.nextAt = Date.now() + 1500 * n++; else r.nextAt = Math.min(r.nextAt, Date.now() + s.everyMin * MIN); }
    this.timer = setInterval(() => this.tick().catch((e) => this.emit('log', e)), 5000);
    this.tick();
  }
  stop() { clearInterval(this.timer); clearInterval(this.fast); this.stateF.flush(); this.settingsF.flush(); this.catalogF.flush(); }
  wake() { const now = Date.now(); let n = 0; for (const s of this.sources()) { const r = this.rt(s.id); if ((!r.hold || r.hold < now) && now - (r.lastTry ?? 0) > 5 * MIN) r.nextAt = Math.min(r.nextAt ?? now, now + 4000 + 1200 * n++); } }
  // „Sprawdź teraz”: jedna runda przez wszystkie strony, z licznikiem postępu dla okna.
  checkNow() {
    if (this.round?.active || this.settings.paused) return this.round;
    const now = Date.now(), ids = new Set();
    for (const s of this.sources()) {
      const r = this.rt(s.id);
      // Serwis, który prosił o przerwę, zostawiamy w spokoju. Przed chwilą sprawdzonych też nie pytamy drugi raz.
      if (!this.isOn(s) || (r.limited && r.hold > now) || now - (r.lastTry ?? 0) < MIN) continue;
      r.nextAt = r.hold = 0; ids.add(s.id);
    }
    this.round = { active: ids.size > 0, total: ids.size, left: ids, fresh: 0, good: 0, errors: 0, startedAt: now, doneAt: ids.size ? 0 : now };
    if (ids.size) { clearInterval(this.fast); this.fast = setInterval(() => this.tick().catch(() => {}), 500); this.tick(); }
    this.emit('changed');
    return this.round;
  }
  roundStep(id, fresh, ok) {
    const r = this.round; if (!r?.active || !r.left.delete(id)) return;
    r.fresh += fresh.length; r.good += fresh.filter((o) => this.wants(o)).length; if (!ok) r.errors++;
    if (!r.left.size || Date.now() - r.startedAt > 4 * MIN) { r.active = false; r.doneAt = Date.now(); clearInterval(this.fast); }
    this.emit('changed');
  }
  rt(id) { return (this.state.src[id] ??= { nextAt: 0, fails: 0, ready: false, seen: [] }); }

  async tick() {
    if (this.settings.paused) return;
    const now = Date.now();
    const due = this.sources().filter((s) => this.isOn(s) && !this.running.has(s.id) && (this.rt(s.id).nextAt ?? 0) <= now)
      .sort((a, b) => this.rt(a.id).nextAt - this.rt(b.id).nextAt);
    const jobs = [];
    for (const s of due) {
      if (this.running.size >= (this.round?.active ? 6 : 4)) break;
      const host = new URL(s.url).host;
      // Jeden serwis pytamy o jedną rzecz naraz, z odstępem.
      if ((this.hosts.get(host) ?? 0) > now) continue;
      this.hosts.set(host, now + Math.max(this.gapMs, (s.gapSec ?? 0) * 1000));
      jobs.push(this.poll(s));
    }
    if (jobs.length) await Promise.allSettled(jobs);
    else this.fillOne().catch((e) => this.emit('log', e));
    this.releaseHeld();
    await this.drainPhone();
    await this.runAi();
    if (this.settings.discover.on && now - this.started > 3 * MIN && now - (this.state.disc.at ?? 0) > this.settings.discover.everyH * HOUR) this.discover().catch(() => {});
    if (now - (this.state.cleaned ?? 0) > 6 * HOUR) this.clean();
  }

  async poll(s) {
    this.running.add(s.id); this.emit('changed');
    let done = [], ok = false;
    const r = this.rt(s.id), now = Date.now();
    r.lastTry = now;
    let body = null;
    const base = Math.max(2, s.everyMin ?? 15) * MIN;
    try {
      const res = s.render && this.renderFn ? { body: await this.renderFn(s.url, s.html?.itemSelector), cache: {} } : await getText(s.url, { fetchFn: this.fetchFn, maxMb: s.maxMb, cache: { etag: r.etag, lastModified: r.lastModified } });
      this.offline = false;
      let fresh = [];
      if (res.body != null) {
        body = res.body;
        const items = parseSource(res.body, s);
        // Pusta strona to zwykle blokada albo zmiana wyglądu, a nie brak ofert.
        if (!items.length && (s.type === 'html' || s.type === 'links') && (r.count || !r.ready)) throw new Msg('Na stronie nie widać listy ofert. Mogła się zmienić albo blokuje czytniki.');
        r.etag = res.cache.etag; r.lastModified = res.cache.lastModified; r.count = items.length;
        fresh = this.intake(s, r, items);
        // Zanim powiadomimy, doczytujemy wymagania najlepszych nowych ofert. Reszta dostanie je w tle.
        if (s.detail) for (const o of fresh.filter((o) => this.wants(o)).sort((a, b) => b.score - a.score).slice(0, 4)) if (!(await this.enrich(o, s))) break;
      }
      ok = true; done = fresh;
      Object.assign(r, { lastOk: Date.now(), error: '', fails: 0, hold: 0, limited: false, nextAt: Date.now() + base * (0.92 + Math.random() * 0.16) });
      if (fresh.length) this.announce(fresh);
      this.changed(fresh.length > 0);
      return fresh;
    } catch (e) {
      // Brak sieci dotyczy wszystkich stron. Gdy internet działa, winna jest ta jedna strona.
      if (isOffline(e) && !this.isOnline()) { this.offline = true; r.nextAt = Date.now() + MIN; r.error = r.error || ''; if (!r.lastOk) r.error = explain(e); this.changed(false); return []; }
      r.fails = (r.fails ?? 0) + 1; r.error = explain(e);
      if (body) this.samples.set(s.id, body.replace(/<(script|style|svg)\b[\s\S]{0,200000}?<\/\1>/gi, '').slice(0, 30000));
      const back = Math.min(8 * HOUR, base * 2 ** Math.min(r.fails, 7));
      r.nextAt = r.hold = Date.now() + Math.max(e.retryAfterMs ?? 0, e.status === 429 ? Math.max(back, 15 * MIN) : back);
      r.limited = e.status === 429;
      if (e.status === 429) this.hosts.set(new URL(s.url).host, Date.now() + Math.max(e.retryAfterMs ?? 0, 5 * MIN));
      this.changed(false);
      return [];
    } finally { this.running.delete(s.id); this.roundStep(s.id, done, ok); }
  }

  passes(s, i) {
    const t = fold(i.title + ' ' + i.tags);
    const all = t + ' ' + fold(i.text);
    if (s.notRaw?.some((w) => new RegExp(w).test(i.title))) return false;
    if (s.titleMust?.length && !s.titleMust.some((w) => new RegExp(w, 'i').test(t))) return false;
    if (s.must?.length && !s.must.some((w) => new RegExp(w, 'i').test(all))) return false;
    if (s.not?.length && s.not.some((w) => new RegExp(w, 'i').test(t))) return false;
    return true;
  }

  intake(s, r, items) {
    const seen = new Set(r.seen), now = Date.now(), first = !r.ready, fresh = [];
    const ids = [], pass = [], bare = new Map(s.detail ? [] : this.state.offers.filter((o) => o.sourceId === s.id && !o.full && o.rid).map((o) => [o.rid, o]));
    for (const i of items) {
      const id = hash(i.id || i.url); ids.push(id);
      // Oferty zapisane bez opisu dostają go, gdy lista zaczyna go podawać.
      if (seen.has(id)) { const o = bare.get(id); if (o && i.text.length > (s.whole ? 40 : 200)) this.addText(o, s, i.text); continue; }
      const u = hash(canonUrl(i.url)), same = hash(s.id + fold(i.title).replace(/[^a-z0-9]+/g, ''));
      // Ten sam adres pokazujemy raz. Ten sam tytuł ze źródła: najwyżej raz na dobę.
      const dup = this.state.urls[u] || now - (this.state.urls[same] ?? 0) < DAY;
      this.state.urls[u] = now; if (!dup) this.state.urls[same] = now;
      if (dup || !this.passes(s, i)) continue;
      if (i.date && now - i.date > (first ? 10 : 30) * DAY && !s.full) continue;
      const sc = scoreOffer(i, s, { profile: this.settings.profile, warnings: this.builtin.warnings, learn: this.state.learn, have: this.have(), now });
      if (sc.level === 'none') { r.dropped = (r.dropped ?? 0) + 1; continue; }
      const whole = !s.detail && i.text.length > (s.whole ? 40 : 200) && (s.whole || !['html', 'links'].includes(s.type));
      pass.push({ id: hash(s.id + id), rid: id, ...(whole && { full: 1 }), sourceId: s.id, sourceName: s.name, category: s.category, title: i.title, url: i.url, text: i.text.slice(0, 1200), location: i.location, ...(i.onsite != null && { onsite: i.onsite }), tags: i.tags ?? '', adj: i.adj, rawPay: i.pay, date: i.date, foundAt: now, status: first ? 'seen' : 'new', ...sc });
    }
    // Pierwsze sprawdzenie źródła tylko zapełnia listę najlepszymi ofertami, bez zasypywania powiadomieniami.
    const keep = first ? pass.sort((a, b) => b.score - a.score).slice(0, 12) : pass;
    this.state.offers.push(...keep.sort((a, b) => (first ? a.score - b.score : (a.date ?? 0) - (b.date ?? 0))));
    if (!first) fresh.push(...keep.filter((o) => !(o.date && now - o.date > (s.full ? 45 : 3) * DAY)));
    // Źródła z pełną listą: to, co z niej zniknęło, jest już nieaktualne.
    if (s.full && ids.length) { const here = new Set(ids); for (const o of this.state.offers) if (o.sourceId === s.id && o.rid) o.gone = !here.has(o.rid); }
    r.seen = [...new Set([...ids, ...r.seen])].slice(0, Math.max(600, ids.length * 2));
    r.ready = true;
    return fresh;
  }

  // Pełny opis zmienia ocenę i pokazuje wymagany sprzęt. Na ekranie zostaje początek tekstu.
  addText(o, s, text) {
    o.text = text.slice(0, 1200); o.full = 1; o.gear = null;
    const sc = scoreOffer({ ...o, text, pay: o.rawPay || findPay(text) || o.pay }, s, { profile: this.settings.profile, warnings: this.builtin.warnings, learn: this.state.learn, have: this.have() });
    Object.assign(o, sc);
    if (o.ai && o.score > 0) { o.score = Math.round(o.score * 0.4 + o.ai.score * 0.6); o.level = levelOf(o.score); }
  }
  // Zwraca false, gdy serwis odmawia i lepiej dać mu spokój.
  async enrich(o, s) {
    const r = this.rt(s.id), now = Date.now(), job = detailFor(o, s);
    if (o.full || (o.tries ?? 0) >= 2 || !job) return true;
    if ((r.detHold ?? 0) > now) return false;
    o.tries = (o.tries ?? 0) + 1;
    try {
      const { text, closed } = await fetchDetail(job, { fetchFn: this.fetchFn });
      if (closed) o.closed = 1; else if (text.length > 80) this.addText(o, s, text);
      r.detFails = 0; return true;
    } catch (e) {
      if (isOffline(e)) { o.tries--; r.detHold = Date.now() + 5 * MIN; return false; }
      r.detFails = (r.detFails ?? 0) + 1; r.detError = explain(e);
      if ([401, 403, 429].includes(e.status) || r.detFails >= 3) { r.detHold = Date.now() + Math.max(e.retryAfterMs ?? 0, 6 * HOUR); r.detFails = 0; return false; }
      return true;
    }
  }
  // W tle uzupełniamy po jednej ofercie na raz, zaczynając od najnowszych i najlepiej pasujących.
  async fillOne() {
    if (this.filling) return;
    const now = Date.now(), by = new Map(this.sources().filter((s) => s.detail && this.isOn(s) && (this.rt(s.id).detHold ?? 0) < now).map((s) => [s.id, s]));
    if (!by.size) return;
    const free = (o) => { const x = detailFor(o, by.get(o.sourceId)); return x && (this.hosts.get(new URL(x.url).host) ?? 0) < now; };
    const o = this.state.offers.filter((o) => by.has(o.sourceId) && !o.full && !o.closed && (o.tries ?? 0) < 2 && !o.gone && o.status !== 'hidden' && now - o.foundAt < 21 * DAY && free(o)).sort((a, b) => (b.saved ? 1 : 0) - (a.saved ? 1 : 0) || b.score - a.score)[0];
    if (!o) return;
    const s = by.get(o.sourceId), { url, d } = detailFor(o, s); this.filling = true;
    this.hosts.set(new URL(url).host, now + Math.max(this.gapMs, (d.gapSec ?? 10) * 1000));
    try { await this.enrich(o, s); this.changed(true); } finally { this.filling = false; }
  }

  wants(o) { return !o.gone && !o.closed && o.score >= this.settings.minScore && !['hidden', 'opened'].includes(o.status); }
  announce(list) {
    const good = list.filter((o) => this.wants(o)).sort((a, b) => b.score - a.score);
    if (this.ai.ready) for (const o of list) if (Math.abs(o.score - this.settings.minScore) <= 16 && !o.warn.length) this.aiQueue.set(o.id, o);
    if (!good.length) return;
    for (const o of good) o.notifiedAt = Date.now();
    if (this.inQuiet()) { for (const o of good) o.held = true; return; }
    this.emit('notify', { offers: good.slice(0, 3), more: Math.max(0, good.length - 3), all: good });
    this.toPhone(good);
  }
  inQuiet(d = new Date()) {
    const q = this.settings.quiet; if (!q.on) return false;
    const m = (t) => { const [h, x] = String(t).split(':').map(Number); return h * 60 + (x || 0); };
    const n = d.getHours() * 60 + d.getMinutes(), a = m(q.from), b = m(q.to);
    return a <= b ? n >= a && n < b : n >= a || n < b;
  }
  releaseHeld() {
    if (this.inQuiet()) return;
    const held = this.held; if (!held.length) return;
    for (const o of held) delete o.held;
    const l = held.filter((o) => this.wants(o)).sort((a, b) => b.score - a.score);
    if (!l.length) return;
    this.emit('notify', { offers: l.slice(0, 1), more: l.length - 1, all: l });
    this.toPhone(l, 2);
  }
  // Treść powiadomienia w języku użytkownika: stawka, źródło, sprzęt i najważniejsza uwaga.
  lines(o) { const t = this.T(); return [t.pay(o.pay), t(o.sourceName), o.gear?.length && t('Sprzęt: {x}', { x: t.gear(o.gear, GEAR) }), o.warn[0] ? t('Uwaga: {x}', { x: o.warn[0] }) : o.ai?.note || t(o.why[0])]; }
  toPhone(list, maxSingles = 3) {
    const p = this.settings.phone; if (!p.on) return;
    const l = list.filter((o) => o.score >= p.minScore), q = this.state.phoneQ, at = Date.now(), t = this.T();
    for (const o of l.slice(0, maxSingles)) q.push({ at, title: o.title.slice(0, 110), message: this.lines(o).filter(Boolean).join('\n'), click: o.url, priority: o.level === 'great' ? 5 : 4 });
    const more = l.slice(maxSingles);
    if (more.length) q.push({ at, title: t.n(more.length, 'Jeszcze {n} nowa oferta|Jeszcze {n} nowe oferty|Jeszcze {n} nowych ofert'), message: more.slice(0, 6).map((o) => '• ' + o.title.slice(0, 80)).join('\n'), priority: 3, dedupe: false });
    this.stateF.save();
    return this.drainPhone();
  }
  // Kolejka na dysku: gdy ntfy chwilowo nie działa, wiadomość pójdzie przy następnej próbie.
  async drainPhone() {
    const q = this.state.phoneQ;
    if (this.draining || !q.length || Date.now() < (this.phoneRetry ?? 0)) return;
    if (!this.settings.phone.on) { q.length = 0; return; }
    this.draining = true;
    try {
      while (q.length) {
        const { at, ...m } = q[0];
        if (Date.now() - at < 6 * HOUR) await this.phone(m);
        q.shift(); this.stateF.save();
      }
      this.phoneError = ''; this.phoneFails = 0;
    } catch (e) {
      this.phoneFails = (this.phoneFails ?? 0) + 1; this.phoneRetry = Date.now() + Math.min(HOUR, MIN * 2 ** this.phoneFails);
      this.phoneError = explain(e); this.emit('changed');
    } finally { this.draining = false; }
  }
  phone(m) { const p = this.settings.phone; return pushPhone({ server: p.server, topic: p.topic, fetchFn: this.fetchFn, ...m }); }

  async runAi(force = false) {
    if (!this.aiQueue.size || !this.ai.ready || this.aiBusy) return;
    if (!force && this.aiQueue.size < 8 && Date.now() - this.aiLast < 10 * MIN) return;
    this.aiBusy = true; this.aiLast = Date.now();
    const batch = [...this.aiQueue.values()].sort((a, b) => b.score - a.score).slice(0, 15);
    this.aiQueue.clear();
    try {
      const late = [];
      for (const { offer: o, score, note } of await this.ai.judge(batch, this.settings.profile)) {
        const was = o.notifiedAt;
        o.ai = { score, note }; o.score = Math.round(o.score * 0.4 + score * 0.6); o.level = levelOf(o.score);
        if (!was && this.wants(o) && Date.now() - o.foundAt < DAY) late.push(o);
      }
      if (late.length) { for (const o of late) o.notifiedAt = Date.now(); if (this.inQuiet()) for (const o of late) o.held = true; else { this.emit('notify', { offers: late.slice(0, 3), more: Math.max(0, late.length - 3), all: late }); this.toPhone(late); } }
      this.changed();
    } catch { this.emit('changed'); } finally { this.aiBusy = false; }
  }

  async discover(force = false) {
    if (this.discovering) return this.discovering;
    this.state.disc.at = Date.now();
    const suggest = force || Date.now() - (this.state.disc.ideasAt ?? 0) > 6 * DAY;
    const d = new Discoverer({ sources: () => this.builtin.discovery, state: this.state, known: () => this.knownSites(), names: () => [...this.platforms(), ...this.state.found, ...this.state.ignoredNames.map((name) => ({ name }))].flatMap((p) => [p.name, p.name.replace(/\(.*\)/, '')]), fetchFn: this.fetchFn, ai: this.ai, profile: () => this.settings.profile, reject: (c) => { this.state.ignored.push(c.site); this.state.ignoredNames.push(c.name); } });
    d.gap = this.gapMs;
    this.emit('changed');
    this.discovering = d.run({ suggest }).then(({ found, errors }) => {
      if (suggest && this.ai.ready) this.state.disc.ideasAt = Date.now();
      const fresh = found.filter((f) => !this.state.found.some((x) => x.site === f.site));
      this.state.found.unshift(...fresh.map((f) => ({ ...f, id: hash(f.site), status: 'new' })));
      this.state.found = this.state.found.slice(0, 200);
      this.state.disc.error = errors.length >= Math.max(1, this.builtin.discovery.length) ? 'Nie udało się połączyć ze źródłami. Spróbuję ponownie później.' : '';
      this.state.disc.doneAt = Date.now();
      if (fresh.length) this.emit('found', fresh);
      return fresh.length;
    }).finally(() => { this.discovering = null; this.changed(); });
    return this.discovering;
  }

  // Ręczne i zbiorcze dodawanie stron.
  async addSite(url, { category, name, note } = {}) {
    const site0 = siteOf(/^https?:/i.test(url) ? url : 'https://' + url);
    const { source, page } = await detectSource(url, { fetchFn: this.fetchFn, renderFn: this.renderFn });
    if (source) {
      if (this.sources().some((s) => canonUrl(s.url) === canonUrl(source.url))) return { status: 'dup', name: source.name };
      Object.assign(source, { name: (name || source.name || site0).slice(0, 70), category: CATEGORIES[category] ? category : 'gigs', note: note ?? '' });
      // Skoro ktoś sam dodał stronę, jej ogłoszenia dostają mały bonus.
      source.bonus = 10;
      this.catalog.sources.push(source); this.catalogF.save(false);
      this.rt(source.id).nextAt = 0; this.tick();
      this.emit('changed');
      return { status: 'watched', name: source.name, kind: source.type };
    }
    if (this.platforms().some((p) => siteOf(p.url) === page.site)) return { status: 'dup', name: page.name };
    this.addPlatform({ name: name || page.name || site0, url: page.url, category, summary: note || page.desc });
    return { status: 'listed', name: page.name || site0 };
  }
  addPlatform({ name, url, category, summary }) {
    this.catalog.platforms.push({ id: 'user-' + hash(url), name: String(name).slice(0, 70), url, signup: url, category: CATEGORIES[category] ? category : 'gigs', poland: 'unclear', summary: String(summary ?? '').slice(0, 300), origin: 'user', score: 50 });
    this.catalogF.save(false); this.emit('changed');
  }
  acceptFound(id) {
    const f = this.state.found.find((x) => x.id === id); if (!f) return;
    f.status = 'added';
    if (f.source && !this.sources().some((s) => s.id === f.source.id)) {
      const s = { ...f.source, name: f.name, category: f.category, bonus: 6, origin: 'found' };
      this.catalog.sources.push(s); this.rt(s.id).nextAt = 0;
    }
    this.addPlatform({ name: f.name, url: f.url, category: f.category, summary: f.note || f.desc });
    this.changed();
  }
  ignoreFound(id) { const f = this.state.found.find((x) => x.id === id); if (!f) return; this.state.ignored.push(f.site); this.state.ignoredNames.push(f.name); this.state.found = this.state.found.filter((x) => x.id !== id); this.changed(); }
  async importText(text) {
    let list = [];
    const m = /[[{][\s\S]*[\]}]/.exec(text);
    if (m) { try { const d = JSON.parse(m[0]); list = (Array.isArray(d) ? d : d.strony ?? d.sites ?? []).filter((x) => x?.url); } catch { /* to nie JSON, szukamy adresów w tekście */ } }
    if (!list.length) list = [...new Set(String(text).match(/https?:\/\/[^\s)"'<>\]]+/g) ?? [])].map((url) => ({ url }));
    const out = { watched: 0, listed: 0, dup: 0, failed: [] };
    for (const x of list.slice(0, 40)) {
      try { out[(await this.addSite(String(x.url), { name: x.name ?? x.nazwa, category: x.category ?? x.kategoria, note: x.note ?? x.opis })).status]++; }
      catch (e) { out.failed.push(`${String(x.url).slice(0, 80)}: ${explain(e)}`); }
    }
    return { ...out, total: list.length };
  }
  // Świeża lista stron z GitHuba. Ustawienia, konta i własne strony użytkownika zostają.
  applyPack(p) { this.builtin = { ...this.builtin, ...p }; this.packF.data = p; this.packF.save(false); this.rescore(); this.tick(); }
  removeSource(id) { this.catalog.sources = this.catalog.sources.filter((s) => s.id !== id); delete this.state.src[id]; this.catalogF.save(false); this.changed(); }
  removePlatform(id) { this.catalog.platforms = this.catalog.platforms.filter((s) => s.id !== id); this.catalogF.save(false); this.changed(); }
  setSource(id, on) { this.settings.off[id] = !on; if (on) this.rt(id).nextAt = 0; this.settingsF.save(); this.emit('changed'); this.tick(); }

  setStatus(id, status) {
    const o = this.state.offers.find((x) => x.id === id); if (!o) return null;
    const weight = { opened: 1, saved: 1.5, hidden: -1.5 }[status];
    if (weight && o.learned !== status) { learnFrom(this.state.learn, o, o.sourceId, weight); o.learned = status; }
    if (status === 'saved' || status === 'unsaved') { o.saved = status === 'saved'; if (o.status === 'new') o.status = 'seen'; }
    else if (status !== 'seen' || o.status === 'new') { o.status = status; if (status === 'hidden') o.saved = false; }
    this.changed(); return o;
  }
  markAllSeen() { for (const o of this.state.offers) if (o.status === 'new') o.status = 'seen'; this.changed(); }
  rescore() {
    const by = new Map(this.sources().map((s) => [s.id, s]));
    for (const o of this.state.offers) {
      const s = by.get(o.sourceId); if (!s) continue;
      Object.assign(o, scoreOffer({ ...o, pay: o.rawPay ?? o.pay }, s, { profile: this.settings.profile, warnings: this.builtin.warnings, learn: this.state.learn, have: this.have() }));
      if (o.ai && o.score > 0) { o.score = Math.round(o.score * 0.4 + o.ai.score * 0.6); o.level = levelOf(o.score); }
    }
    this.changed();
  }
  update(patch) {
    const s = this.settings;
    for (const [k, v] of Object.entries(patch)) {
      if (!(k in DEFAULTS)) continue;
      s[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...s[k], ...v } : v;
    }
    if (!validTopic(s.phone.topic)) s.phone.topic = newTopic();
    if (!/^https:\/\/[\w.-]+/.test(s.phone.server)) s.phone.server = DEFAULTS.phone.server;
    if (s.lang !== 'auto' && !LANGS[s.lang]) s.lang = 'auto';
    const L = s.look, col = (c) => /^#[0-9a-f]{6}$/i.test(c);
    if (!['system', 'light', 'dark'].includes(L.mode)) L.mode = 'system';
    if (!['system', 'atkinson', 'hanken'].includes(L.font)) L.font = 'system';
    L.size = Math.max(0.7, Math.min(1.8, Number(L.size) || 1));
    L.custom = (Array.isArray(L.custom) ? L.custom : []).filter((c) => c && /^wlasny-\w{1,20}$/.test(c.id) && col(c.bok) && col(c.tlo) && col(c.akcent)).slice(0, 12).map((c) => ({ id: c.id, name: String(c.name || 'Mój motyw').slice(0, 30), bok: c.bok, tlo: c.tlo, akcent: c.akcent }));
    s.minScore = Math.max(20, Math.min(95, Number(s.minScore) || 58));
    s.ai.daily = Math.max(1, Math.min(200, Number(s.ai.daily) || 12));
    this.settingsF.save(false);
    if (patch.gear) s.gear.set = true;
    if (patch.profile || patch.gear) this.rescore();
    this.emit('changed');
    if (patch.paused === false || patch.categories) this.tick();
  }
  clean() {
    const now = Date.now(); this.state.cleaned = now;
    const keep = this.state.offers.filter((o) => o.saved || now - o.foundAt < (o.status === 'hidden' || o.gone ? 5 : 30) * DAY);
    const extra = keep.length - 1500; let cut = 0;
    this.state.offers = extra > 0 ? keep.filter((o) => o.saved || cut++ >= extra) : keep;
    for (const [k, t] of Object.entries(this.state.urls)) if (now - t > 45 * DAY) delete this.state.urls[k];
    this.stateF.save();
  }

  visible() {
    const l = this.state.offers.filter((o) => o.saved || (!o.gone && !o.closed && o.level !== 'none'));
    return l.filter((o, i) => o.saved || i >= l.length - 1000).reverse();
  }
  // Jedna liczba dla okna, zasobnika i Docka.
  unread() { return this.state.offers.filter((o) => o.status === 'new' && !o.gone && !o.closed && o.score >= this.settings.minScore); }

  // Raport do naprawiania usterek: stan stron i przykładowe tytuły, bez kluczy i nazwy kanału telefonu.
  report() {
    return {
      czas: new Date().toISOString(), jezyk: this.T().lang, ofert: this.state.offers.length, wstrzymane: this.settings.paused, offline: this.offline, prog: this.settings.minScore, telefon: { wlaczony: this.settings.phone.on, blad: this.phoneError ?? '', kolejka: this.state.phoneQ.length }, ai: { zapytan: this.state.ai.calls ?? 0, tokenow: this.state.ai.tokens ?? 0, blad: this.ai.lastError }, zapis: this.stateF.error ?? '',
      odkrywanie: { ostatnio: this.state.disc.doneAt ?? 0, blad: this.state.disc.error ?? '', znalezione: this.state.found.map((f) => `${f.name} | ${f.url} | ${f.status}`) },
      zrodla: this.sources().map((s) => { const r = this.state.src[s.id] ?? {}, l = this.state.offers.filter((o) => o.sourceId === s.id); return { id: s.id, adres: s.url, wlaczone: this.isOn(s), ostatnioOk: r.lastOk ? new Date(r.lastOk).toISOString() : null, pozycji: r.count ?? null, odrzucone: r.dropped ?? 0, bledow: r.fails ?? 0, blad: r.error ?? '', pelneOpisy: `${l.filter((o) => o.full).length} z ${l.length}${r.detError ? ', ' + makeT('pl')(r.detError) : ''}`, probka: this.samples.get(s.id), oferty: l.slice(-12).map((o) => [o.score, o.title, makeT('pl').pay(o.pay), o.location, o.status, o.url, o.date ? new Date(o.date).toISOString() : null, o.gear?.length ? 'sprzęt: ' + makeT('pl').gear(o.gear, GEAR) : '', o.notifiedAt ? 'powiadomiono' : ''].join(' | ')) }; }),
    };
  }
  view() {
    const src = this.sources().map((s) => { const r = this.state.src[s.id] ?? {}; return { id: s.id, name: s.name, category: s.category, homepage: s.homepage ?? s.url, everyMin: s.everyMin, origin: s.origin, note: s.note ?? '', type: s.type, on: this.isOn(s), off: this.settings.off[s.id] ?? !!s.defaultOff, lastOk: r.lastOk ?? 0, nextAt: r.nextAt ?? 0, busy: this.running.has(s.id), error: r.error ?? '', fails: r.fails ?? 0, count: r.count ?? 0 }; });
    const on = src.filter((s) => s.on);
    return {
      offers: this.visible(), sources: src, platforms: this.platforms(), found: this.state.found.filter((f) => f.status === 'new'),
      settings: this.settings, categories: CATEGORIES, gearNames: GEAR, suggest: SUGGESTED,
      status: { paused: this.settings.paused, offline: this.offline, watching: on.length, broken: on.filter((s) => s.fails >= 3).length, lastOk: Math.max(0, ...on.map((s) => s.lastOk)), busy: this.running.size > 0, now: src.filter((s) => s.busy).map((s) => s.name),
        round: this.round && { active: this.round.active, total: this.round.total, done: this.round.total - this.round.left.size, fresh: this.round.fresh, good: this.round.good, errors: this.round.errors, doneAt: this.round.doneAt },
        next: on.filter((s) => !s.busy && s.nextAt).reduce((a, s) => (!a || s.nextAt < a.at ? { at: s.nextAt, name: s.name } : a), null), discovering: !!this.discovering, discoveredAt: this.state.disc.doneAt ?? 0, discoverError: this.state.disc.error ?? '', phoneError: this.phoneError ?? '', held: this.held.length,
        ai: { calls: this.state.ai.day === new Date().toLocaleDateString('sv') ? this.state.ai.calls : 0, tokens: this.state.ai.day === new Date().toLocaleDateString('sv') ? this.state.ai.tokens : 0, total: this.state.ai.total ?? 0, error: this.ai.lastError, model: this.ai.modelName ?? '' } },
    };
  }
}
