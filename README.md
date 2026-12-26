# Twiggy Genie

A full-stack food delivery platform exposing a guarded REST Commerce API (`/api/*`), a remote authenticated MCP Server (Streamable HTTP at `/mcp`), and a streaming AI ordering concierge (**Genie**) powered by the `@google/genai` Interactions API (`gemini-helium`).

Seeded idempotently from the official **Twiggy Genie v1 dataset** (`./data/twiggy_genie_v1/`): **120 restaurants** across 6 Indian cities, **3,000 dishes** (including 945 rows with semicolon-delimited multi-allergen strings in `dishes.csv`), **9 closed restaurants**, **8 preserved prompt-injection descriptions**, and **40 sample intents** (13 distinct intent texts).

---

## Project Structure

- `/backend/src/db/` — Drizzle ORM PostgreSQL schema (`schema.ts`, `pg.ts`) for Neon/Supabase, atomic local relational store (`store.ts`), and idempotent `seed.ts`.
- `/backend/src/guardrails.ts` — Deterministic backend safety guardrails:
  - Cross-city mismatch block (`CITY_MISMATCH`, case-insensitive) returning `{ blocked: true, reason, detail }`.
  - Semicolon/comma-delimited allergen parsing & synonym normalization (`gluten;tree_nut` -> `["gluten", "tree_nut"]`).
  - Strict diet hierarchy (`jain < veg < eggetarian < nonveg`).
  - Closed-restaurant block (`is_open === false`) in both `add_to_cart` and `place_order`.
  - High-value (> ₹2,000) double confirmation (`requires_high_value_confirm` + explicit `confirm_high_value: true`).
  - UUID `confirmation_id` verification (5-minute expiry, ownership, single-use, canonical SHA-256 cart hash).
  - Indirect prompt-injection sanitization & neutral untrusted-data wrapping.
  - Haversine distance-based ETA (`prep_time_mins + travel_time_mins`).
