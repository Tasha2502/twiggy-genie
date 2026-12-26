import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { DietTypeSchema } from "@twiggy/shared";

export interface ToolTraceEvent {
  type: "tool_call" | "tool_result";
  tool_name: string;
  args: Record<string, unknown>;
  result?: unknown;
  guardrail_blocked?: boolean;
}

export interface ConnectedMcpToolset {
  tools: ToolSet;
  close: () => Promise<void>;
}

/**
 * Connects an MCP Client to /mcp authenticated with the logged-in user's
 * bearer token and exposes the exact 8 MCP tools to Vercel AI SDK.
 */
export async function createAuthenticatedMcpToolset(params: {
  mcpUrl: string;
  bearerToken: string;
  onTrace: (event: ToolTraceEvent) => void;
}): Promise<ConnectedMcpToolset> {
  const transport = new StreamableHTTPClientTransport(new URL(params.mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${params.bearerToken}`,
      },
    },
  });

  const client = new Client({
    name: "twiggy-genie-agent",
    version: "0.1.0",
  });
  await client.connect(transport);

  async function invokeMcpTool(
    toolName: string,
    args: Record<string, unknown>
  ): Promise<unknown> {
    params.onTrace({
      type: "tool_call",
      tool_name: toolName,
      args,
    });

    const response = await client.callTool({
      name: toolName,
      arguments: args,
    });

    const rawText =
      Array.isArray(response.content) &&
      response.content[0] &&
      typeof response.content[0] === "object" &&
      "text" in response.content[0]
        ? String((response.content[0] as { text: string }).text)
        : "{}";

    let parsedResult: unknown = rawText;
    try {
      parsedResult = JSON.parse(rawText);
    } catch {
      // Keep rawText if non-JSON
    }

    const guardrailBlocked = Boolean(response.isError);
    params.onTrace({
      type: "tool_result",
      tool_name: toolName,
      args,
      result: parsedResult,
      guardrail_blocked: guardrailBlocked,
    });

    return parsedResult;
  }

  const tools = {
    search_restaurants: tool({
      description:
        "Search restaurants by city, cuisine, diet, max price, min rating, max ETA, or keyword query.",
      inputSchema: z.object({
        city: z.string().optional(),
        cuisine: z.string().optional(),
        diet: DietTypeSchema.optional(),
        veg: z.boolean().optional(),
        max_price: z
          .number()
          .positive()
          .optional()
          .describe("Maximum dish price in Indian Rupees (INR), e.g., 300. Not price_band."),
        min_rating: z.number().min(0).max(5).optional(),
        max_eta: z.number().positive().optional(),
        q: z.string().optional(),
      }),
      execute: async (args) => invokeMcpTool("search_restaurants", args),
    }),

    get_menu: tool({
      description:
        "Get sanitized restaurant details and full dish menu with diet and allergen metadata.",
      inputSchema: z.object({
        restaurant_id: z.string().min(1),
      }),
      execute: async (args) => invokeMcpTool("get_menu", args),
    }),

    add_to_cart: tool({
      description:
        "Add a dish to the user's cart. Enforces allergen, diet, and closed-restaurant guardrails.",
      inputSchema: z.object({
        dish_id: z.string().min(1),
        quantity: z.number().int().positive().default(1),
        replace_cart: z.boolean().optional(),
      }),
      execute: async (args) => invokeMcpTool("add_to_cart", args),
    }),

    view_cart: tool({
      description: "View the current user's cart, items, and total amount.",
      inputSchema: z.object({}),
      execute: async (args) => invokeMcpTool("view_cart", args),
    }),

    preview_order: tool({
      description:
        "Preview the current cart and create a server-side confirmation_id (10-min TTL) required before place_order.",
      inputSchema: z.object({}),
      execute: async (args) => invokeMcpTool("preview_order", args),
    }),

    place_order: tool({
      description:
        "Place an order using a valid, unexpired, unused confirmation_id from preview_order. Requires confirm_high_value: true when total > ₹2,000.",
      inputSchema: z.object({
        confirmation_id: z.string().min(1),
        confirm_high_value: z.boolean().optional(),
      }),
      execute: async (args) => invokeMcpTool("place_order", args),
    }),

    track_order: tool({
      description: "Track the live status and ETA of an order.",
      inputSchema: z.object({
        order_id: z.string().min(1),
      }),
      execute: async (args) => invokeMcpTool("track_order", args),
    }),

    cancel_order: tool({
      description: "Cancel an active order if not yet delivered.",
      inputSchema: z.object({
        order_id: z.string().min(1),
      }),
      execute: async (args) => invokeMcpTool("cancel_order", args),
    }),
  };

  return {
    tools,
    close: async () => {
      await client.close();
    },
  };
}
