# 🧞 Twiggy Genie: order food from any AI assistant, over MCP

**Live app:** https://twiggy-genie-s0fx.onrender.com · **MCP endpoint:** https://twiggy-genie-s0fx.onrender.com/mcp
(Free hosting sleeps when idle, so the first visit takes about a minute. Accounts and orders reset on restart.)

## Test logins (Hyderabad)
| Email | Password | Profile |
|---|---|---|
| veg@demo.com | demo1234 | veg, peanut allergy |
| nonveg@demo.com | demo1234 | non-veg |

## Setup
Needs Node 22.9+.

    cp .env.example .env    # add your Gemini key
    npm install
    npm test                # no key needed
    npm start               # http://localhost:3000
    npm run evals           # calls Gemini, appends results below

## Test token for MCP
    curl -X POST http://localhost:3000/api/eval/token -H 'content-type: application/json' \
      -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

Connect with MCP Inspector (Streamable HTTP) to `/mcp` with `Authorization: Bearer <token>`.

Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

## Feature status
| Item | Status |
|---|---|
| M1 auth and profile | Sign-up, login, editable profile. Distance uses the city centre, not the typed address |
| M2 commerce API | Search, menus, carts, order simulator (30 s per stage), closed restaurants blocked |
| M3 MCP server | Eight typed tools, per-user bearer token |
| M4 Genie agent | Multi-turn chat, cart preview, "yes" required |
| M5 guardrails | Allergen, diet and confirmation checks in code. See limits below |
| M6 evals | `npm run evals`, rule-based checks |
| G1 streaming and tool trace | Done |
| G2 preference memory | Last three orders offered as "your usual" |
| G3 live tracking | SSE into the chat |
| Bonus | Voice (browser), Hinglish, group link, time and weather suggestions |

## Known limits
- No database: data is kept in a local JSON file and memory.
- An outside MCP client can set `confirm_large_order` itself. Only Genie forces a second human "yes" above ₹2,000.
- Chat allergy and price limits are detected by pattern matching and can miss unusual wording.
- `/api/eval/token` is public, as the tests require.

## AI usage log
- Claude (Anthropic) wrote the code, documentation and design from the problem statement and my feedback.
- I set up the Gemini key, ran the app on my Mac and reported errors and design changes.
- Gemini is the model that runs Genie.

Food photos come from the [Foodish](https://github.com/surhud004/Foodish) project, which does not claim to own them.
