// Ocena dopasowania 0–100. Liczona na komputerze, bez AI i bez kosztów.
import { fold } from './text.js';
import { GEAR, findGear, missingGear } from './gear.js';
import { m } from '../ui/i18n.js';

export const CATEGORIES = { surveys: 'Badania i ankiety', ai: 'Trenowanie AI', gigs: 'Zlecenia', testing: 'Testowanie' };

// Każdy zaczyna od pustego opisu i sam wybiera, czego szuka.
export const DEFAULT_PROFILE = { about: '', boost: [], block: [] };
// Propozycje do kliknięcia w Ustawieniach. Słowa są po polsku i po angielsku, bo w tych językach są ogłoszenia.
export const SUGGESTED = {
  boost: {
    games: ['testowanie gier', 'tester* gier', 'game test*', 'playtest*', 'players needed', 'gameplay', 'gamer*'],
    apps: ['tester*', 'testowanie aplikacji', 'beta test*', 'usability', 'bug*', 'QA'],
    studies: ['ankiet*', 'survey*', 'badani*', 'paid study', 'research study', 'participants', 'feedback'],
    ai: ['AI train*', 'evaluat*', 'rater*', 'prompt*', 'annotat*', 'labeling', 'labelling'],
    texts: ['korekt*', 'proofread*', 'redakcj*', 'copyedit*', 'copy editor', 'analiz* tekst*', 'text analysis'],
    translate: ['tłumacz*', 'translat*', 'lokalizacj*', 'localization'],
    transcribe: ['transkryp*', 'transcri*', 'przepis*'],
    office: ['data entry', 'wprowadzanie danych', 'excel', 'word', 'powerpoint', 'ms office'],
    voice: ['nagrani* głos*', 'voice record*', 'voice over', 'lektor*', 'speech data'],
    assistant: ['virtual assistant', 'wirtualna asyst*', 'customer support', 'obsługa klienta'],
    mystery: ['tajemniczy klient', 'mystery shopp*'],
    moderation: ['moderacj*', 'content moderat*'],
  },
  block: {
    crypto: ['krypto*', 'crypto*', 'bitcoin*', 'NFT'],
    gambling: ['kasyn*', 'casino*', 'bukmacher*', 'betting', 'zakłady sportowe'],
    selling: ['MLM', 'network marketing', 'marketing sieciowy', 'telemarketing', 'cold call*'],
    adult: ['onlyfans', 'erotyczn*', 'webcam model*', 'adult content', 'treści dla dorosłych'],
  },
};

const toRe = (w) => {
  const f = fold(w).trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+').replace(/\*/g, '[a-z0-9]*');
  return f ? new RegExp('(^|[^a-z0-9])' + f + '(?=$|[^a-z0-9])', 'i') : null;
};
const cache = new Map();
const re = (w) => { if (!cache.has(w)) cache.set(w, toRe(w)); return cache.get(w); };
export const hasWord = (folded, w) => { const r = re(w); return !!r && r.test(folded); };

// Pokazujemy słowo tak, jak stoi w ogłoszeniu, a nie wzorzec z gwiazdką.
function original(raw, folded, m) {
  const at = m.index + m[1].length, len = m[0].length - m[1].length;
  return raw.length === folded.length ? raw.slice(at, at + len) : folded.slice(at, at + len);
}

