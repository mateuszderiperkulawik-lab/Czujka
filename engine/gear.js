// Rozpoznaje w opisie oferty sprzęt, którego wymaga zadanie.
import { fold } from './text.js';

export const GEAR = {
  mic: 'mikrofon', camera: 'kamerka', headset: 'słuchawki', iphone: 'iPhone', android: 'telefon z Androidem', windows: 'komputer z Windows', mac: 'Mac',
  playstation: 'PlayStation', xbox: 'Xbox', switch: 'Nintendo Switch', vr: 'gogle VR', watch: 'smartwatch',
};
// Grupy, w których wystarczy jedno z wymienionych urządzeń.
const ANY = [['iphone', 'android'], ['windows', 'mac'], ['playstation', 'xbox', 'switch']];
const FIND = {
  mic: /\b(microphones?|mic|mikrofon\w*)\b/g,
  camera: /\b(web ?cams?|web camera|front(-| )?(facing )?camera|camera|kamer(a|e|y|k\w*))\b/g,
  headset: /\b(headsets?|headphones?|earphones?|earbuds|sluchawk\w*)\b/g,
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
// Same słowa „audio” czy „nagranie” nie mówią o sprzęcie wprost, ale zwykle go oznaczają.
const LIKELY = {
  mic: /\b(voice (actor|recording|over)|audio (task|recording|contributor|data)\w*|record(ing)? (your )?(voice|audio)|speech (data|recording)|nagra\w* (glos|audio|dzwiek)\w*|lektor\w*|moderated interview|video call|think(ing)? (out )?aloud)\b/,
  camera: /\b(pov|first[- ]person video\w*|record(ing)? videos?|selfie video\w*|video (recording|interview|call)|nagra\w* (wideo|film)\w*)\b/,
};
const NO = /\b(no|not|without|optional|off|bez|nie|niewymagan\w*|opcjonaln\w*)\b/;
// „mac address”, „Windows i drzwi” i „camera” jako temat zadania nie są wymaganiem.
const FALSE = { mac: /\bmac (address|and cheese|cosmetics)/, windows: /\b(windows (and|&) doors|shop windows|windows server)/, camera: /\b(camera (shop|store|reviews?|brand)|security camera|kamer\w* (monitoring|przemyslow)\w*)/ };

export function findGear(title, text) {
  const all = fold(title + ' . ' + (text ?? '')).slice(0, 8000), out = [];
  for (const [id, re] of Object.entries(FIND)) {
    if (FALSE[id]?.test(all)) continue;
    let yes = false;
    for (const m of all.matchAll(re)) {
      const before = all.slice(Math.max(0, m.index - 26), m.index).split(/[.,;\n]/).pop(), after = all.slice(m.index + m[0].length, m.index + m[0].length + 22).split(/[.,;\n]/)[0];
      if (NO.test(before) || /^ (is )?(not|off|optional|niewymagan|opcjonaln)/.test(after)) continue;
      yes = true; break;
    }
    if (yes) out.push({ id, sure: true });
  }
  for (const [id, re] of Object.entries(LIKELY)) if (!out.some((g) => g.id === id) && re.test(all) && !new RegExp(`\\b(no|without|bez)\\b[^.,;]{0,20}${id === 'mic' ? '(mic|audio|mikrofon)' : '(camera|video|kamer)'}`).test(all)) out.push({ id, sure: false });
  return out;
}

// Czego brakuje użytkownikowi. Przy „iPhone lub Android” wystarczy jedno z nich.
export function missingGear(gear, have) {
  if (!have) return [];
  return gear.filter((g) => {
    if (have[g.id]) return false;
    const group = ANY.find((a) => a.includes(g.id));
    return !(group && gear.some((x) => group.includes(x.id) && have[x.id]));
  });
}
export const gearText = (gear) => gear.filter((g) => GEAR[g.id]).map((g) => (g.sure ? '' : 'prawdopodobnie ') + GEAR[g.id]).join(', ');
