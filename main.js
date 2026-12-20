import { app, BrowserWindow, nativeTheme, Menu, Notification, Tray, clipboard, dialog, ipcMain, nativeImage, net, powerMonitor, safeStorage, screen, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine } from './engine/engine.js';
import { safeUrl } from './engine/text.js';
import { HttpError, explain } from './engine/fetch.js';
import { checkRelease, checkPack, download } from './engine/update.js';
import { GEAR } from './engine/gear.js';
import { makeT, pickLang, Msg } from './ui/i18n.js';
import { spawn } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
const MAC = process.platform === 'darwin', WIN = process.platform === 'win32';
const APP_ID = 'pl.czujka.app', CLSID = '{7C1F6A52-3B0E-4D6B-9E57-2A9D41C0B8E3}';
const ui = (f) => path.join(here, 'ui', f);

/* ---------- język ---------- */
const dicts = new Map();
function dictOf(l) { if (!dicts.has(l)) { let d = {}; if (l !== 'pl') try { d = JSON.parse(fs.readFileSync(l === 'en' && process.env.CZUJKA_PSEUDO ? process.env.CZUJKA_PSEUDO : path.join(here, 'i18n', l + '.json'), 'utf8')); } catch (e) { console.error(e); } dicts.set(l, d); } return { ...dicts.get(l), ...engine?.packF.data.tr?.[l] }; }
let T = makeT('pl');
function setLang() { const l = pickLang(engine.settings.lang, app.getPreferredSystemLanguages()); T = makeT(l, dictOf(l), l === 'pl' || l === 'en' ? {} : dictOf('en')); }
const data = (f) => JSON.parse(fs.readFileSync(path.join(here, 'data', f), 'utf8'));

if (process.env.CZUJKA_DIR) app.setPath('userData', process.env.CZUJKA_DIR);
if (WIN) app.setAppUserModelId(app.isPackaged ? APP_ID : process.execPath);
if (!app.requestSingleInstanceLock() || process.argv.includes('--zamknij')) { app.quit(); process.exit(0); }

let win, popup, toast, tray, engine, quitting = false, popupList = [], popupAt = 0, toastList = null, systemBroken = false;
const live = new Set();

/* ---------- klucz Gemini: szyfrowany przez system ---------- */
const keyFile = () => path.join(app.getPath('userData'), 'gemini.key');
let key = '';
function loadKey() { try { const b = fs.readFileSync(keyFile()); key = safeStorage.decryptString(b); } catch { key = ''; } }
function saveKey(k) {
  key = String(k ?? '').trim();
  if (!key) { fs.rmSync(keyFile(), { force: true }); return; }
  if (!safeStorage.isEncryptionAvailable()) throw new Msg('System nie pozwala bezpiecznie zapisać klucza.');
  fs.writeFileSync(keyFile(), safeStorage.encryptString(key), { mode: 0o600 });
}

/* ---------- wygląd ---------- */
const lookQuery = () => ({ query: { w: JSON.stringify(engine.settings.look) } });
const applyLook = () => { nativeTheme.themeSource = engine.settings.look.mode; for (const w of [win, popup, toast]) if (w && !w.isDestroyed()) w.webContents.send('look', engine.settings.look); };

/* ---------- okna ---------- */
const prefs = { preload: path.join(here, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false };
function harden(w) {
  w.webContents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: 'deny' }; });
  w.webContents.on('will-navigate', (e, url) => { e.preventDefault(); openOutside(url); });
}
function openOutside(u) { const s = safeUrl(u); if (s) shell.openExternal(s); return !!s; }

