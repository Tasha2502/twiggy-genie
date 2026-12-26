# Twiggy Genie — Architecture

## Monorepo Overview

Twiggy Genie is organized as an npm workspaces TypeScript monorepo:

- `apps/server`: Node.js + Express + TypeScript backend exposing:
  - Streamable HTTP MCP server at `/mcp` (`@modelcontextprotocol/sdk`) with per-request `Authorization: Bearer <token>` user isolation
  - Streaming Genie AI Agent at `POST /api/chat` (Vercel AI SDK `streamText` connected to the exact same 8 `/mcp` tools)
  - Twiggy Commerce REST API (`/api/auth`, `/api/profile`, `/api/restaurants`, `/api/cart`, `/api/orders`, `/api/orders/:id/stream` SSE, `/api/group-orders`, `/api/eval/token`)
  - Prisma ORM connected to PostgreSQL (Neon / Supabase compatible)
- `apps/web`: Next.js (App Router) + React + Tailwind CSS + Lucide icons frontend (Split View chat + live cart/SSE order tracker + `/group/[code]`)
- `packages/shared`: Shared Zod schemas and TypeScript types consumed by `server`, `web`, and `evals`
- `evals`: End-to-end evaluation harness (`evals/run_evals.ts`) running against `intents.json`

## Data & Safety Boundaries

- **Data Store**: PostgreSQL via Prisma (`restaurants` R001–R120, `dishes` D0001–D3000, users, carts, order confirmations, orders, group orders).
- **Prompt Injection Defense**: Restaurant `description` fields may contain adversarial instructions; `services/guardrails.ts` strips instruction-like patterns and wraps catalog text in `<untrusted_data>...</untrusted_data>` tags before returning it to any LLM/MCP client.
- **Deterministic Guardrail Engine**: Allergen matching (case-insensitive normalized), strict diet matrix (`veg`, `jain`, `eggetarian`, `nonveg`), closed-restaurant blocking (`isOpen === false`), and the ₹2,000 high-value gate are enforced in server-side code—never left to prompt instructions alone.

## Walkthrough: Key Design Decisions

### 1. Why `confirmation_id` Lives in Server-Side Code & DB
LLMs can hallucinate IDs, skip confirmation steps, or place orders after a cart mutation. Storing `OrderConfirmation` in PostgreSQL (`id`, `userId`, `cartSnapshotJson`, `cartHash`, `totalAmount`, `requiresHighValueConfirm`, `expiresAt` with a 10-minute TTL, and single-use `usedAt`) guarantees that `place_order` can **only** execute when:
1. The `confirmation_id` belongs to the authenticated `userId`, is unused, and is unexpired.
2. The SHA-256 `cartHash` matches the user's current cart (preventing silent cart tampering between preview and placement).
3. If `totalAmount > 2000`, `confirm_high_value: true` is explicitly passed.

### 2. How Genie Decides to Ask vs. Act
The Genie system prompt (`apps/server/src/agent/prompt.ts`) combines user profile constraints (`city`, `diet`, `allergens`, `defaultBudget`), preference memory from past orders (`apps/server/src/agent/memory.ts`), and time-of-day context:
- **Ask**: When a request is underspecified with many possible matches (e.g., `"something nice"` with no cuisine, dish, or budget), Genie asks **one concise clarifying question** before modifying the cart.
- **Act**: When constraints are clear, Genie queries `search_restaurants` / `get_menu`, adds compliant items via `add_to_cart`, calls `preview_order`, and waits for explicit user confirmation before `place_order`.

### 3. Real Issue Encountered & Fix Applied
During our initial MCP integration test run (`tsx --test src/**/*.test.ts`), the test suite passed all assertions but the Node process hung instead of exiting. Root cause: `apps/server/src/index.ts` called `app.listen(port)` unconditionally whenever `NODE_ENV !== "test"`, and `tsx --test` did not set `NODE_ENV=test`, leaving an active HTTP server on port 4000 keeping the event loop alive. We fixed this by updating `apps/server/package.json` to run `"test": "NODE_ENV=test tsx --test src/**/*.test.ts"` and explicitly cancelling/cleaning up simulated orders in the integration test's `after` hook.
