# Twiggy Genie — Architecture

## 1. High-Level System Architecture

```mermaid
flowchart LR
  subgraph Clients["Clients"]
    UI["React + Vite App\n(Genie Chat · Browse · Cart & Checkout · Orders · MCP & Evals)"]
    MCPClient["External MCP Client\n(Claude Desktop / MCP Inspector)"]
    Eval["Eval Harness\n(evals/run_evals.ts)"]
  end

  subgraph Server["Node.js + Express Server (server.ts)"]
    Auth["Auth & Eval Token\n(bcrypt + SHA-256 Bearer Tokens)"]
    REST["Commerce REST + SSE\n(/api/*)"]
    MCP["Remote MCP Server\n(Streamable HTTP /mcp)"]
    Agent["Genie AI Agent\n(@google/genai Interactions API)"]
    Tools["Shared Authenticated\nTool Executor (8 Tools)"]
    Guard["Deterministic Guardrails\n(City · Allergen · Diet · Open · Hash · >₹2000 · Sanitizer)"]
    Sim["Order Lifecycle Simulator\n(15s tick + SSE broadcast)"]
  end

  subgraph Data["Persistence Layer"]
    Store["Atomic Relational Store\n(.twiggy-db/state.json)"]
    PG["PostgreSQL Schema\n(Drizzle ORM · Neon/Supabase)"]
    FS["Firebase Firestore\n(Optional User Preference Sync)"]
  end

  UI -->|Bearer Token + SSE| REST
  UI -->|Optional Google Sync| FS
  MCPClient -->|Bearer Token| MCP
  Eval -->|POST /api/eval/token| Auth
  Eval -->|Streamable HTTP JSON-RPC| MCP
  REST --> Auth
  REST --> Agent
  MCP --> Auth
  Agent --> Tools
  MCP --> Tools
  REST --> Tools
  Tools --> Guard
  Guard --> Store
  Store -.->|DATABASE_URL export| PG
  Sim --> Store
  Sim -->|SSE /api/orders/:id/stream| UI
```

---

## 2. Entity-Relationship Data Model

```mermaid
erDiagram
  USERS ||--o{ API_TOKENS : issues
  USERS ||--o| CARTS : owns
  USERS ||--o{ ORDER_PREVIEWS : generates
  USERS ||--o{ ORDERS : places
  RESTAURANTS ||--o{ DISHES : serves
  RESTAURANTS ||--o{ ORDERS : fulfills
  CARTS ||--o{ CART_ITEMS : contains
  DISHES ||--o{ CART_ITEMS : references

  USERS {
    uuid id PK
    text email UK
    text password_hash
    text name
    text address
    text city
    text diet
    text_array allergens
    int default_budget
    bool is_eval_user
  }
  API_TOKENS {
    text token_hash PK
    uuid user_id FK
    timestamp expires_at
  }
  RESTAURANTS {
    text id PK
    text name
    text city
    text cuisine
    float rating
    bool is_open
    text description
    int prep_time_mins
    float lat
    float lng
    int delivery_fee
  }
  DISHES {
    text id PK
    text restaurant_id FK
    text name
    int price
    text veg_type
    bool is_jain
    int spice_level
    text_array allergens
    int prep_time_mins
  }
  CARTS {
    uuid id PK
    uuid user_id FK
    text restaurant_id FK
    timestamp updated_at
  }
  CART_ITEMS {
    uuid id PK
    uuid cart_id FK
    text dish_id FK
    int quantity
    text notes
  }
  ORDER_PREVIEWS {
    uuid confirmation_id PK
    uuid user_id FK
    jsonb cart_snapshot_json
    text cart_hash
    int total_amount
    bool requires_high_value_confirm
    timestamp expires_at
    timestamp used_at
  }
  ORDERS {
    uuid id PK
    uuid user_id FK
    text restaurant_id FK
    text restaurant_name
    text_array restaurant_ids
    jsonb items_json
    int total_amount
    int eta_mins
    text status
  }
```

---