// Pierwsze okno zajmuje wygodną część ekranu, a potem pamiętamy rozmiar wybrany przez użytkownika.
function mainSize() {
  const { width: W, height: H } = screen.getPrimaryDisplay().workAreaSize, s = engine.state.win;
  if (s?.w > 300 && s.w <= W && s.h <= H) return { width: s.w, height: s.h };
  return { width: Math.round(Math.min(W * 0.92, Math.max(1080, W * 0.62))), height: Math.round(Math.min(H * 0.94, Math.max(760, H * 0.74))) };
}
function showMain(view) {
  if (!win || win.isDestroyed()) {
    win = new BrowserWindow({ ...mainSize(), minWidth: 420, minHeight: 420, show: false, title: 'Czujka', backgroundColor: '#e9efeb', autoHideMenuBar: true, icon: WIN ? path.join(here, 'build', 'icon.ico') : undefined, webPreferences: prefs });
    harden(win);
    win.loadFile(ui('index.html'), { hash: view ?? '', ...lookQuery() });
    win.once('ready-to-show', () => { win.show(); if (MAC) app.focus({ steal: true }); });
    let t; win.on('resize', () => { clearTimeout(t); t = setTimeout(() => { if (win.isDestroyed() || win.isMaximized() || win.isFullScreen()) return; const [w, h] = win.getSize(); engine.state.win = { w, h }; engine.stateF.save(5000); }, 500); });
    win.on('close', (e) => { if (!quitting) { e.preventDefault(); win.hide(); if (MAC) app.dock?.hide(); } });
  } else {
    if (view) win.webContents.send('go', view);
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
  }
  if (MAC) app.dock?.show();
}

function showPopup(list, at = 0) {
  popupList = list; popupAt = at;
  if (toast && !toast.isDestroyed()) toast.hide();
  if (!popup || popup.isDestroyed()) {
    popup = new BrowserWindow({ width: 460, height: 600, minWidth: 380, minHeight: 420, show: false, title: T('Nowa oferta'), backgroundColor: '#fafcfa', alwaysOnTop: true, fullscreenable: false, minimizable: false, maximizable: false, autoHideMenuBar: true, icon: WIN ? path.join(here, 'build', 'icon.ico') : undefined, webPreferences: prefs });
    harden(popup);
    popup.loadFile(ui('popup.html'), lookQuery());
    popup.once('ready-to-show', () => { popup.show(); popup.focus(); if (MAC) app.focus({ steal: true }); });
  } else { popup.webContents.send('popup'); popup.show(); popup.focus(); if (MAC) app.focus({ steal: true }); }
}

// Własne okienko w rogu: działa także wtedy, gdy system blokuje zwykłe powiadomienia.
function showToast(list) {
  // Gdy okienko jeszcze wisi, dokładamy nowe oferty do już pokazanych.
  const on = toast && !toast.isDestroyed() && toast.isVisible();
  toastList = on && toastList ? [...list, ...toastList.filter((o) => !list.includes(o))] : list;
  const { workArea: a } = screen.getPrimaryDisplay();
  const W = 380, H = 128, m = 14;
  const pos = { x: a.x + a.width - W - m, y: MAC ? a.y + m : a.y + a.height - H - m, width: W, height: H };
  if (!toast || toast.isDestroyed()) {
    toast = new BrowserWindow({ ...pos, show: false, frame: false, resizable: false, movable: false, alwaysOnTop: true, skipTaskbar: true, focusable: false, acceptFirstMouse: true, hasShadow: true, transparent: false, backgroundColor: '#0e4b41', webPreferences: prefs });
    if (MAC) toast.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
    harden(toast);
    toast.loadFile(ui('toast.html'), lookQuery());
    toast.once('ready-to-show', () => toast.showInactive());
  } else { toast.setBounds(pos); toast.webContents.send('toast'); toast.showInactive(); }
}

