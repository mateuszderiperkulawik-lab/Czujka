// Rozpoznaje w opisie oferty sprzęt, którego wymaga zadanie. „sure” znaczy, że opis mówi o nim wprost.
import { fold } from './text.js';

export const GEAR = {
  camera: 'kamerka', mic: 'mikrofon', headset: 'słuchawki', phone: 'smartfon', iphone: 'iPhone', android: 'telefon z Androidem', windows: 'komputer z Windows', mac: 'Mac',
  playstation: 'PlayStation', xbox: 'Xbox', switch: 'Nintendo Switch', vr: 'gogle VR', watch: 'smartwatch',
};
// Grupy, w których wystarczy jedno z wymienionych urządzeń.
const ANY = [['phone', 'iphone', 'android'], ['windows', 'mac'], ['playstation', 'xbox', 'switch']];
const FIND = {
  camera: /\b(web ?cams?|web ?camera|front(-| )?(facing )?camera|camera|kamer(a|e|y|k\w*))\b/g,
  mic: /\b(microphones?|mics?|mikrofon\w*)\b/g,
  headset: /\b(headsets?|headphones?|earphones?|earbuds|sluchawk\w*)\b/g,
  phone: /\b(smart ?phones?|smartfon\w*|(mobile|cell) phone|your phone(?! number)|telefon (z|do)\b(?! android| system))/g,
  iphone: /\b(iphones?|ios)\b/g,
  android: /\bandroid\w*\b/g,
  windows: /\b(windows( ?1[01])?( (pc|laptop|computer))?)\b/g,
  mac: /\b(macbook\w*|mac ?os|macs?|imac)\b/g,
  playstation: /\b(playstation( ?[45])?|ps ?[45])\b/g,
  xbox: /\bxbox\b/g,
  switch: /\bnintendo( switch)?\b/g,
  vr: /\b(vr headset|meta quest|oculus|quest [23]|gogle vr|vr)\b/g,
  watch: /\b(smart ?watch\w*|apple watch|wear ?os)\b/g,
};
// Opis nie wymienia urządzenia, ale zadania nie da się bez niego zrobić.
const CLEAR = {
  mic: /\b((your )?(audio|voice)\b[^.\n]{0,30}\b(will be|is|are|be) recorded|record your (own )?(voice|answers?|speech)|(think|speak|talk|answers?|thoughts)( out)? (a?loud)|mowi\w* na glos|nagra\w* \d+ (zdan|fraz|slow)\w*|verbal and video feedback)/,
  camera: /\b(audio,? (and |& )?video\b[^.\n]{0,25}\b(will be|is|are|be) recorded|your video\b[^.\n]{0,20}\b(will be|is|are) recorded|(requires?|with) video participation|minutes on camera|self-moderated video|(keep|turn) (your |on )+(camera|video)|verbal and video feedback)/,
};
// Same słowa „audio” czy „nagranie” nie mówią o sprzęcie wprost, ale zwykle go oznaczają.
const LIKELY = {
  mic: /\b(voice (actor|acting|recording|over)|audio (task|recording|contributor|data)\w*|record(ing)? (or collect )?(natural|spontaneous|your|audio|speech|voice)\w*|speech (data|recording)|nagra\w* (glos|audio|dzwiek|rozm|mow)\w*|do nagrania|lektor\w*|moderated interview|1-on-1 interview|video (call|interview)|think(ing)? (out )?aloud)\b/,
  camera: /\b(pov|first[- ]person video\w*|record(ing)? videos?|selfie video\w*|video (recording|interview|call)|nagra\w* (wideo|film)\w*)\b/,
};
const NO_BEFORE = /\b(no|not|without|cannot|can't|don't|won't|doesn't|isn't|never|bez|nie|niewymagan\w*)\b[^.;,\n]{0,45}$/;
// „Nie weźmiesz udziału bez kamerki” i „jeśli nie masz kamerki” to jednak wymagania.
const DOUBLE = /(\b(cannot|can't|not|unable|impossible|nie)\b[^.;\n]{0,50}\b(without|bez)\b|\b(if|unless|jesli|jezeli|gdy)\b[^.;\n]{0,25}\b(not|don't|nie)\b)[^.;\n]{0,25}$/;
const NO_AFTER = /^s?[\s:(–-]*((is|are|jest|sa) )?(not\b|isn't|aren't|nie\b|optional|opcjonal|off\b|niewymag|unnecessary)/;
const MAYBE = /\b(preferred|preferably|a (big |huge |strong )?plus|nice to have|bonus|recommended|ideally|mile widzian\w*|atut\w*|najlepiej)\b/;
const NEED = /\b(need\w*|requir\w*|must|access|have|having|own|working|your|with a|using|record\w*|enabled|turn\w*|wymag\w*|potrzeb\w*|dzialajac\w*|wlaczon\w*|posiada\w*|dostep|wlasn\w*|masz|miec|swo\w+)\b/;
const COMPUTER = /\b(computers?|laptops?|desktops?|tablets?|pc|komputer\w*|laptop\w*)\b/;
// „mac address”, „Windows i drzwi” i „camera” jako temat zadania nie są wymaganiem.
const FALSE = { mac: /\bmac (address|and cheese|cosmetics)/, windows: /\b(windows (and|&) doors|shop windows|windows server)/, camera: /\b(camera (shop|store|reviews?|brand|operator|crew)|security camera|head-mounted camera|kamer\w* (monitoring|przemyslow)\w*)|\(camera,/, vr: /\bvr international\b/ };
const LISTED = /\bplatforms?\b[^.\n]{0,20}\b(includ\w*|are|such as|like)\b[^.\n]{0,160}$/;

export function findGear(title, text, only = null) {
  const all = fold(title + ' .\n' + (text ?? '')).replace(/[’‘`]/g, "'").slice(0, 14000), out = new Map();
  const add = (id, sure) => { if (!out.get(id)) out.set(id, sure); };
  for (const [id, re] of Object.entries(FIND)) {
    if (FALSE[id]?.test(all)) continue;
    for (const m of all.matchAll(re)) {
      const line = all.slice(Math.max(0, m.index - 200), m.index), before = line.split(/[.;\n]/).pop(), after = all.slice(m.index + m[0].length, m.index + m[0].length + 70).split(/[.;\n]/)[0];
      if ((NO_BEFORE.test(before) && !DOUBLE.test(before)) || NO_AFTER.test(after)) continue;
      const clause = before.slice(-70) + m[0] + after;
      if (id === 'headset' && /^ or speakers?/.test(after)) continue;
      if (id === 'phone' && (COMPUTER.test(before.slice(-40) + after.slice(0, 40)) || !NEED.test(before.slice(-60) + m[0] + after.slice(0, 20)))) continue;
      if (!['camera', 'mic', 'headset', 'phone'].includes(id) && LISTED.test(line)) continue;
      add(id, !MAYBE.test(clause) && (id !== 'camera' || /web|kamerk/.test(m[0]) || NEED.test(clause)));
    }
  }
  // Serwisy z badaniami podają sprzęt w stałej rubryce: Audio to mikrofon, Video to kamera.
  const box = /device (requirements?|type)\b[:\s]*([^\n]{2,140})/.exec(all)?.[2].split(/\bstudy (dates?|deadline)\b/)[0] ?? '';
  if (/\baudio\b/.test(box)) add('mic', true); if (/\bvideo\b/.test(box)) add('camera', true);
  if (/\bsmart ?phone\b/.test(box)) { if (COMPUTER.test(box)) out.delete('phone'); else add('phone', true); }
  for (const [id, re] of Object.entries(CLEAR)) { const m = re.exec(all); if (m && !NO_BEFORE.test(all.slice(Math.max(0, m.index - 60), m.index).split(/[.;\n]/).pop())) add(id, true); }
  for (const [id, re] of Object.entries(LIKELY)) if (!out.has(id) && re.test(all) && !new RegExp(`\\b(no|not|without|don't|optional|bez|nie)\\b[^.;\\n]{0,30}${id === 'mic' ? '(mic|audio|mikrofon)' : '(camera|webcam|video|kamer)'}`).test(all)) add(id, false);
  // Gdy pasuje i iPhone, i Android, wystarczy dowolny smartfon. Windows albo Mac to po prostu komputer.
  if (out.has('iphone') && out.has('android')) { const sure = out.get('iphone') || out.get('android'); out.delete('iphone'); out.delete('android'); add('phone', sure); }
  if (out.has('iphone') || out.has('android')) out.delete('phone');
  if (out.has('windows') && out.has('mac')) { out.delete('windows'); out.delete('mac'); }
  return Object.keys(GEAR).filter((id) => out.has(id) && (!only || only.includes(id))).map((id) => ({ id, sure: out.get(id) }));
}

// Czego brakuje użytkownikowi. Przy „PlayStation lub Xbox” wystarczy jedno z nich, a „smartfon” to iPhone albo Android.
export function missingGear(gear, have) {
  if (!have) return [];
  return gear.filter((g) => {
    if (have[g.id] || (g.id === 'phone' && (have.iphone || have.android))) return false;
    const group = ANY.find((a) => a.includes(g.id));
    return !(group && gear.some((x) => x !== g && group.includes(x.id) && have[x.id]));
  });
}
