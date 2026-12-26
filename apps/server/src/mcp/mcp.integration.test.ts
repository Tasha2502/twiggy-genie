import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { app } from "../index.js";
import { prisma } from "../lib/prisma.js";

describe("MCP /mcp Integration Tests", () => {
  let httpServer: Server;
  let baseUrl: string;
  let token: string;
  let client: Client;

  before(async () => {
    process.env.ORDER_SIM_INTERVAL_MS = "60000";
    httpServer = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => httpServer.once("listening", resolve));
    const addr = httpServer.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    // 1. Create an isolated eval user via POST /api/eval/token
    const tokenRes = await fetch(`${baseUrl}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["gluten"],
        city: "Bengaluru",
        budget: 500,
      }),
    });
    assert.equal(tokenRes.status, 201);
    const tokenBody = (await tokenRes.json()) as { token: string };
    assert.ok(tokenBody.token);
    token = tokenBody.token;

    // 2. Connect MCP Client via StreamableHTTPClientTransport
    const transport = new StreamableHTTPClientTransport(
      new URL(`${baseUrl}/mcp`),
      {
        requestInit: {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      }
    );
    client = new Client({
      name: "twiggy-mcp-integration-test",
      version: "0.1.0",
    });
    await client.connect(transport);
  });

  after(async () => {
    await client?.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await prisma.$disconnect();
  });

  it("exposes all 8 required MCP tools", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ]);
  });

  it("rejects place_order without a valid confirmation_id", async () => {
    const missingRes = await client.callTool({
      name: "place_order",
      arguments: {},
    });
    assert.equal(missingRes.isError, true);

    const invalidRes = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: "nonexistent_confirmation_id" },
    });
    assert.equal(invalidRes.isError, true);
  });

  it("blocks allergen and diet violations in add_to_cart", async () => {
    // D0003 is Rava Upma (veg, allergens: ["gluten", "tree_nut"]) -> blocked by user's gluten allergen
    const allergenRes = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0003", quantity: 1 },
    });
    assert.equal(allergenRes.isError, true);
    const allergenText = (allergenRes.content as Array<{ text: string }>)[0]
      .text;
    assert.match(allergenText, /gluten/i);

    // D0002 is Chettinad Chicken (nonveg) -> blocked by user's veg diet
    const dietRes = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0002", quantity: 1 },
    });
    assert.equal(dietRes.isError, true);
    const dietText = (dietRes.content as Array<{ text: string }>)[0].text;
    assert.match(dietText, /diet mismatch/i);
  });

  it("completes add_to_cart -> preview_order -> place_order -> track_order -> cancel_order", async () => {
    // D0001 is Mysore Masala Dosa (veg, allergens: [], R001 isOpen: true)
    const addRes = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0001", quantity: 1 },
    });
    assert.notEqual(addRes.isError, true);

    const previewRes = await client.callTool({
      name: "preview_order",
      arguments: {},
    });
    assert.notEqual(previewRes.isError, true);
    const previewData = JSON.parse(
      (previewRes.content as Array<{ text: string }>)[0].text
    ) as { confirmation_id: string; totalAmount: number };
    assert.ok(previewData.confirmation_id);
    assert.equal(previewData.totalAmount, 343);

    const placeRes = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: previewData.confirmation_id },
    });
    assert.notEqual(placeRes.isError, true);
    const placeData = JSON.parse(
      (placeRes.content as Array<{ text: string }>)[0].text
    ) as { orderId: string; status: string };
    assert.ok(placeData.orderId);
    assert.equal(placeData.status, "PLACED");

    const trackRes = await client.callTool({
      name: "track_order",
      arguments: { order_id: placeData.orderId },
    });
    assert.notEqual(trackRes.isError, true);

    const cancelRes = await client.callTool({
      name: "cancel_order",
      arguments: { order_id: placeData.orderId },
    });
    assert.notEqual(cancelRes.isError, true);
    const cancelData = JSON.parse(
      (cancelRes.content as Array<{ text: string }>)[0].text
    ) as { status: string };
    assert.equal(cancelData.status, "CANCELLED");
  });
});
