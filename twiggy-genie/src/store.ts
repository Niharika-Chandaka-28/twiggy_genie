import fs from 'node:fs';
import { randomUUID as uuid, scryptSync } from 'node:crypto';

const load = (f: string) => JSON.parse(fs.readFileSync(new URL(`../data/${f}.json`, import.meta.url), 'utf8'));
export const restaurants = new Map<string, any>(load('restaurants').map((r: any) => [r.id, r]));
export const dishes = new Map<string, any>(load('dishes').map((d: any) => [d.id, d]));

export type Profile = { diet: 'veg'|'jain'|'eggetarian'|'nonveg'; allergens: string[]; city: string; budget: number; lat: number; lng: number };
export type User = { id: string; profile: Profile; cart: Map<string, number>; avoid?: string[]; confirmations: Map<string, { snapshot: string; expires: number }>; orders: Map<string, any> };
const tokens = new Map<string, User>();
export const userFor = (t: string) => tokens.get(t);

export function createUser(p: Omit<Profile, 'lat'|'lng'>) {
  const local = [...restaurants.values()].filter(r => r.city === p.city);
  if (!local.length) throw new Error('Unknown city');
  const avg = (k: string) => local.reduce((s, r) => s + r[k], 0) / local.length; // default address: city centre
  const token = uuid();
  tokens.set(token, { id: uuid(), profile: { ...p, lat: avg('lat'), lng: avg('lng') }, cart: new Map(), confirmations: new Map(), orders: new Map() });
  return token;
}

// Accounts are saved to data/users.json; eval-token users stay in memory.
const FILE = new URL('../data/users.json', import.meta.url);
type Account = { email: string; salt: string; hash: string; address: string; user: User };
const accounts = new Map<string, Account>();
const digest = (p: string, salt: string) => scryptSync(p, salt, 32).toString('hex');
export function save() {
  fs.writeFileSync(FILE, JSON.stringify([...accounts.values()].map(a => ({ ...a, tokens: [...tokens].filter(([, u]) => u === a.user).map(([t]) => t),
    user: { ...a.user, cart: [...a.user.cart], orders: [...a.user.orders], confirmations: [] } }))));
}
if (fs.existsSync(FILE)) for (const a of JSON.parse(fs.readFileSync(FILE, 'utf8')))
  accounts.set(a.email, { ...a, user: { ...a.user, cart: new Map(a.user.cart), orders: new Map(a.user.orders), confirmations: new Map() } });
for (const a of accounts.values()) for (const t of (a as any).tokens ?? []) tokens.set(t, a.user);
function issue(u: User) { const t = uuid(); tokens.set(t, u); return t; }
export function signup(email: string, password: string, address: string, p: Omit<Profile, 'lat'|'lng'>) {
  if (accounts.has(email)) throw new Error('Account exists; log in');
  const user = tokens.get(createUser(p))!, salt = uuid();
  (user.profile as any).address = address;
  accounts.set(email, { email, salt, hash: digest(password, salt), address, user });
  save();
  return { token: issue(user), profile: { ...user.profile, address } };
}
export function login(email: string, password: string) {
  const a = accounts.get(email);
  if (!a || digest(password, a.salt) !== a.hash) throw new Error('Wrong email or password');
  return { token: issue(a.user), profile: { ...a.user.profile, address: a.address } };
}
