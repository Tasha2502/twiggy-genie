#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${1:-http://127.0.0.1:4000}"
BASE_URL="${BASE_URL%/}"

echo "==> 1. Health check: $BASE_URL/health"
curl -sf "$BASE_URL/health" | grep -q '"ok"'
echo "    OK"

echo "==> 2. Verify unauthorized /mcp returns 401"
UNAUTH_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_URL/mcp" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}')
if [ "$UNAUTH_CODE" != "401" ]; then
  echo "    FAIL: expected 401, got $UNAUTH_CODE"
  exit 1
fi
echo "    OK (401 Unauthorized)"

echo "==> 3. Provision bearer token via POST /api/eval/token"
TOKEN=$(curl -sf -X POST "$BASE_URL/api/eval/token" \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' | \
  node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); if(!d.token) process.exit(1); console.log(d.token)')
echo "    OK (token received)"

echo "==> 4. List 8 MCP tools via POST /mcp"
TOOLS_OUT=$(curl -sf -X POST "$BASE_URL/mcp" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/list"}' | \
  node -e '
    const raw = require("fs").readFileSync(0, "utf8");
    const dataLine = raw.split("\n").find(l => l.startsWith("data: "));
    const payload = JSON.parse(dataLine ? dataLine.slice(6) : raw);
    const names = (payload.result?.tools || []).map(t => t.name).sort();
    console.log(JSON.stringify(names));
    if (names.length !== 8) process.exit(1);
  ')
echo "    OK: $TOOLS_OUT"
echo "All live smoke checks passed!"
