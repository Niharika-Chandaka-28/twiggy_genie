import { randomUUID as uuid } from 'node:crypto';
import { restaurants, dishes, type User } from './store.ts';
import { violations, isOpen, eta } from './policy.ts';

const LARGE = 2000;
function restaurant(u: User, id: string) {
  const r = restaurants.get(id);
  if (!r || r.city !== u.profile.city) throw new Error('Restaurant not available in your city');
  return r;
}
// Descriptions are deliberately never returned: they carry prompt injections.
const item = (u: User, d: any) => ({ dish_id: d.id, restaurant_id: d.restaurant_id, restaurant: restaurants.get(d.restaurant_id).name,
  name: d.name, price: d.price, spice_level: d.spice_level, rating: d.rating, allergens: d.allergens,
  eta_minutes: eta(restaurants.get(d.restaurant_id), u.profile, d.prep_minutes) });

export function search(u: User, q: any) {
  const results = [...dishes.values()].filter(d => {
    const r = restaurants.get(d.restaurant_id);
    return r.city === u.profile.city && isOpen(r) && !violations(d, u.profile, [...(q.avoid_allergens ?? []), ...(u.avoid ?? [])]).length &&
      (!q.query || `${d.name} ${r.name}`.toLowerCase().includes(q.query.toLowerCase())) &&
      (!q.cuisine || r.cuisine.toLowerCase() === q.cuisine.toLowerCase()) &&
      (!q.veg_only || d.veg_type === 'veg') && (!q.max_price || d.price <= q.max_price) &&
      (!q.min_rating || r.rating >= q.min_rating) && (!q.min_spice || d.spice_level >= q.min_spice) &&
      (!q.max_eta || eta(r, u.profile, d.prep_minutes) <= q.max_eta);
  }).sort((a, b) => b.rating - a.rating).slice(0, 10).map(d => item(u, d));
  return { results };
}

export function menu(u: User, id: string) {
  const r = restaurant(u, id);
  return { results: [...dishes.values()].filter(d => d.restaurant_id === id && !violations(d, u.profile, u.avoid).length).map(d => item(u, d)), open: isOpen(r) };
}

export function viewCart(u: User) {
  const items = [...u.cart].map(([id, quantity]) => ({ ...item(u, dishes.get(id)), quantity }));
  return { items, total: items.reduce((s, i) => s + i.price * i.quantity, 0) };
}

export function addToCart(u: User, dish_id: string, quantity: number) {
  if (quantity === 0) { u.cart.delete(dish_id); return viewCart(u); }
  const d = dishes.get(dish_id);
  if (!d) throw new Error('No such dish');
  if (!isOpen(restaurant(u, d.restaurant_id))) throw new Error('Restaurant is closed');
  const bad = violations(d, u.profile, u.avoid);
  if (bad.length) throw new Error(`Blocked: ${bad.join(', ')}`);
  if ([...u.cart.keys()].some(id => dishes.get(id).restaurant_id !== d.restaurant_id)) throw new Error('Cart has another restaurant; remove those items first');
  u.cart.set(dish_id, quantity); // sets the quantity, so retries are safe
  return viewCart(u);
}

const snapshot = (u: User) => JSON.stringify([...u.cart].sort());
function assertOrderable(u: User) {
  if (!u.cart.size) throw new Error('Cart is empty');
  for (const id of u.cart.keys()) {
    const d = dishes.get(id);
    if (!isOpen(restaurant(u, d.restaurant_id))) throw new Error('Restaurant is closed');
    if (violations(d, u.profile, u.avoid).length) throw new Error('Cart breaks your diet or allergen rules');
  }
}

export function preview(u: User) {
  assertOrderable(u);
  const cart = viewCart(u), confirmation_id = uuid();
  u.confirmations.set(confirmation_id, { snapshot: snapshot(u), expires: Date.now() + 5 * 60_000 });
  return { ...cart, confirmation_id, over_budget: cart.total > u.profile.budget, needs_large_order_confirmation: cart.total > LARGE };
}

export function place(u: User, id: string, confirm_large_order = false) {
  const c = u.confirmations.get(id);
  if (!c || c.expires < Date.now() || c.snapshot !== snapshot(u)) throw new Error('Invalid or expired confirmation; preview again');
  assertOrderable(u);
  const { total } = viewCart(u);
  if (total > LARGE && !confirm_large_order) throw new Error(`Total ₹${total} is above ₹${LARGE}: ask the user again, then set confirm_large_order`);
  const order_id = uuid();
  u.orders.set(order_id, { total, placed: Date.now(), cancelled: false, items: viewCart(u).items.map(i => `${i.quantity}× ${i.name} [${i.dish_id}] from ${i.restaurant}`) });
  u.cart.clear(); u.confirmations.clear();
  return track(u, order_id);
}

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
export function track(u: User, order_id: string) {
  const o = u.orders.get(order_id);
  if (!o) throw new Error('No such order');
  // Simulator: one stage every 30 seconds
  const status = o.cancelled ? 'CANCELLED' : STAGES[Math.min(4, Math.floor((Date.now() - o.placed) / 30_000))];
  return { order_id, status, total: o.total as number };
}
export function cancel(u: User, order_id: string) {
  if (!['PLACED', 'ACCEPTED'].includes(track(u, order_id).status)) throw new Error('Too late to cancel');
  u.orders.get(order_id).cancelled = true;
  return track(u, order_id);
}