const LANGS = 'german|french|spanish|italian|portuguese|dutch|swedish|norwegian|danish|finnish|czech|slovak|hungarian|romanian|bulgarian|greek|turkish|arabic|hebrew|hindi|urdu|bengali|tamil|telugu|marathi|punjabi|chinese|mandarin|cantonese|japanese|korean|vietnamese|thai|indonesian|malay|tagalog|filipino|russian|ukrainian|lithuanian|latvian|estonian|croatian|serbian|slovenian|swahili|persian|farsi|catalan|icelandic|kannada|gujarati|malayalam|afrikaans|amharic|khmer|burmese|nepali|sinhala|uzbek|kazakh|georgian|armenian|albanian|turkmen|assamese|flemish|basque|galician|zulu|yoruba|hausa|igbo|somali|pashto|dari|kurdish|azerbaijani|tajik|kyrgyz|mongolian|tibetan|lao|javanese|sundanese|cebuano|hmong|xhosa|maltese|welsh|macedonian|bosnian|montenegrin|belarusian|odia|oriya|konkani|sindhi|kashmiri|maithili|bhojpuri|uyghur|tigrinya|oromo|kinyarwanda|shona|wolof|samoan|haitian|creole|quechua|guarani|luxembourgish|yiddish|taiwanese|niemiecki\\w*|francuski\\w*|hiszpanski\\w*|wloski\\w*|ukrainski\\w*|rosyjski\\w*|czeski\\w*';
const OTHER_LANG = new RegExp(`(\\b(${LANGS})\\b[^.]{0,24}\\b(speaker|speaking|native|fluent|writer|linguist|annotator|rater|translator|evaluator|expert|language|transcri\\w*|reviewer|proofreader|specialist|trainer|tutor|to english)\\b)|(\\b(native|fluent|in|from|into|jezyk\\w*)\\s+(${LANGS})\\b)`, 'i');
const TITLE_LANG = new RegExp(`\\b(${LANGS})\\b`, 'i');
// „Polish” znaczy też „wygładzić” i „lakier”, więc samo słowo nie wystarcza. Liczy się obok słów o języku albo wielką literą w środku tytułu.
const PL_PLACE = /\b(poland|polska|polsce|pl-pl|warsaw|warszaw\w*)\b/;
const PL_LANG = /[-–(/,|:]\s*polish\s*($|[)\-–/,|])|\bpolsk(i|iego|im|iej|ich)\b|\bpolish[ -](speak\w*|native|language|linguist\w*|translat\w*|annotator\w*|rater\w*|writer\w*|reviewer\w*|voice|citizen\w*|resident\w*|user\w*|participant\w*|market|generalist|expert|specialist|tutor|teacher|transcri\w*|proofread\w*|and english|english)\b|\b(native|fluent|in|from|to|into|english|bilingual)[ /-]+polish\b(?! (my|our|your|the|a|an|this|up|it|and)\b)/;
const NOT_LANG = /\bpolish(ed|ing)\b|\b(nail|shoe|floor|car|metal|gel|stone|concrete)\s+polish|\b(and|&|edit|proofread|review|final|refine|quick|ui|design)\s+polish\b/;
const isPolish = (folded, raw, strict) => PL_LANG.test(folded) || (!strict && /\S.*\bPolish\b/.test(raw) && !NOT_LANG.test(folded));
const ABROAD = /\b(china|chinese|russia|india|indian|japan|korea|brazil|mexico|nigeria|kenya|philippines|singapore|australia|new zealand|ireland|united states|usa|canada|uae|dubai|pakistan|vietnam|indonesia|turkey|israel|germany|france|italy|spain|netherlands|sweden|norway|denmark|finland)\b/;
const GHOST = /\b(research paper|assignment|homework|essay|thesis|dissertation|coursework|prac[aey]? (magistersk\w*|licencjack\w*|dyplomow\w*|zaliczeniow\w*))\b/;
const FIXING = /\b(proofread\w*|format\w*|edit\w*|korekt\w*|redakcj\w*|bibliogra\w*|przypis\w*)\b/;
const OPEN_LOC = /\b(world ?wide|anywhere|global|international|europe|european|emea|eu|eea|cala polska|caly swiat)\b/;
const NO_PLACE = /\b(remote|zdalnie|zdalna|online|hybrid|fully|only|or|and|any|location|first)\b|[^a-z]+/g;
const US_ONLY = /\b(us|u\.s\.?|usa|united states|uk|canada|canadian|australia\w*|india|philippines|nigeria|kenya|latam|brazil|mexico)\b[\s-]*(only|residents?|based(?! (company|startup|start-up|client|firm|agency|business|team|brand|studio|org\w*))|citizens?)\b|\b(must (be|live|reside|be located|be based) (in|within)|only (open|available) (to|in)|residents of) (the )?(us|u\.s\.?|usa|united states|uk|united kingdom|canada|australia|india)\b|\[(us|usa|uk|ca|au|in)[ -]?only\]/;
const FULLTIME = /\b(full[- ]?time|pelny etat|pelen etat|umowa o prace|permanent (role|position)|fte)\b/;
const PARTTIME = /\b(part[- ]?time|freelanc\w*|contract(or)?|project[- ]based|per task|one[- ]?(time|off)|gig|dorywcz\w*|dodatkow\w*|zleceni\w*|umowa zlecenie|flexible hours|elastyczn\w*)\b/;
const SPECIAL = /\b(phd|ph\.d|doctorate|physician|doctor|nurse|attorney|lawyer|licensed|cpa|surgeon|senior (software|backend|frontend|data|machine)|staff engineer|principal|head of|director|vice president|military|medical|clinical|python|java|javascript|react|developers?|engineers?|programmers?|programist\w*|scientists?|mathematic\w*|chemist\w*|biolog\w*|physics|architects?|accountants?|electricians?|wordpress|shopify|firebase|autodesk|coding|coder|devops|aws|elektronik|\d{2}\+? years)\b/;
const BUILD = /\b(build|develop|create|design|stworzeni\w*|wykonani\w*|programowani\w*)\b.{0,30}\b(app|apps|application|website|site|game|bot\w*|plugin|store|platform|logo|strony|stron\w*|aplikacj\w*|sklepu|gry|bazy)\b/;
const SEEKER = /^\s*(\[(for hire|offer)\]|(for hire|seeking work|available)\b)|\bszukam (pracy|zlecen)\b|\bhire me\b|\bi (will|can) (do|write|design|build)\b/;
const REMOTE = /\b(remote|online|zdaln\w*|from home|z domu|work from anywhere)\b/;
const FAST = /\b(asap|urgent|pilne|quick|szybk\w*|today|dzis|same day|5 min|10 min|15 min|short task)\b/;

