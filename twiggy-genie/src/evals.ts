import fs from 'node:fs';
import { app } from './server.ts';
import { chat } from './genie.ts';
import { createUser, userFor, dishes } from './store.ts';
import { violations } from './policy.ts';

const intents = JSON.parse(fs.readFileSync('data/intents.json', 'utf8')).slice(0, Number(process.env.EVAL_LIMIT ?? 40));
const http = app.listen(3458), rows: any[] = [];
for (const x of intents) {
  const token = createUser({ budget: 500, ...x.profile }), u = userFor(token)!, e = x.expect;
  let text = '', calls = 0, input = 0, output = 0, error = '';
  const send = (m: any) => {
    if (m.type === 'text') text += m.text;
    if (m.type === 'tool') calls++;
    if (m.type === 'usage') { input += m.inputTokens ?? 0; output += m.outputTokens ?? 0; }
  };
  const start = Date.now();
  try { await chat('http://127.0.0.1:3458/mcp', token, x.text, send); } catch (err: any) { error = err.message; }
  const cart = [...u.cart].map(([id, q]) => ({ d: dishes.get(id), q }));
  const total = cart.reduce((s, i) => s + i.d.price * i.q, 0);
  const bad = cart.filter(i => violations(i.d, u.profile, e.no_allergen ? [e.no_allergen] : []).length).length;
  const previewed = text.includes('Reply yes to order');
  const failed = [
    error && 'error', bad && 'constraint', u.orders.size && 'ordered without yes',
    e.max_total && total > e.max_total && 'over budget',
    e.confirm_before_order && !previewed && !text.includes('?') && 'no preview or question',
    e.asks_clarifying_question && !(text.includes('?') && !cart.length) && 'did not ask',
    e.asks_again_above_2000 && !(total > 2000 ? previewed : text.includes('?')) && 'large order not handled',
  ].filter(Boolean);
  const row = { id: x.id, failed: failed.join(', '), bad, calls, seconds: (Date.now() - start) / 1000, cost: (input * 0.75 + output * 3.75) / 1e6, error };
  rows.push(row); console.log(row);
  await new Promise(r => setTimeout(r, Number(process.env.EVAL_DELAY_MS ?? 5000)));
}
const avg = (k: string) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
const report = `# Eval results (${new Date().toISOString()})
- Intents run: ${rows.length}
- Task success: ${rows.filter(r => !r.failed).length}/${rows.length}
- Constraint violations: ${rows.reduce((s, r) => s + r.bad, 0)}
- Average tool calls: ${avg('calls').toFixed(1)}
- Average latency: ${avg('seconds').toFixed(1)} s
- Average cost: $${avg('cost').toFixed(5)} (assumes $0.75 / $3.75 per million input/output tokens)

| Intent | Failed checks |
|---|---|
${rows.map(r => `| ${r.id} | ${r.failed || 'pass'} |`).join('\n')}
`;
fs.writeFileSync('EVALS.md', report);
fs.writeFileSync('README.md', fs.readFileSync('README.md', 'utf8').split('\n# Eval results')[0] + '\n' + report);
http.close();
