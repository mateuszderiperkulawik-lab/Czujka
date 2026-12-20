// Tłumaczenie odpowiedzi konkretnych serwisów na wspólny format ogłoszenia.
import { asText } from './text.js';
import { m } from '../ui/i18n.js';

const PER = { hourly: 'h', hour: 'h', 'per-hour-wage': 'h', monthly: 'month', 'per-month-salary': 'month', annual: 'year', yearly: 'year', 'per-year-salary': 'year', 'one-time': 'once', daily: 'day' };
// Stawka jako dane, żeby każdy język mógł ją zapisać po swojemu.
export function money(lo, hi, cur, per) {
  const a = Number(lo) || 0, b = Number(hi) || 0; if (!a && !b) return '';
  return /^[A-Z]{3}$/.test(cur ?? '') ? { lo: a || b, hi: b || a, cur, ...(PER[per] && { per: PER[per] }) } : '';
}
const WW = /(world ?wide|all locations|anywhere|global)/i;
const place = (names, fallback = '') => {
  const l = names.map(asText).filter(Boolean);
  if (l.some((x) => /^(poland|polska|pl)\b|poland|\bwarsaw\b/i.test(x))) return 'Polska';
  if (l.some((x) => WW.test(x))) return 'Cały świat';
  return l.length ? l.slice(0, 3).join(', ') + (l.length > 3 ? ` +${l.length - 3}` : '') : fallback;
};

export const ADAPTERS = {
  lever: (d, s) => d.filter((j) => !s.team || j.categories?.team === s.team).map((j) => {
    const loc = place([...(j.categories?.allLocations ?? []), j.categories?.location, j.country === 'PL' ? 'Poland' : ''].filter(Boolean));
    const r = j.salaryRange;
    return { id: j.id, title: j.text, url: j.hostedUrl, description: [j.descriptionPlain, ...(j.lists ?? []).map((l) => `${l.text}\n${l.content}`)].filter(Boolean).join('\n'), date: j.createdAt, pay: r ? money(r.min, r.max, r.currency, r.interval) : '', location: loc, tags: [j.categories?.commitment, j.categories?.team] };
  }),
  ashby: (d) => d.jobs.filter((j) => j.isListed !== false && j.title !== 'TEMPLATE').map((j) => ({ id: j.id ?? j.jobUrl, title: j.title, url: j.jobUrl, description: j.descriptionPlain, date: j.publishedAt, location: place([j.location, ...(j.secondaryLocations ?? []).map((x) => x?.location ?? x)]), tags: [/full/i.test(j.employmentType ?? '') && !/freelance|ai trainer/i.test(j.title) ? 'Full time' : j.employmentType === 'FullTime' ? '' : j.employmentType, j.isRemote ? 'Remote' : ''] })),
  greenhouse: (d) => d.jobs.map((j) => ({ id: j.id, title: j.title, url: j.absolute_url, date: j.first_published, location: place([j.location?.name]), tags: '' })),
  // Workable powtarza to samo ogłoszenie dla każdego kraju, więc łączymy je po tytule.
  workable: (d) => {
    const by = new Map();
    for (const j of d.jobs) { const k = j.title.trim().toLowerCase(); (by.get(k) ?? by.set(k, []).get(k)).push(j); }
    return [...by.values()].map((l) => {
      const locs = l.flatMap((j) => [j.country, ...(j.locations ?? []).map((x) => x.country)]).filter(Boolean);
      const j = l.find((x) => x.country === 'Poland' || x.locations?.some((y) => y.countryCode === 'PL')) ?? l[0];
      const onsite = j.telecommuting === false;
      return { id: j.title.trim().toLowerCase(), title: j.title, url: j.url, date: j.published_on, location: place([...new Set(locs)]), ...(onsite && { onsite: j.city ?? '' }), tags: [j.department, j.function, j.employment_type, j.telecommuting ? 'Remote' : ''], adj: onsite ? [{ d: -30, t: m('Praca na miejscu, nie z domu') }] : [] };
    });
  },
  himalayas: (d) => d.jobs.filter((j) => !/full/i.test(j.employmentType ?? '')).map((j) => {
    const r = (j.locationRestrictions ?? []).map(asText);
    if (r.length && !r.includes('Poland')) return null;
    return { id: j.guid, title: j.title, url: j.guid, description: String(j.description || j.excerpt || '').replace(/Originally posted on Himalayas/i, ''), date: j.pubDate, pay: money(j.minSalary, j.maxSalary, j.currency, j.salaryPeriod), location: r.length ? 'Polska' : 'Cały świat', tags: [j.companyName, j.employmentType, 'Remote'] };
  }).filter(Boolean),
  olx: (d) => d.data.map((o) => {
    const p = Object.fromEntries((o.params ?? []).map((x) => [x.key, x.value]));
    if (p.remuneration_system?.key === 'commission_only') return null;
    return { id: o.id, title: o.title, url: o.url, description: o.description, date: o.created_time, pay: p.salary ? money(p.salary.from, p.salary.to, p.salary.currency, p.salary.type) : '', location: 'Zdalnie', tags: [p.type?.label] };
  }).filter(Boolean),
  freelancer: (d) => d.result.projects.map((p) => {
    const c = p.currency?.code ?? 'USD', rate = c === 'USD' ? 1 : Number(p.currency?.exchange_rate) || 0, h = p.type === 'hourly';
    const lo = (p.budget?.minimum ?? 0) * rate, hi = (p.budget?.maximum ?? 0) * rate;
    const keep = ['USD', 'EUR', 'GBP', 'PLN'].includes(c) || !rate, adj = [];
    const rnd = (x) => (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10);
    if (rate && hi && hi < (h ? 8 : 25)) adj.push({ d: -14, t: m('Niska stawka') });
    if (p.language && !['en', 'pl'].includes(p.language)) adj.push({ d: -30, t: m('Zlecenie w innym języku') });
    return { id: p.id, title: p.title, url: 'https://www.freelancer.com/projects/' + p.seo_url, description: p.description || p.preview_description, date: p.time_submitted, pay: keep ? money(p.budget?.minimum, p.budget?.maximum, c, p.type) : money(rnd(lo), rnd(hi), 'USD', p.type), location: '', tags: ['freelance'], adj };
  }),
  utest: (d) => d.filter((p) => p.state === 'published').map((p) => {
    const c = p.countries ?? [];
    const ww = !c.length || /worldwide|\[ww\]|global|all countries/i.test(p.title);
    if (!ww && !c.includes('Poland')) return null;
    return { id: p.id, title: p.title, url: 'https://www.utest.com/projects/' + p.slug, description: p.content, date: p.published_at, location: c.includes('Poland') ? 'Polska' : 'Cały świat', tags: 'tester' };
  }).filter(Boolean),
};