export const WARN_DEFAULT = [
  { pattern: 'telegram', reason: 'Prosi o kontakt przez Telegram. To częsty sposób oszustów.' },
  { pattern: 'whatsapp', reason: 'Prosi o kontakt przez WhatsApp. Sprawdź, kto to jest, zanim odpiszesz.' },
];

const CUR = '(?:usd|eur|gbp|pln|zł|zl|\\$|€|£)';
const END = '(?![a-ząćęłńóśźż])';
const MONEY = new RegExp(`(?<![a-ząćęłńóśźż])(${CUR})\\s?(\\d[\\d ,.]*k?)(?:\\s?(?:-|–|to|do)\\s?${CUR}?\\s?(\\d[\\d ,.]*k?))?(\\s?(?:/|per|an|za|na)\\s?(?:h\\b|hr|hour|godz\\w*|task|word|min\\w*))?|(\\d[\\d ,.]*)(?:\\s?(?:-|–|do)\\s?(\\d[\\d ,.]*))?\\s?(usd|eur|gbp|pln|zł|zl|€|£|\\$)${END}(\\s?(?:/|per|an|za|na)\\s?(?:h\\b|hr|hour|godz\\w*|task|word|min\\w*))?`, 'i');
export function findPay(text) {
  const m = MONEY.exec(String(text ?? ''));
  if (!m) return '';
  return m[0].replace(/\s+/g, ' ').replace(/[ ,.]+$/, '').trim();
}

