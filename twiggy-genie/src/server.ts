import express from 'express';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createUser, userFor, save, signup, type User } from './store.ts';
import * as c from './commerce.ts';
import { api } from './api.ts';
import { chat } from './genie.ts';

const s = z.string(), n = z.number(), b = z.boolean();
const Item = z.object({ dish_id: s, restaurant_id: s, restaurant: s, name: s, price: n, spice_level: n, rating: n, allergens: z.array(s), eta_minutes: n });
const Cart = { items: z.array(Item.extend({ quantity: n })), total: n };
const Order = { order_id: s, status: s, total: n };
const allergens = z.array(z.enum(['egg', 'tree_nut', 'dairy', 'shellfish', 'peanut', 'gluten', 'soy']));

function mcp(u: User) {
  const server = new McpServer({ name: 'twiggy', version: '0.1.0' });
  const tool = (name: string, description: string, inputSchema: any, outputSchema: any, run: (a: any) => any) =>
    server.registerTool(name, { description, inputSchema, outputSchema }, async (a: any) => {
      try {
        const out = run(a);
        return { content: [{ type: 'text' as const, text: JSON.stringify(out) }], structuredContent: out };
      } catch (e: any) { return { content: [{ type: 'text' as const, text: e.message }], isError: true }; }
    });
  tool('search_restaurants', 'Search open restaurants for dishes that fit your profile',
    { query: z.string().optional(), cuisine: z.string().optional(), veg_only: z.boolean().optional(), max_price: z.number().optional(), min_rating: z.number().optional(), min_spice: z.number().optional(), max_eta: z.number().optional(), avoid_allergens: allergens.optional() },
    { results: z.array(Item) }, a => c.search(u, a));
  tool('get_menu', 'Menu of one restaurant, filtered to your profile', { restaurant_id: s }, { results: z.array(Item), open: b }, a => c.menu(u, a.restaurant_id));
  tool('add_to_cart', 'Set the quantity of a dish; 0 removes it', { dish_id: s, quantity: n.int().min(0).max(50).default(1) }, Cart, a => c.addToCart(u, a.dish_id, a.quantity));
  tool('view_cart', 'Show the cart', {}, Cart, () => c.viewCart(u));
  tool('preview_order', 'Preview the order. Show it to the user and wait for a yes', {},
    { ...Cart, confirmation_id: s, over_budget: b, needs_large_order_confirmation: b }, () => c.preview(u));
  tool('place_order', 'Place a previewed order, only after the user says yes', { confirmation_id: s, confirm_large_order: b.optional() }, Order, a => c.place(u, a.confirmation_id, a.confirm_large_order));
  tool('track_order', 'Order status', { order_id: s }, Order, a => c.track(u, a.order_id));
  tool('cancel_order', 'Cancel before preparation starts', { order_id: s }, Order, a => c.cancel(u, a.order_id));
  return server;
}

// Public demo logins, recreated on every start because free hosting wipes files.
for (const [email, diet, allergens] of [['veg@demo.com', 'veg', ['peanut']], ['nonveg@demo.com', 'nonveg', []]] as const) {
  try { signup(email, 'demo1234', 'Demo address', { diet, allergens: [...allergens], city: 'Hyderabad', budget: 500 }); } catch {}
}
export const app = express();
app.use(express.json());
const Profile = z.object({ diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']), allergens, city: s, budget: n.positive().default(500) });
app.post('/api/eval/token', (req, res) => {
  try { res.json({ token: createUser(Profile.parse(req.body) as any) }); }
  catch (e: any) { res.status(400).json({ error: e.message }); }
});
app.all('/mcp', async (req, res) => {
  const u = userFor(req.headers.authorization?.replace(/^Bearer /, '') ?? '');
  if (!u) return void res.status(401).json({ error: 'Invalid token' });
  if (req.method !== 'POST') return void res.status(405).end();
  const server = mcp(u), transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { server.close(); save(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.use(express.static('public'));
app.use('/api', api);
app.get('/api/track', (req, res) => {
  const u = userFor(req.headers.authorization?.replace(/^Bearer /, '') ?? '');
  if (!u) return void res.status(401).end();
  res.setHeader('content-type', 'text/event-stream');
  let last = '';
  const timer = setInterval(() => {
    const id = [...u.orders.keys()].at(-1);
    if (!id) return;
    const o = c.track(u, id);
    if (o.status !== last) res.write(`data: ${JSON.stringify(o)}\n\n`);
    last = o.status;
  }, 2000);
  res.on('close', () => clearInterval(timer));
});
app.post('/api/chat', async (req, res) => {
  const token = req.headers.authorization?.replace(/^Bearer /, '') ?? '';
  if (!userFor(token) || typeof req.body?.text !== 'string') return void res.status(400).json({ error: 'Bad request' });
  res.setHeader('content-type', 'application/x-ndjson');
  const send = (e: object) => void res.write(JSON.stringify(e) + '\n');
  try { await chat(`http://127.0.0.1:${req.socket.localPort}/mcp`, token, req.body.text, send); }
  catch (e: any) { console.error(e); send({ type: 'text', text: `\nSomething went wrong: ${e.message}` }); }
  save();
  res.end();
});
if (process.argv[1]?.endsWith('server.ts')) app.listen(process.env.PORT ?? 3000);