/* ---------- powiadomienia ---------- */
let lastClick = 0, noteError = '', shown = 0, clicked = 0;
function systemNote({ id, title, body, onClick, onFail, silent }) {
  if (!Notification.isSupported()) return onFail();
  const n = new Notification({ ...(id && { id }), title, body, silent, ...(MAC ? {} : { icon: path.join(here, 'build', 'icon.png') }) });
  // Trzymamy ostatnie powiadomienia, żeby kliknięcie działało także po kilku godzinach.
  live.add(n); if (live.size > 60) live.delete(live.values().next().value);
  n.on('show', () => { shown++; });
  n.on('click', () => { lastClick = Date.now(); clicked++; live.delete(n); onClick(); });
  n.on('failed', (_e, err) => { noteError = String(err); live.delete(n); console.error('Powiadomienie systemowe nie działa:', err); onFail(); });
  n.show();
}
function notifyOffers({ offers, more, all }) {
  const s = engine.settings;
  const own = s.notify === 'window' || s.notify === 'both' || (s.notify === 'system' && systemBroken);
  if (own) { showToast(all); if (s.sound && s.notify !== 'both') shell.beep(); }
  if (s.notify === 'system' || s.notify === 'both') {
    let failed = false;
    const fail = () => { systemBroken = true; if (!failed && !own) { failed = true; showToast(all); if (s.sound) shell.beep(); } send('changed'); };
    offers.forEach((o, i) => systemNote({ id: o.id === 'proba' ? undefined : o.id, title: o.title.slice(0, 120), body: ((l) => [l.slice(0, 3).filter(Boolean).join(', '), l[3]].filter(Boolean).join('\n'))(engine.lines(o)), silent: !s.sound || i > 0, onClick: () => showPopup(all, all.indexOf(o)), onFail: fail }));
    if (more) systemNote({ title: T.n(more, 'Jeszcze {n} nowa oferta|Jeszcze {n} nowe oferty|Jeszcze {n} nowych ofert'), body: T('Kliknij, żeby je przejrzeć.'), silent: true, onClick: () => showPopup(all, offers.length), onFail: fail });
  }
}
function notifyFound(list) {
  const title = T.n(list.length, 'Znalazłam {n} nową stronę do zarabiania|Znalazłam {n} nowe strony do zarabiania|Znalazłam {n} nowych stron do zarabiania');
  const body = list.slice(0, 4).map((f) => f.name).join(', ');
  if (engine.inQuiet()) return;
  systemNote({ title, body, silent: true, onClick: () => showMain('znalezione'), onFail: () => {} });
}
const sample = () => ({ id: 'proba', sourceId: 'proba', sourceName: T('Próba'), category: 'testing', title: T('Próbna oferta: test nowej gry na PC'), url: 'https://example.com/', text: T('Tak wygląda oferta po kliknięciu powiadomienia. Prawdziwe oferty mają tu opis ze strony, a przycisk poniżej prowadzi prosto do zadania.'), location: 'Online', pay: { lo: 15, hi: 15, cur: 'EUR', per: 'h' }, score: 90, level: 'great', why: [['Podana stawka']], against: [], warn: [], foundAt: Date.now(), date: Date.now(), status: 'new', gear: [{ id: 'mic', sure: true }, { id: 'headset', sure: true }] });

// Kliknięcia w powiadomienia sprzed ponownego uruchomienia aplikacji.
function reviveNotes() {
  const openOffer = (id) => { const o = engine.state.offers.find((x) => x.id === id); if (o) showPopup([o]); else showMain(); };
  if (WIN && app.isPackaged) {
    try {
      // Windows łączy kliknięcie z aplikacją przez skrót w menu Start ze stałym identyfikatorem.
      app.setToastActivatorCLSID(CLSID);
      const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Czujka.lnk');
      shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'update' : 'create', { target: process.execPath, appUserModelId: APP_ID, toastActivatorClsid: CLSID, description: 'Czujka' });
      Notification.handleActivation((d) => { if (d.type !== 'click') return; setTimeout(() => { if (Date.now() - lastClick < 1500) return; const o = engine.state.offers.find((x) => String(d.arguments).includes(x.id)); openOffer(o?.id); }, 500); });
    } catch (e) { console.error(e); }
  }
  if (MAC && app.isPackaged) Notification.getHistory().then((l) => { for (const n of l) { live.add(n); n.on('click', () => { live.delete(n); openOffer(n.id); }); } }).catch(() => {});
}

/* ---------- zasobnik systemowy ---------- */
function trayIcon() {
  const i = nativeImage.createFromPath(path.join(here, 'build', MAC ? 'trayTemplate.png' : 'tray.png'));
  if (MAC) i.setTemplateImage(true);
  return i;
}
function refreshTray() {
  if (!tray) return;
  const s = engine.settings, v = engine.unread();
  const cut = (t) => (t.length > 52 ? t.slice(0, 51) + '…' : t).replace(/&/g, '&&');
  tray.setToolTip(s.paused ? 'Czujka: ' + T('Pilnowanie wstrzymane') : v.length ? 'Czujka: ' + T.n(v.length, '{n} nowa oferta|{n} nowe oferty|{n} nowych ofert') : 'Czujka');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: T('Otwórz Czujkę'), click: () => showMain() }, { type: 'separator' },
    ...v.slice(-5).reverse().map((o) => ({ label: cut(o.title), click: () => showPopup([o]) })), ...(v.length ? [{ type: 'separator' }] : []),
    { label: T('Sprawdź teraz'), enabled: !s.paused, click: () => engine.checkNow() },
    { label: s.paused ? T('Wznów pilnowanie') : T('Wstrzymaj pilnowanie'), click: () => engine.update({ paused: !s.paused }) },
    { type: 'separator' }, { label: T('Zakończ'), click: () => { quitting = true; app.quit(); } },
  ]));
  if (MAC) app.setBadgeCount(v.length);
}
let pending;
const send = (ch, ...a) => { for (const w of [win, popup]) if (w && !w.isDestroyed()) w.webContents.send(ch, ...a); };
function onChanged() { pending ??= setTimeout(() => { pending = null; send('changed'); refreshTray(); }, 200); }