export function scoreOffer(item, src, { profile = DEFAULT_PROFILE, warnings = WARN_DEFAULT, learn = {}, have = null, now = Date.now() } = {}) {
  const title = fold(item.title);
  const rest = fold([item.text, item.tags].join(' '));
  const loc = fold(item.location);
  const all = title + ' \n ' + rest;
  const why = [], against = [], warn = [];
  let s = 38 + (src.bonus ?? 0);

  for (const w of profile.block ?? []) if (hasWord(all, w)) return { score: 0, level: 'none', why: [], against: [m('Blokowane słowo: {x}', { x: w })], warn: [], pay: item.pay || findPay(item.title), gear: [] };

  const inTitle = [], inText = [];
  const skip = new Set(src.skipBoost ?? []);
  for (const w of profile.boost ?? []) {
    if (skip.has(w)) continue;
    const t = re(w)?.exec(title);
    if (t) inTitle.push(original(item.title, title, t));
    else { const r = re(w)?.exec(rest); if (r) inText.push(r[0].trim().replace(/^[^a-z0-9]+/, '')); }
  }
  const show = (l) => [...new Set(l)].filter((w, i, a) => !a.some((x, j) => j !== i && x.toLowerCase().includes(w.toLowerCase()) && x.length > w.length)).slice(0, 3).join(', ');
  if (inTitle.length) { s += Math.min(34, 20 + 7 * (inTitle.length - 1)); why.push(m('W tytule: {x}', { x: show(inTitle) })); }
  if (inText.length) { s += Math.min(14, 5 * inText.length); why.push(m('W opisie: {x}', { x: show(inText) })); }

  const tPol = isPolish(title, item.title, src.adapter === 'freelancer'), restPol = PL_LANG.test(rest) || PL_PLACE.test(rest);
  const here = PL_PLACE.test(title) || (src.lang !== 'pl' && PL_PLACE.test(loc));
  const foreign = TITLE_LANG.test(title) && (src.lang === 'pl' || !tPol);
  if (tPol) { s += 22; why.push(m('Dla osób mówiących po polsku')); }
  else if (here && !foreign) { s += 14; why.push(m('Przyjmuje osoby z Polski')); }
  else if (src.lang === 'pl') s += 8;
  else if (restPol) { s += 8; why.push(m('Opis wspomina o Polsce')); }

  if (foreign) { s -= 60; against.push(m('Wymaga innego języka')); }
  else if (src.lang !== 'pl' && !tPol && !restPol && OTHER_LANG.test(rest)) { s -= 14; against.push(m('Może wymagać innego języka')); }
  if (!tPol && !PL_PLACE.test(title) && src.lang !== 'pl' && ABROAD.test(title)) { s -= 34; against.push(m('Dotyczy innego kraju')); }
  if (GHOST.test(title) && !FIXING.test(title)) { s -= 30; against.push(m('Wygląda na pisanie cudzej pracy na studia')); }
  if (US_ONLY.test(title) || (US_ONLY.test(rest) && !restPol)) { s -= 45; against.push(m('Tylko dla osób z innych krajów')); }
  else if (loc && !PL_PLACE.test(loc)) {
    if (OPEN_LOC.test(loc)) s += 5;
    else if (loc.replace(NO_PLACE, '')) { s -= tPol ? 18 : 46; against.push(m('Miejsce: {x}', { x: item.location.slice(0, 60) })); }
  }
  if (PARTTIME.test(all)) { s += 5; } else if (FULLTIME.test(all)) { s -= 22; against.push(m('Pełny etat')); }
  if (SPECIAL.test(title)) { s -= 24; against.push(m('Wymaga specjalisty')); }
  else if (BUILD.test(title)) { s -= 18; against.push(m('To praca dla programisty lub projektanta')); }
  if (SEEKER.test(title)) { s -= 60; against.push(m('To ktoś szuka pracy, a nie zleca')); }
  if (REMOTE.test(all)) s += 3;
  if (FAST.test(title)) { s += 5; why.push(m('Szybkie zadanie')); }

  const pay = item.pay || findPay(item.title) || findPay(item.text);
  if (pay) { s += 6; why.push(m('Podana stawka')); }

  for (const w of warnings) { w.f ??= fold(w.pattern); if (w.f && all.includes(w.f) && !warn.includes(w.reason)) warn.push(w.reason); }
  if (warn.length) s -= 18 + 14 * warn.length;
  for (const a of item.adj ?? []) { s += a.d; (a.d < 0 ? against : why).push(a.t); }

  const found = (item.gear?.length ? item.gear : findGear(item.title, item.text, src.gearOnly)).map(({ id, sure }) => ({ id, sure })), lack = missingGear(found, have), gear = found.map((g) => (lack.includes(g) ? { ...g, lack: true } : g));
  if (lack.length) { const sure = lack.some((g) => g.sure); s -= sure ? 28 : 10; const x = lack.map((g) => m(GEAR[g.id])); against.push(sure ? m('Wymaga sprzętu, którego nie masz: {x}', { x }) : m('Może wymagać sprzętu, którego nie masz: {x}', { x })); }

  const l = learnDelta(item, src, learn);
  if (Math.abs(l) >= 3) { s += l; (l > 0 ? why : against).push(l > 0 ? m('Podobne do ofert, które otwierasz') : m('Podobne do ofert, które ukrywasz')); }

  if (!src.full && item.date && now - item.date > 14 * 864e5) { s -= 12; against.push(m('Ogłoszenie ma ponad dwa tygodnie')); }

  const score = Math.max(0, Math.min(100, Math.round(s)));
  return { score, level: levelOf(score), why, against, warn, pay, gear };
}
export const levelOf = (s) => (s >= 78 ? 'great' : s >= 58 ? 'good' : s >= 38 ? 'maybe' : 'none');

// Uczenie się z kliknięć: proste liczniki słów z ofert otwartych i ukrytych.
const STOP = new Set('the and for with you your our are from this that will have need looking work remote online praca oraz jest dla się sie czy lub jak przy hiring task'.split(' '));
export const tokens = (t) => [...new Set(fold(t).match(/[a-z]{4,}/g) ?? [])].filter((w) => !STOP.has(w)).slice(0, 14);
export function learnFrom(learn, item, sourceId, dir) {
  const L = learn.w ??= {};
  const add = (k, d) => { const v = Math.max(-6, Math.min(6, (L[k] ?? 0) + d)); if (v) L[k] = v; else delete L[k]; };
  for (const t of tokens(item.title)) add(t, dir);
  add('@' + sourceId, dir * 0.5);
  const keys = Object.keys(L);
  if (keys.length > 1500) for (const k of keys.sort((a, b) => Math.abs(L[a]) - Math.abs(L[b])).slice(0, 300)) delete L[k];
}
function learnDelta(item, src, learn) {
  const L = learn?.w; if (!L) return 0;
  let d = L['@' + src.id] ?? 0;
  for (const t of tokens(item.title)) { const v = L[t] ?? 0; if (Math.abs(v) >= 2) d += v; }
  return Math.max(-15, Math.min(12, Math.round(d)));
}
