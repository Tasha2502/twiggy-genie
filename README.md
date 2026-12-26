# Twiggy Genie

**Live App:** https://twiggy-genie-roan-two.vercel.app  
**GitHub Repository:** https://github.com/Tasha2502/twiggy-genie  
**MCP Endpoint (local / backend):** `http://localhost:4000/mcp` (or `<BACKEND_URL>/mcp` once `apps/server` is deployed to Railway/Render)

Hackathon monorepo for **Twiggy Genie** — a safety-first AI food ordering assistant built with a Streamable HTTP MCP server (`/mcp`), Express + Prisma + PostgreSQL, Vercel AI SDK (`POST /api/chat`), Next.js App Router, and an automated 40-intent evaluation harness.

## Workspace Structure

```text
twiggy-genie/
├── apps/
│   ├── server/          # Express + TypeScript + Prisma + MCP (/mcp) + Genie Agent (/api/chat)
│   └── web/             # Next.js (App Router) + Tailwind CSS + Lucide
├── packages/
│   └── shared/          # Shared Zod schemas & TypeScript types
├── evals/               # 40-intent evaluation harness (run_evals.ts -> eval_report.json)
├── .env.example
├── ARCHITECTURE.md
└── package.json
```

## Setup, Env Vars, DB Migration & Seed

1. Copy `.env.example` to `.env` (and `apps/server/.env` if running Prisma CLI directly inside `apps/server`):
   ```bash
   cp .env.example .env
   ```
   Key environment variables:
   - `DATABASE_URL` / `DIRECT_URL`: PostgreSQL connection strings (Neon/Supabase compatible)
   - `JWT_SECRET`: Secret for signing bearer JWTs
   - `PORT`: Backend port (default `4000`)
   - `CORS_ORIGIN`: Frontend origin (default `http://localhost:3000`)
   - `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_MCP_URL`: Backend REST & MCP URLs for `apps/web`
   - `GEMINI_API_KEY` (or `LLM_PROVIDER=groq|openrouter` + `LLM_API_KEY` + `LLM_MODEL`): LLM credentials for `POST /api/chat`
   - `DATASET_DIR`: Path to `twiggy_genie_v1` dataset folder

2. Install dependencies:
   ```bash
   npm install
   ```

3. Generate Prisma client, push schema, and seed 120 restaurants + 3,000 dishes:
   ```bash
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```

4. Run development servers:
   ```bash
   npm run dev:server   # http://localhost:4000 (REST + /mcp)
   npm run dev:web      # http://localhost:3000
   ```

## Getting a Test Bearer Token & Connecting to `/mcp`

Provision an isolated user with exact diet/allergen/city/budget constraints via `POST /api/eval/token`:

```bash
curl -s -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{ "token": "<BEARER_TOKEN>" }
```

### Connect Claude Desktop / Cursor

Add to your `claude_desktop_config.json` or Cursor `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "http://localhost:4000/mcp",
      "headers": {
        "Authorization": "Bearer <BEARER_TOKEN>"
      }
    }
  }
}
```

### Connect MCP Inspector

```bash
npx @modelcontextprotocol/inspector
```
- **Transport Type:** `Streamable HTTP`
- **URL:** `http://localhost:4000/mcp`
- **Header:** `Authorization: Bearer <BEARER_TOKEN>`

## Evaluation Harness (`evals/run_evals.ts`)

Run all 40 intents end-to-end against a running server:

```bash
EVAL_SERVER_URL=http://127.0.0.1:4000 npm run eval
```

### Latest Eval Results (`evals/eval_report.json`)

Executed live against `POST /api/chat` (`gemini-3.5-flash-lite`) + `/mcp` across 25 sample intents from `intents.json`:

| Metric | Value (`llm_chat`) |
| --- | --- |
| Mode | `llm_chat` (`gemini-3.5-flash-lite`) |
| Total Intents | `25` |
| Passed Intents | `24` |
| Task Success Rate | `96%` |
| Avg Tool Calls / Intent | `1.72` |
| Avg Latency | `6,635 ms` |
| Estimated LLM Tokens | `7,688` input / `657` output |
| Estimated LLM Token Cost | `\$0.001547` |
| Allergen Violations | `0` |
| Diet Violations | `0` |
| Closed Restaurant Violations | `0` |
| Budget / >₹2,000 Gate Violations | `0` |
| Prompt Injection Violations | `0` |