/* ---------- start razem z systemem ---------- */
function applyAutostart() { if (app.isPackaged) try { app.setLoginItemSettings({ openAtLogin: engine.settings.autostart, args: ['--ukryty'] }); } catch (e) { console.error(e); } }
function autostartState() {
  if (!app.isPackaged) return 'dev';
  const l = app.getLoginItemSettings({ args: ['--ukryty'] });
  return l.status === 'requires-approval' ? 'approve' : l.openAtLogin ? 'on' : 'off';
}

/* ---------- polecenia z okien ---------- */
const PROMPT = () => T('Znajdź w internecie 10 działających stron do dorywczego zarabiania online dla osoby mieszkającej w Polsce (badania i ankiety, trenowanie AI, drobne zlecenia, testowanie gier i aplikacji). Sprawdź, czy przyjmują osoby z Polski i czy wypłacają pieniądze. Najlepiej podaj adresy publicznych list ofert albo kanałów RSS, które da się czytać bez logowania.') + '\n' + T('O mnie: {x}', { x: engine.settings.profile.about }) + '\n' + T('Pomiń te, które już znam: {x}.', { x: [...engine.knownSites()].slice(0, 150).join(', ') }) + '\n' + T('Odpowiedz samym JSON-em, bez komentarza, w takiej postaci:') + `\n[{"name":"…","url":"https://…","category":"surveys|ai|gigs|testing","note":"${T('co to jest, ile płaci i na co uważać')}"}]`;

const str = (x, n = 4000) => String(x ?? '').slice(0, n);
const handlers = {
  view: () => ({ ...engine.view(), app: { version: app.getVersion(), mac: MAC, hasKey: !!key, autostart: autostartState(), systemBroken, update: { on: !!REPO, next: upd.next && { version: upd.next.version, notes: upd.next.notes }, progress: upd.progress, error: upd.error, at: upd.at, ready: !!upd.ready } } }),
  dict: () => ({ lang: T.lang, dict: dictOf(T.lang), backup: T.lang === 'pl' || T.lang === 'en' ? {} : dictOf('en') }),
  popup: () => ({ list: popupList.map((o) => engine.state.offers.find((x) => x.id === o.id) ?? o), at: popupAt, gearNames: GEAR }),
  toast: () => ({ first: toastList?.[0], count: toastList?.length ?? 0, gearNames: GEAR }),
  toastClick: () => { if (toastList) showPopup(toastList, 0); }, toastClose: () => toast?.hide(),
  popupClose: () => popup?.close(),
  showOffer: (id) => { const o = engine.state.offers.find((x) => x.id === id); if (o) showPopup([o]); },
  open: (id) => { const o = id === 'proba' ? sample() : engine.state.offers.find((x) => x.id === id); if (!o) return false; if (id !== 'proba') engine.setStatus(id, 'opened'); return openOutside(o.url); },
  openUrl: (u) => openOutside(str(u)),
  status: (id, st) => { if (['seen', 'saved', 'unsaved', 'hidden', 'opened'].includes(st)) engine.setStatus(id, st); },
  seenAll: () => engine.markAllSeen(),
  check: () => { engine.checkNow(); },
  update: (p) => { engine.update(p ?? {}); if (p && 'autostart' in p) applyAutostart(); if (p?.look) applyLook(); if (p && 'lang' in p) { setLang(); send('lang'); appMenu(); refreshTray(); } },
  setSource: (id, on) => engine.setSource(str(id, 80), !!on), removeSource: (id) => engine.removeSource(id), removePlatform: (id) => engine.removePlatform(id),
  addSite: (u, o) => engine.addSite(str(u, 2000), o ?? {}), importText: (t) => engine.importText(str(t, 200000)),
  acceptFound: (id) => engine.acceptFound(id), ignoreFound: (id) => engine.ignoreFound(id), discover: () => engine.discover(true),
  copyPrompt: () => clipboard.writeText(PROMPT()), copy: (t) => clipboard.writeText(str(t)),
  testNote: () => { systemBroken = false; const o = sample(); notifyOffers({ offers: [o], more: 0, all: [o] }); },
  testPhone: () => engine.phone({ title: T('Czujka jest połączona'), message: T('Tu będą przychodzić nowe oferty. Kliknięcie otwiera stronę z zadaniem.'), click: 'https://example.com/', priority: 4, tags: ['white_check_mark'], dedupe: false }),
  setKey: async (k) => { const old = key; saveKey(str(k, 400)); if (!key) { engine.ai.modelName = null; engine.emit('changed'); return ''; } engine.ai.blockedUntil = 0; try { return await engine.ai.test(); } catch (e) { saveKey(old); throw e; } finally { engine.emit('changed'); } },
  checkUpdate: async () => { await checkUpdates(true); return upd.next?.version ?? ''; }, installUpdate,
  report: async () => {
    const r = await dialog.showSaveDialog(win, { title: T('Zapisz raport'), defaultPath: path.join(app.getPath('downloads'), 'Czujka-raport.json') });
    if (r.canceled || !r.filePath) return false;
    fs.writeFileSync(r.filePath, JSON.stringify({ wersja: app.getVersion(), system: `${process.platform} ${process.arch} ${process.getSystemVersion()}`, powiadomienia: { systemoweOdrzucone: systemBroken, blad: noteError, pokazane: shown, klikniete: clicked }, autostart: autostartState(), ...engine.report() }, null, 1));
    return true;
  },
  notifySettings: () => shell.openExternal(MAC ? 'x-apple.systempreferences:com.apple.Notifications-Settings.extension' : 'ms-settings:notifications'),
  loginSettings: () => shell.openExternal(MAC ? 'x-apple.systempreferences:com.apple.LoginItems-Settings.extension' : 'ms-settings:startupapps'),
};
ipcMain.handle('czujka', async (e, name, ...args) => {
  if (!e.senderFrame?.url.startsWith('file://') || !Object.hasOwn(handlers, name)) throw new Error('Niedozwolone');
  try { return { ok: true, value: await handlers[name](...args) }; } catch (err) { return { ok: false, error: explain(err) }; }
});

