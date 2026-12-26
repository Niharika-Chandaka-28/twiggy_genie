# Architecture

```mermaid
flowchart LR
  Web[Web app] -->|REST| API[Commerce API]
  Web -->|chat, SSE| Genie
  Genie <--> Gemini
  Genie -->|MCP + bearer token| MCP[MCP server /mcp]
  Other[Claude, Cursor, Inspector] -->|MCP + bearer token| MCP
  API --> Core[commerce.ts + policy.ts]
  MCP --> Core
  Core --> Data[(JSON dataset, users.json)]
```

All parts run in one Node process (Express).

## Data model
- **Restaurant:** id, name, city, cuisine, location, rating, opening hours, is_open
- **Dish:** id, restaurant_id, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes
- **Account:** email, salted scrypt hash, address, login tokens
- **User:** profile, chat-stated allergies, cart (one restaurant), confirmations, orders
- **Confirmation:** cart snapshot and 5-minute expiry
- **Order:** total, items, time placed, cancelled flag. Status is calculated from elapsed time

## Guardrails
- Every REST and MCP path uses the same rules in `commerce.ts`.
- `place_order` needs a current confirmation id that matches the cart.
- Genie's model is not given `place_order`; the server calls it after the user's "yes".
- Restaurant descriptions are never returned to any model, which blocks the planted injections.

## Trade-offs
- **One process, JSON storage:** quick to run and deploy, but no durability or scaling.
- **Plain HTML instead of React:** no build step, but harder to grow.
- **Stateless MCP transport:** simple, but no server-initiated prompts for human approval.
- **City-centre location:** no geocoding service, so ETAs are approximate.
