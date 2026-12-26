import type { Profile } from './store.ts';

/** Every reason this user must not be served this dish. Empty means allowed. */
export function violations(d: any, p: Profile, avoid: string[] = []) {
  const out = [...p.allergens, ...avoid].filter(a => d.allergens.includes(a)).map(a => `contains ${a}`);
  const ok = p.diet === 'nonveg' || (p.diet === 'eggetarian' && d.veg_type !== 'nonveg') ||
    (d.veg_type === 'veg' && (p.diet === 'veg' || d.jain_friendly));
  if (!ok) out.push(`breaks ${p.diet} diet`);
  return out;
}

export function isOpen(r: any, now = new Date()) {
  const time = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour12: false }).slice(0, 5);
  const [from, to] = r.open_hours.split('-');
  return r.is_open && (from < to ? time >= from && time < to : time >= from || time < to);
}

export function eta(r: any, p: Profile, prep: number) {
  const rad = Math.PI / 180;
  const x = (r.lng - p.lng) * rad * Math.cos((r.lat + p.lat) * rad / 2), y = (r.lat - p.lat) * rad;
  return Math.ceil(prep + Math.hypot(x, y) * 6371 / 20 * 60); // assumes 20 km/h
}