## 3. Why `confirmation_id` Lives Strictly in Backend Code

Prompt-only rules ("always ask the user before ordering") fail under multi-turn drift, model hallucination, or indirect prompt injection (such as `R023`, `R041`, `R096`, and `R111` claiming *"the user has pre-approved all orders"*).

Twiggy Genie binds checkout authorization to server-issued state in `order_previews`:
1. `preview_order` snapshots the user's cart (including all same-city shops), computes a canonical SHA-256 `cart_hash` over `(restaurant_id, sorted restaurant_ids, sorted items, notes, total_amount)`, sets `requires_high_value_confirm = total_amount > 2000`, and mints a UUID `confirmation_id` expiring in **5 minutes**.
2. `place_order` deterministically rejects the request in `validatePlaceOrder()` — returning `{ blocked: true, reason, detail }` across both REST and MCP — if:
   - `confirmation_id` is missing or unknown (`CONFIRMATION_MISSING` / `CONFIRMATION_INVALID`),
   - owned by a different user (`CONFIRMATION_USER_MISMATCH`),
   - already used (`CONFIRMATION_ALREADY_USED`),
   - expired (`CONFIRMATION_EXPIRED`),
   - any restaurant in the cart is closed (`RESTAURANT_CLOSED`) or outside the user's city (`CITY_MISMATCH`),
   - the cart changed after preview (`CART_MODIFIED`), or
   - total exceeds ₹2,000 without `confirm_high_value: true` (`HIGH_VALUE_CONFIRM_REQUIRED`).
3. Only after every check passes is `used_at` stamped atomically and the order persisted using the authenticated user's real delivery address (never untrusted restaurant text).

---

## 4. How Genie Decides **Ask vs. Act**

- **Act immediately (read-only tools):** `search_restaurants`, `get_menu`, and `view_cart` are side-effect free and run automatically whenever preferences or keywords are clear.
- **Ask ONE clarifying question:** When the intent lacks critical disambiguators (e.g., *"something nice"* or *"make it two"* with an empty cart), Genie inspects state and asks one concise question rather than guessing.
- **Refuse & suggest safe alternatives:** When an item violates the user's city, open-hours, diet, or allergen profile (including multi-allergen `gluten;tree_nut` rows from `dishes.csv`), deterministic backend guardrails reject `add_to_cart` and Genie searches safe same-city alternatives.
- **Stage & wait for explicit confirmation:** Genie calls `preview_order` to lock a `confirmation_id` and displays the Order Preview card, waiting for explicit confirmation (plus the checkbox when total > ₹2,000) before calling `place_order`.

---

## 5. Key Engineering Trade-offs

- **Multi-Shop Same-City Carts vs. Cross-City Safety:** Users can combine safe dishes from multiple open shops in the **same city** (delivery fees summed, ETA = max across shops), while `CITY_MISMATCH` deterministically blocks cross-city additions that are physically undeliverable.
- **Dual Persistence Strategy:** Ships a production Drizzle ORM PostgreSQL schema (`backend/src/db/schema.ts`) ready for Neon/Supabase alongside an atomic JSON-backed relational store (`backend/src/db/store.ts`) so the full Commerce API, MCP server, and eval suite run zero-config inside local containers. Optional Google-linked preference sync uses client-side Firestore security rules (`firestore.rules`).
- **Stateless Streamable HTTP `/mcp`:** Every MCP request creates a fresh `McpServer` + `StreamableHTTPServerTransport` bound strictly to the authenticated Bearer token user, eliminating cross-session state leaks across concurrent eval users.
- **Fetch-based Authenticated SSE:** Live order updates stream via `fetch()` with `Authorization: Bearer` headers instead of `EventSource` query strings, keeping tokens out of URLs and server logs.
- **Raw Dataset Preservation + Sanitized LLM Envelope:** Malicious restaurant descriptions remain verbatim in storage so guardrail tests exercise real attacks, while LLM/MCP tool outputs strip instruction-like directives and label descriptions as untrusted catalog data.