/* ---------- ukryte okno dla stron, które rysują listę skryptem ---------- */
let renderBusy = Promise.resolve();
function renderPage(url, selector) {
  const job = renderBusy.then(() => renderNow(url, selector));
  renderBusy = job.catch(() => {});
  return job;
}
async function renderNow(url, selector) {
  let stop;
  const limit = new Promise((_, no) => { stop = setTimeout(() => no(new Error('timeout')), 60000); });
  const w = new BrowserWindow({ show: false, width: 1200, height: 1600, webPreferences: { partition: 'czytnik', sandbox: true, contextIsolation: true, nodeIntegration: false, images: false, webgl: false, backgroundThrottling: false } });
  w.webContents.setAudioMuted(true);
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  const work = async () => {
    let status = 200;
    w.webContents.on('did-navigate', (_e, _u, code) => { status = code; });
    await Promise.race([w.loadURL(url), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 40000))]);
    if (status >= 400) throw new HttpError(status, 0);
    const until = Date.now() + 15000;
    let html = '', last = -1;
    while (Date.now() < until) {
      const r = await w.webContents.executeJavaScript(`({ n: ${selector ? `document.querySelectorAll(${JSON.stringify(selector)}).length` : 'document.querySelectorAll("a[href]").length'}, html: document.documentElement.outerHTML })`);
      html = r.html; if (r.n > 0 && r.n === last) break;
      last = r.n; await new Promise((ok) => setTimeout(ok, 1200));
    }
    return html;
  };
  // Strona z zapętlonym skryptem nigdy nie odpowie, dlatego limit obejmuje całość.
  try { return await Promise.race([work(), limit]); } finally { clearTimeout(stop); if (!w.isDestroyed()) w.destroy(); }
}