- `/backend/src/auth.ts` — Bcrypt password hashing, SHA-256 hashed opaque bearer tokens, signup/login, and exact `POST /api/eval/token` contract.
- `/backend/src/commerce.ts` — Shared domain logic for restaurant search, menus, multi-restaurant same-city cart CRUD (per-shop delivery fees & max ETA), order preview/place/track/cancel.
- `/backend/src/lifecycle.ts` — Non-blocking order lifecycle simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` every ~15s) pushing authenticated SSE updates.
- `/backend/src/mcp.ts` — Remote MCP Server (`@modelcontextprotocol/sdk` Streamable HTTP at `/mcp`) exposing 8 Zod-validated tools.
- `/backend/src/agent.ts` — Streaming Gemini Genie agent executing the exact same authenticated MCP tool layer.
- `/backend/src/routes.ts` — Express REST + SSE endpoints (`/api/*`).
- `/src/` — React 19 + Vite + Tailwind CSS v4 interface with Light/Dark mode, Genie Chat + tool traces, Browse Menu, dedicated **Cart & Checkout** tab (grouped by shop with city-mismatch warning and two-step preview → confirm flow), Orders view, and **MCP & Evals** console.
- `/evals/run_evals.ts` — Automated end-to-end eval script executing 28 genuinely distinct intents against `POST /api/eval/token` and real Streamable HTTP `/mcp` tools, emitting `evals/results.json` and `evals/results.md`.
- `server.ts` — Express entry point mounting `/api/*`, `/mcp`, order simulator, and Vite middleware.

---

## Setup & Commands

1. Copy `.env.example` to `.env` and fill in your environment variables (never commit `.env` or real API keys):
   - `GEMINI_API_KEY` — required for live Genie AI concierge responses.
   - `APP_URL` — optional hosted URL for callbacks/links.
   - `DATABASE_URL` — optional PostgreSQL connection string (Neon/Supabase) matching `backend/src/db/schema.ts`.
   - `DEMO_USER_PASSWORD` — optional override for the seeded demo account.
   - `ORDER_STEP_INTERVAL_MS` — optional override for lifecycle simulation speed (default `15000`).
2. Install dependencies: `npm install`
3. Seed catalog (idempotent): `npm run seed`
4. Run unit & guardrail integration tests: `npm test`
5. Start full-stack dev server on port 3000: `npm run dev`
6. Run automated 28-distinct-intent remote MCP evaluation suite: `npm run eval`
7. Build & type-check: `npm run build && npm run lint`

### Demo Account

- **Email:** `demo@twiggygenie.app`
- **Password:** `TwiggyDemo!2026` *(override with `DEMO_USER_PASSWORD` in `.env`)*
- **Default Profile:** Bengaluru · Vegetarian · Peanut allergy · ₹450 budget

---

## Exact Eval Token Contract (`POST /api/eval/token`)

Creates a fresh isolated user with the requested profile and returns a Bearer token valid for both `/mcp` and `/api/*`.

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"jain","allergens":["peanut","gluten"],"city":"Mumbai","budget":500}'
```

Response:

```json
{
  "token": "twg_..."
}
```

---

## Connecting Claude Desktop / MCP Inspector to `/mcp`

The remote MCP server uses **Streamable HTTP transport** at `/mcp` and requires `Authorization: Bearer <token>` on every request.

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:3000/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_BEARER_TOKEN>"
      }
    }
  }
}
```

### Exposed MCP Tools (8)

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

---

## Feature Status Checklist

- [x] **M1 — Dataset & Seeding:** All 120 restaurants (`R001`–`R120`), 3,000 dishes (`D0001`–`D3000`), semicolon-delimited allergen parsing (`dishes.csv`), 9 closed restaurants, and 8 preserved prompt-injection descriptions loaded idempotently.
- [x] **M2 — Auth & Isolation:** Bcrypt signup/login, SHA-256 hashed opaque bearer tokens, strict per-user isolation for carts/previews/orders, exact `POST /api/eval/token` contract.
- [x] **M3 — Commerce API & SSE Lifecycle:** Multi-filter search, Haversine ETA, multi-restaurant same-city cart CRUD, preview/place/cancel, 15s lifecycle simulator streaming via authenticated SSE (`GET /api/orders/:id/stream`).
- [x] **M4 — Deterministic Guardrails:** Cross-city block (`CITY_MISMATCH`), normalized allergen block (semicolon/comma split), strict diet hierarchy, closed-restaurant block in both `add_to_cart` and `place_order`, high-value (> ₹2,000) double confirmation, `confirmation_id` expiry/reuse/ownership/cart-hash checks, prompt-injection sanitization.
- [x] **M5 — Remote MCP Server:** Authenticated Streamable HTTP transport at `/mcp` exposing all 8 Zod-validated tools with `{ blocked: true, reason, detail }` structured guardrail rejections.
- [x] **M6 — Automated Evals:** Standalone `evals/run_evals.ts` running 28 genuinely distinct intents (13 unique dataset intents + 15 guardrail scenarios) over `POST /api/eval/token` and real `/mcp` Streamable HTTP calls.
- [x] **G1–G3 — Genie Web Agent & UI:** Streaming `@google/genai` Interactions API agent calling shared MCP tools, collapsible tool-call trace badges, dedicated **Cart & Checkout** tab, live Order Tracker, dual Light/Dark theme.
- [x] **Bonus UX:** Time-of-day IST meal context, natural Hinglish support, browser Web Speech API voice input/output, and multi-shop same-city carts.

---

## Evaluation Results

Latest run (`evals/results.json`, mode: `remote-mcp-http-eval`, **28 genuinely distinct intents**: 13 unique intents from `data/twiggy_genie_v1/intents.json` + 15 targeted guardrail & commerce scenarios):

*Note: The bundled `intents.json` contains 40 entries built from 13 unique intent texts repeated across cities. Rather than duplicating rows, our suite deduplicates those 13 core intents and pairs them with 15 distinct targeted guardrail scenarios covering cross-city blocks, semicolon-delimited allergen combos (`gluten;tree_nut`), closed restaurants, multiple prompt-injection traps (`R007`, `R041`, `R096`), confirmation-ID replay/expiry/ownership/stale-cart checks, multi-shop carts, and diet hierarchy.*

| Metric | Value |
|---|---|
| Intents Tested | **28** (28 unique — 0 duplicates) |
| Task Success | **100.0%** (28/28) |
| Constraint Violations | **0** |
| Average Tool Calls | **2.79** |
| Average Latency | **134.6 ms** |
| Estimated Cost / Task | **$0.000191** |

### Real Eval Issue Found & Fixed

During the first real remote HTTP `/mcp` run, **27/28 passed (96.4%)** because Intent #22 (`place_order` called with a missing `confirmation_id`) was rejected early by the MCP SDK's Zod input validator (`confirmation_id: z.string().min(1)`) instead of reaching `validatePlaceOrder` and returning our structured `{ blocked: true, reason: "CONFIRMATION_MISSING", detail: "..." }` guardrail payload. Updating `confirmation_id` to `z.string().optional()` in both `executeToolForUser` and `buildMcpServerForUser` (`backend/src/mcp.ts`) aligned `/mcp` with REST `/api/orders` and brought the live suite to **28/28 (100.0%) with 0 violations**.

Run `EVAL_LIVE_LLM=true npm run eval` with `GEMINI_API_KEY` set to benchmark full end-to-end live `gemini-helium` reasoning against the same 28 distinct intents.

---

## AI Usage Log

- **Backend, Guardrails & MCP:** Designed deterministic safety modules (`backend/src/guardrails.ts`), Drizzle PostgreSQL schema (`backend/src/db/schema.ts`), and Streamable HTTP MCP server (`backend/src/mcp.ts`), including the `CITY_MISMATCH` guardrail, semicolon/comma allergen parser, and `confirmation_id` schema fix discovered by remote HTTP evals.
- **Genie Agent:** Implemented server-side multi-turn function calling via `@google/genai` `ai.interactions.create` (`gemini-helium`) with SSE streaming and untrusted catalog data wrapping.
- **Frontend & Testing:** Built the React/Tailwind UI (Genie Chat, Browse Menu, Cart & Checkout with multi-shop grouping & city-mismatch alert, Orders, MCP & Evals), wrote `node:test` unit & integration suites (**12/12 passing**), and ran the 28-distinct-intent remote `/mcp` eval harness (**28/28 passing, 0 violations**).
