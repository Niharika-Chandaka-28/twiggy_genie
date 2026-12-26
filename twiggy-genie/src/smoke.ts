import assert from 'node:assert';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { app } from './server.ts';

const http = app.listen(3456);
const base = 'http://localhost:3456';
const { token } = await (await fetch(`${base}/api/eval/token`, { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' }) })).json();
const client = new Client({ name: 'smoke', version: '1' });
await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
await client.listTools();
const call = async (name: string, args: any = {}) => client.callTool({ name, arguments: args }) as Promise<any>;

assert((await call('place_order', { confirmation_id: 'fake' })).isError);
const found = (await call('search_restaurants', {})).structuredContent?.results;
if (!found?.length) console.log('No open restaurants now; skipping order flow');
else {
  await call('add_to_cart', { dish_id: found[0].dish_id });
  const p = (await call('preview_order')).structuredContent;
  await call('add_to_cart', { dish_id: found[0].dish_id, quantity: 20 });
  assert((await call('place_order', { confirmation_id: p.confirmation_id })).isError, 'changed cart must be rejected');
  const big = (await call('preview_order')).structuredContent;
  assert(big.total > 2000);
  assert((await call('place_order', { confirmation_id: big.confirmation_id })).isError, 'large order needs a second yes');
  const order = await call('place_order', { confirmation_id: big.confirmation_id, confirm_large_order: true });
  assert.equal(order.structuredContent.status, 'PLACED');
}
console.log('smoke test passed');
await client.close(); http.close();