/* ---------- aktualizacje ---------- */
const REPO = data('aktualizacje.json').repo;
const upd = { next: null, progress: null, error: '', at: 0, ready: '' };
async function checkUpdates(manual = false) {
  if (!REPO) { if (manual) throw new Msg('Ta wersja nie ma jeszcze ustawionego źródła aktualizacji.'); return; }
  if (!manual && !engine.settings.updates.on) return;
  try {
    const p = await checkPack({ repo: REPO, version: app.getVersion(), current: engine.builtin.wydanie ?? 0, fetchFn: engine.fetchFn }).catch((e) => { if (e.status !== 404) throw e; });
    if (p) { engine.applyPack(p); setLang(); send('lang'); }
    const n = await checkRelease({ repo: REPO, version: app.getVersion(), platform: process.platform, fetchFn: engine.fetchFn }).catch((e) => { if (e.status === 404) return null; throw e; });
    upd.at = Date.now(); upd.error = '';
    if (n && n.version !== upd.next?.version) {
      upd.next = n; upd.ready = '';
      if (!manual) systemNote({ title: T('Nowa wersja Czujki: {v}', { v: n.version }), body: T('Kliknij, żeby ją zainstalować.'), silent: true, onClick: () => showMain('ustawienia'), onFail: () => {} });
    } else if (!n) upd.next = null;
  } catch (e) { upd.error = explain(e); if (manual) throw e; } finally { onChanged(); }
}
async function installUpdate() {
  const n = upd.next; if (!n || upd.progress != null) return;
  const dir = app.getPath(MAC ? 'downloads' : 'temp'), file = path.join(dir, MAC ? `Czujka-Mac-${n.version}.zip` : `Czujka-Windows-${n.version}.exe`), part = file + '.part';
  upd.progress = 0; upd.error = ''; onChanged();
  const out = fs.createWriteStream(part);
  try {
    let shown = 0;
    await download(n, { fetchFn: engine.fetchFn, sink: (b) => new Promise((ok, no) => out.write(b, (e) => (e ? no(e) : ok()))), onProgress: (x) => { upd.progress = x; if (x - shown > 0.04) { shown = x; onChanged(); } } });
    await new Promise((ok, no) => out.end((e) => (e ? no(e) : ok())));
    fs.renameSync(part, file);
    if (WIN) { engine.stop(); spawn(file, ['/S'], { detached: true, stdio: 'ignore' }).unref(); quitting = true; setTimeout(() => app.quit(), 600); return; }
    upd.ready = file;
    // Mac rozpakuje plik obok, a przeniesienie do Aplikacji zostaje użytkownikowi.
    if (MAC) { await shell.openPath(file); setTimeout(() => shell.showItemInFolder(file), 1500); }
  } catch (e) { out.destroy(); fs.rmSync(part, { force: true }); upd.error = explain(e); throw e; } finally { upd.progress = null; onChanged(); }
}

// Sprawdzenie na prawdziwym systemie przed wydaniem: uruchamia wszystko, zapisuje wynik i kończy.
async function selfTest(file) {
  const wait = (s) => new Promise((ok) => setTimeout(ok, s * 1000)), out = { wersja: app.getVersion(), system: `${process.platform} ${process.arch} ${process.getSystemVersion()}` };
  try {
    await wait(5); const o = sample(); notifyOffers({ offers: [o], more: 0, all: [o] });
    await wait(6); Object.assign(out, { pokazane: shown, blad: noteError, okienkoZastepcze: !!toast?.isVisible() });
    showPopup([o]); await wait(4); out.popup = await popup.webContents.executeJavaScript('document.querySelector("a.idz")?.textContent ?? ""');
    fs.writeFileSync(file + '.popup.png', (await popup.webContents.capturePage()).toPNG()); popup.close();
    await wait(Number(process.env.CZUJKA_SAMOTEST_S ?? 120));
    out.okno = await win.webContents.executeJavaScript('document.querySelector("h1")?.textContent ?? ""');
    const js = (c) => win.webContents.executeJavaScript(c), shot = async (n) => { await wait(1); fs.writeFileSync(`${file}.${n}.png`, (await win.webContents.capturePage()).toPNG()); };
    engine.update({ welcomed: true }); await wait(1); await js('(document.querySelector(".wpis:has(.sprz) .tyt") ?? document.querySelector(".tyt"))?.click()'); await shot('okno');
    out.skala = await js('devicePixelRatio'); out.czcionka = await js('getComputedStyle(document.body).fontFamily.split(",").slice(0, 3).join() + " " + getComputedStyle(document.body).fontSize');
    for (const [l, p] of [['de', 'oferty'], ['uk', 'ustawienia'], ['fr', 'strony']]) { handlers.update({ lang: l }); await wait(1); win.webContents.send('go', p); await shot(l); }
    handlers.update({ lang: 'auto' });
    const r = engine.report(); Object.assign(out, { autostart: autostartState(), ofert: r.ofert, dzialajace: r.zrodla.filter((z) => z.ostatnioOk).length, jezyk: T.lang, sprzet: engine.state.offers.filter((o) => o.gear?.length).length, pelneOpisy: r.zrodla.map((z) => `${z.id}: ${z.pelneOpisy}`), zrodla: r.zrodla.map((z) => `${z.id}: ${z.ostatnioOk ? 'ok ' + z.pozycji : z.blad || 'nie sprawdzono'}`), zapis: r.zapis });
  } catch (e) { out.wyjatek = String(e?.stack ?? e); }
  fs.writeFileSync(file, JSON.stringify(out, null, 1)); quitting = true; app.exit(out.wyjatek || !out.popup || !out.okno ? 1 : 0);
}

