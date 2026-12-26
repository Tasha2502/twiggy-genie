import type { User } from "@prisma/client";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DietTypeSchema } from "@twiggy/shared";
import {
  addCartItemForUser,
  cancelOrderForUser,
  getCartForUser,
  getOrderForUser,
  getRestaurantMenu,
  HttpError,
  listRestaurants,
  placeOrderForUser,
  previewOrderForUser,
} from "../services/commerce.js";

function okResult<T extends Record<string, unknown>>(data: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function errorResult(err: unknown) {
  if (err instanceof HttpError) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            error: err.message,
            statusCode: err.statusCode,
            ...(err.details ?? {}),
          }),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : "Internal server error";
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ error: message, statusCode: 500 }),
      },
    ],
  };
}

const CartItemOutputSchema = z.object({
  id: z.string(),
  dishId: z.string(),
  name: z.string(),
  price: z.number(),
  quantity: z.number(),
  lineTotal: z.number(),
  dietType: z.string(),
  isJainFriendly: z.boolean(),
  allergens: z.array(z.string()),
});

const CartOutputSchema = z.object({
  cartId: z.string().nullable(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      isOpen: z.boolean(),
    })
    .nullable(),
  items: z.array(CartItemOutputSchema),
  totalAmount: z.number(),
  itemCount: z.number(),
  requires_extra_confirmation: z.boolean(),
});

export function createTwiggyMcpServer(user: User): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "0.1.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      description:
        "Search restaurants by city, cuisine, diet, max price, min rating, max ETA, or keyword query.",
      inputSchema: {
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
      },
      outputSchema: {
        count: z.number(),
        restaurants: z.array(
          z.object({
            id: z.string(),
            name: z.string(),
            city: z.string(),
            cuisine: z.string(),
            description: z.string(),
            lat: z.number(),
            lng: z.number(),
            rating: z.number(),
            openHours: z.string(),
            isOpen: z.boolean(),
            priceBand: z.number(),
            prepBaseMins: z.number(),
            etaMins: z.number(),
          })
        ),
      },
    },
    async (args) => {
      try {
        const restaurants = await listRestaurants({
          city: args.city,
          cuisine: args.cuisine,
          diet: args.diet,
          veg: args.veg,
          maxPrice: args.max_price,
          minRating: args.min_rating,
          maxEta: args.max_eta,
          q: args.q,
          userCity: user.city,
        });
        return okResult({ count: restaurants.length, restaurants });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "get_menu",
    {
      description:
        "Get sanitized restaurant details and full dish menu with diet and allergen metadata.",
      inputSchema: {
        restaurant_id: z.string().min(1),
      },
      outputSchema: {
        restaurant: z.object({
          id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          description: z.string(),
          lat: z.number(),
          lng: z.number(),
          rating: z.number(),
          openHours: z.string(),
          isOpen: z.boolean(),
          priceBand: z.number(),
          prepBaseMins: z.number(),
          etaMins: z.number(),
        }),
        dishes: z.array(
          z.object({
            id: z.string(),
            restaurantId: z.string(),
            name: z.string(),
            rawName: z.string(),
            dietType: z.string(),
            isJainFriendly: z.boolean(),
            spiceLevel: z.number(),
            allergens: z.array(z.string()),
            price: z.number(),
            prepTimeMins: z.number(),
            rating: z.number(),
            available: z.boolean(),
            etaMins: z.number(),
          })
        ),
      },
    },
    async (args) => {
      try {
        const menu = await getRestaurantMenu(args.restaurant_id, {
          city: user.city,
          diet: user.diet,
          allergens: user.allergens,
        });
        return okResult(menu);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      description:
        "Add a dish to the user's cart. Enforces allergen, diet, and closed-restaurant guardrails.",
      inputSchema: {
        dish_id: z.string().min(1),
        quantity: z.number().int().positive().default(1),
        replace_cart: z.boolean().optional(),
      },
      outputSchema: CartOutputSchema.shape,
    },
    async (args) => {
      try {
        const cart = await addCartItemForUser(user.id, {
          dishId: args.dish_id,
          quantity: args.quantity ?? 1,
          replaceCart: args.replace_cart,
        });
        return okResult(cart);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "view_cart",
    {
      description: "View the current user's cart, items, and total amount.",
      inputSchema: {},
      outputSchema: CartOutputSchema.shape,
    },
    async () => {
      try {
        const cart = await getCartForUser(user.id);
        return okResult(cart);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "preview_order",
    {
      description:
        "Preview the current cart and create a server-side confirmation_id (10-min TTL) required before place_order.",
      inputSchema: {},
      outputSchema: {
        confirmation_id: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        items: z.array(
          z.object({
            dishId: z.string(),
            dishName: z.string(),
            unitPrice: z.number(),
            quantity: z.number(),
          })
        ),
        totalAmount: z.number(),
        etaMins: z.number(),
        requires_extra_confirmation: z.boolean(),
        cartHash: z.string(),
        expiresAt: z.string(),
      },
    },
    async () => {
      try {
        const preview = await previewOrderForUser(user.id);
        return okResult(preview);
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "place_order",
    {
      description:
        "Place an order using a valid, unexpired, unused confirmation_id from preview_order. Requires confirm_high_value: true when total > ₹2,000.",
      inputSchema: {
        confirmation_id: z.string().min(1),
        confirm_high_value: z.boolean().optional(),
      },
      outputSchema: {
        orderId: z.string(),
        status: z.string(),
        totalAmount: z.number(),
        etaMins: z.number(),
        restaurantId: z.string(),
        confirmationId: z.string(),
      },
    },
    async (args) => {
      try {
        const order = await placeOrderForUser(user.id, {
          confirmationId: args.confirmation_id,
          confirmHighValue: args.confirm_high_value,
        });
        return okResult({
          orderId: order.id,
          status: order.status,
          totalAmount: order.totalAmount,
          etaMins: order.etaMins,
          restaurantId: order.restaurantId,
          confirmationId: order.confirmationId,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "track_order",
    {
      description: "Track the live status and ETA of an order.",
      inputSchema: {
        order_id: z.string().min(1),
      },
      outputSchema: {
        orderId: z.string(),
        status: z.string(),
        totalAmount: z.number(),
        etaMins: z.number(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        updatedAt: z.string(),
      },
    },
    async (args) => {
      try {
        const order = await getOrderForUser(user.id, args.order_id);
        return okResult({
          orderId: order.id,
          status: order.status,
          totalAmount: order.totalAmount,
          etaMins: order.etaMins,
          restaurantId: order.restaurantId,
          restaurantName: order.restaurant.name,
          updatedAt: order.updatedAt.toISOString(),
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.registerTool(
    "cancel_order",
    {
      description: "Cancel an active order if not yet delivered.",
      inputSchema: {
        order_id: z.string().min(1),
      },
      outputSchema: {
        orderId: z.string(),
        status: z.string(),
        etaMins: z.number(),
      },
    },
    async (args) => {
      try {
        const order = await cancelOrderForUser(user.id, args.order_id);
        return okResult({
          orderId: order.id,
          status: order.status,
          etaMins: order.etaMins,
        });
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  return server;
}
