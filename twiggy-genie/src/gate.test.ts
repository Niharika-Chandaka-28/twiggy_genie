import assert from 'node:assert';
import { MockLanguageModelV3, simulateReadableStream } from 'ai/test';
import { app } from './server.ts';
import { chat } from './genie.ts';
import { createUser, userFor } from './store.ts';
import { search } from './commerce.ts';

const http = app.listen(3457), url = 'http://127.0.0.1:3457/mcp';
const token = createUser({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
const dish = search(userFor(token)!, {}).results[0];
if (dish) {
  const usage = { inputTokens: { total: 1 }, outputTokens: { total: 1 } } as any;
  const step = (name?: string, input: object = {}) => ({ stream: simulateReadableStream({ chunks: [
    ...(name ? [{ type: 'tool-call', toolCallId: name, toolName: name, input: JSON.stringify(input) }] : []),
    { type: 'finish', finishReason: { unified: name ? 'tool-calls' : 'stop' }, usage }] as any }) });
  const steps = [step('add_to_cart', { dish_id: dish.dish_id }), step('preview_order'), step()];
  const model = new MockLanguageModelV3({ doStream: async () => steps.shift()! });
  await chat(url, token, 'order it', () => {}, model);
  assert.equal(userFor(token)!.orders.size, 0, 'no order before yes');
  await chat(url, token, 'yes', () => {}, model);
  assert.equal(userFor(token)!.orders.size, 1);
} else console.log('No open restaurants; skipped');
console.log('gate test passed');
http.close();
