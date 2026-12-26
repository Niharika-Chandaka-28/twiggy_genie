import express from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { restaurants, dishes, userFor, signup, login, save } from './store.ts';
import { isOpen, eta } from './policy.ts';
import * as c from './commerce.ts';

export const api = express.Router();
const Signup = z.object({ email: z.string().email(), password: z.string().min(8), address: z.string().min(3),
  city: z.string(), diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']), allergens: z.array(z.string()), budget: z.coerce.number().positive() });
const wrap = (fn: (req: any, u: any) => any, open = false) => (req: any, res: any) => {
  const u = userFor(req.headers.authorization?.replace(/^Bearer /, '') ?? '');
  if (!u && !open) return res.status(401).json({ error: 'Log in first' });
  try { res.json(fn(req, u)); if (u) save(); }
  catch (e: any) { res.status(400).json({ error: e.issues?.[0] ? `${e.issues[0].path}: ${e.issues[0].message}` : e.message }); }
};
api.post('/signup', wrap(r => { const { email, password, address, ...p } = Signup.parse(r.body); return signup(email, password, address, p); }, true));
api.post('/login', wrap(r => login(String(r.body.email), String(r.body.password)), true));
const Update = Signup.pick({ diet: true, allergens: true, budget: true }).partial().extend({ lat: z.number().optional(), lng: z.number().optional(), address: z.string().min(3).optional() });
const groups = new Map<string, any>();
api.put('/profile', wrap((r, u) => Object.assign(u.profile, Update.parse(r.body))));
api.get('/profile', wrap((_, u) => u.profile));
api.post('/group', wrap((_, u) => { const code = randomUUID().slice(0, 8); groups.set(code, u); return { code }; }));
// Friends see only dishes safe for both the host's rules and their own allergies.
const host = (r: any) => { const u = groups.get(r.params.code); if (!u) throw new Error('This group link has expired'); return u; };
api.get('/group/:code', wrap(r => { const u = host(r), cart = c.viewCart(u), avoid = String(r.query.avoid ?? '').split(',').filter(Boolean);
  const first = cart.items[0]?.restaurant_id;
  return { cart, dishes: (first ? c.menu(u, first).results : c.search(u, {}).results).filter(d => !d.allergens.some((a: string) => avoid.includes(a))) }; }, true));
api.post('/group/:code', wrap(r => { const u = host(r), id = String(r.body.dish_id);
  const had = c.viewCart(u).items.find(i => i.dish_id === id)?.quantity ?? 0;
  const cart = c.addToCart(u, id, had + 1); save(); return cart; }, true));
api.get('/restaurants', wrap((r, u) => {
  const q = r.query;
  return [...restaurants.values()].filter(x => x.city === u.profile.city && (!q.cuisine || x.cuisine === q.cuisine) && (!q.max_price_band || x.price_band <= +q.max_price_band) &&
    (q.veg !== 'true' || [...dishes.values()].some(d => d.restaurant_id === x.id && d.veg_type === 'veg')) &&
    (!q.min_rating || x.rating >= +q.min_rating) && (!q.max_eta || eta(x, u.profile, 15) <= +q.max_eta))
    .map(({ description, ...x }) => ({ ...x, open: isOpen(x) }));
}));
api.get('/restaurants/:id/menu', wrap((r, u) => c.menu(u, r.params.id)));
api.get('/dishes', wrap((r, u) => { const q = r.query; return c.search(u, { query: q.q, cuisine: q.cuisine, veg_only: q.veg === 'true',
  max_price: +q.max_price || 0, min_rating: +q.min_rating || 0, max_eta: +q.max_eta || 0 }); }));
api.get('/cart', wrap((_, u) => c.viewCart(u)));
api.post('/cart', wrap((r, u) => c.addToCart(u, String(r.body.dish_id), z.number().int().min(0).max(50).parse(r.body.quantity))));
api.post('/orders/preview', wrap((_, u) => c.preview(u)));
api.post('/orders', wrap((r, u) => c.place(u, String(r.body.confirmation_id), r.body.confirm_large_order === true)));
api.get('/orders', wrap((_, u) => [...u.orders.keys()].map(id => c.track(u, id))));
api.get('/orders/:id', wrap((r, u) => c.track(u, r.params.id)));
api.post('/orders/:id/cancel', wrap((r, u) => c.cancel(u, r.params.id)));