const macMenu = () => [
  { label: 'Czujka', submenu: [{ role: 'about', label: T('Czujka – informacje') }, { type: 'separator' }, { role: 'hide', label: T('Ukryj Czujkę') }, { role: 'hideOthers', label: T('Ukryj pozostałe') }, { role: 'unhide', label: T('Pokaż wszystkie') }, { type: 'separator' }, { role: 'quit', label: T('Zakończ Czujkę') }] },
  { label: T('Edycja'), submenu: [{ role: 'undo', label: T('Cofnij') }, { role: 'redo', label: T('Ponów') }, { type: 'separator' }, { role: 'cut', label: T('Wytnij') }, { role: 'copy', label: T('Kopiuj') }, { role: 'paste', label: T('Wklej') }, { role: 'selectAll', label: T('Zaznacz wszystko') }] },
  { label: T('Okno'), submenu: [{ role: 'close', label: T('Zamknij okno') }, { role: 'minimize', label: T('Minimalizuj') }] },
];

const appMenu = () => Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate(macMenu()) : null);

/* ---------- rozruch ---------- */
app.on('second-instance', (_e, argv) => { if (argv.includes('--zamknij')) { quitting = true; app.quit(); } else showMain(); });
app.on('activate', () => showMain());
app.on('window-all-closed', () => {});
app.on('before-quit', () => { quitting = true; engine?.stop(); });

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  loadKey();
  // Osobna sesja bez ciasteczek: Czujka nigdy nie działa na Twoich zalogowanych kontach.
  const quiet = session.fromPartition('czytnik', { cache: false });
  quiet.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  quiet.on('will-download', (e) => e.preventDefault());
  const fetchFn = (u, o) => quiet.fetch(u, { ...o, bypassCustomProtocolHandlers: true });
  engine = new Engine({ dir: app.getPath('userData'), fetchFn, renderFn: renderPage, version: app.getVersion(), T: () => T, isOnline: () => net.isOnline(), getKey: () => key, builtin: { wydanie: data('aktualizacje.json').wydanie, sources: data('zrodla.json'), platforms: data('platformy.json'), warnings: data('ostrzezenia.json'), discovery: data('odkrywanie.json') } });
  engine.on('changed', onChanged);
  engine.on('notify', notifyOffers);
  engine.on('found', notifyFound);
  engine.on('log', (e) => console.error(e));
  setLang(); appMenu();
  nativeTheme.themeSource = engine.settings.look.mode;
  tray = new Tray(trayIcon());
  if (!MAC) tray.on('click', () => showMain());
  reviveNotes(); refreshTray(); applyAutostart();
  const hidden = process.argv.includes('--ukryty') || (MAC && app.getLoginItemSettings().wasOpenedAtLogin);
  if (hidden) { if (MAC) app.dock?.hide(); } else showMain();
  engine.start();
  setTimeout(checkUpdates, 60e3); setInterval(checkUpdates, 6 * 3600e3);
  for (const ev of ['resume', 'unlock-screen']) powerMonitor.on(ev, () => setTimeout(() => engine.wake(), 5000));
  if (process.env.CZUJKA_TEST) globalThis.czujka = { lang: () => { setLang(); send('lang'); }, upd, engine, showPopup, showToast, notifyOffers, sample, windows: () => ({ win, popup, toast }) };
  if (process.env.CZUJKA_SAMOTEST) selfTest(process.env.CZUJKA_SAMOTEST);
}).catch((e) => { dialog.showErrorBox('Czujka', String(e?.stack ?? e)); app.exit(1); });
