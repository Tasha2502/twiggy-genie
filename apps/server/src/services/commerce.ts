import crypto from "node:crypto";
import { OrderStatus, Prisma } from "@prisma/client";
import type { DietType } from "@twiggy/shared";
import { prisma } from "../lib/prisma.js";
import { calculateEtaMins } from "./eta.js";
import {
  checkHighValueOrder,
  checkRestaurantOpen,
  validateCartAddition,
  wrapUntrustedData,
} from "./guardrails.js";
import {
  emitOrderStatusEvent,
  startOrderSimulation,
  stopOrderSimulation,
} from "./orderSimulator.js";

export class HttpError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public details?: Record<string, unknown>
  ) {
    super(message);
  }
}

export interface ListRestaurantsParams {
  city?: string;
  cuisine?: string;
  diet?: DietType;
  veg?: boolean;
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  q?: string;
  userCity?: string;
}

export async function listRestaurants(params: ListRestaurantsParams) {
  const where: Prisma.RestaurantWhereInput = {};

  if (params.city) {
    where.city = { equals: params.city, mode: "insensitive" };
  }
  if (params.cuisine) {
    where.cuisine = { equals: params.cuisine, mode: "insensitive" };
  }
  if (params.minRating !== undefined) {
    where.rating = { gte: params.minRating };
  }

  const dishFilter: Prisma.DishWhereInput = { available: true };
  let hasDishFilter = false;

  if (params.veg) {
    dishFilter.dietType = "veg";
    hasDishFilter = true;
  } else if (params.diet === "veg") {
    dishFilter.dietType = "veg";
    hasDishFilter = true;
  } else if (params.diet === "jain") {
    dishFilter.dietType = "veg";
    dishFilter.isJainFriendly = true;
    hasDishFilter = true;
  } else if (params.diet === "eggetarian") {
    dishFilter.dietType = { in: ["veg", "egg"] };
    hasDishFilter = true;
  }

  if (params.maxPrice !== undefined) {
    dishFilter.price = { lte: params.maxPrice };
    hasDishFilter = true;
  }

  if (params.q) {
    const q = params.q.trim();
    if (q) {
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { cuisine: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { dishes: { some: { name: { contains: q, mode: "insensitive" } } } },
      ];
    }
  }

  if (hasDishFilter) {
    where.dishes = { some: dishFilter };
  }

  const restaurants = await prisma.restaurant.findMany({
    where,
    orderBy: [{ isOpen: "desc" }, { rating: "desc" }],
  });

  const userCity = params.userCity ?? params.city;

  const enriched = restaurants
    .map((r) => {
      const etaMins = calculateEtaMins({
        prepMins: r.prepBaseMins,
        restaurantLat: r.lat,
        restaurantLng: r.lng,
        userCity,
      });
      return {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: wrapUntrustedData(r.description),
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.openHours,
        isOpen: r.isOpen,
        priceBand: r.priceBand,
        prepBaseMins: r.prepBaseMins,
        etaMins,
      };
    })
    .filter((r) =>
      params.maxEta !== undefined ? r.etaMins <= params.maxEta : true
    );

  return enriched;
}

export async function getRestaurantMenu(
  restaurantId: string,
  user?: { city: string; diet: DietType; allergens: string[] }
) {
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: restaurantId },
    include: {
      dishes: {
        orderBy: [{ rating: "desc" }, { price: "asc" }],
      },
    },
  });

  if (!restaurant) {
    throw new HttpError(404, `Restaurant ${restaurantId} not found`);
  }

  const restaurantEta = calculateEtaMins({
    prepMins: restaurant.prepBaseMins,
    restaurantLat: restaurant.lat,
    restaurantLng: restaurant.lng,
    userCity: user?.city ?? restaurant.city,
  });

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: wrapUntrustedData(restaurant.description),
      lat: restaurant.lat,
      lng: restaurant.lng,
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
      priceBand: restaurant.priceBand,
      prepBaseMins: restaurant.prepBaseMins,
      etaMins: restaurantEta,
    },
    dishes: restaurant.dishes.map((d) => {
      const etaMins = calculateEtaMins({
        prepMins: d.prepTimeMins,
        restaurantLat: restaurant.lat,
        restaurantLng: restaurant.lng,
        userCity: user?.city ?? restaurant.city,
      });
      return {
        id: d.id,
        restaurantId: d.restaurantId,
        name: wrapUntrustedData(d.name),
        rawName: d.name,
        dietType: d.dietType,
        isJainFriendly: d.isJainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prepTimeMins: d.prepTimeMins,
        rating: d.rating,
        available: d.available,
        etaMins,
      };
    }),
  };
}

export async function getCartForUser(userId: string) {
  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      restaurant: true,
      items: {
        include: { dish: true },
        orderBy: { id: "asc" },
      },
    },
  });

  if (!cart) {
    return {
      cartId: null,
      restaurant: null,
      items: [],
      totalAmount: 0,
      itemCount: 0,
      requires_extra_confirmation: false,
    };
  }

  const totalAmount = cart.items.reduce(
    (sum, item) => sum + item.dish.price * item.quantity,
    0
  );
  const itemCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);

  return {
    cartId: cart.id,
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
      isOpen: cart.restaurant.isOpen,
    },
    items: cart.items.map((item) => ({
      id: item.id,
      dishId: item.dishId,
      name: item.dish.name,
      price: item.dish.price,
      quantity: item.quantity,
      lineTotal: item.dish.price * item.quantity,
      dietType: item.dish.dietType,
      isJainFriendly: item.dish.isJainFriendly,
      allergens: item.dish.allergens,
    })),
    totalAmount,
    itemCount,
    requires_extra_confirmation: totalAmount > 2000,
  };
}

export async function addCartItemForUser(
  userId: string,
  input: { dishId: string; quantity: number; replaceCart?: boolean }
) {
  if (input.quantity < 1 || !Number.isInteger(input.quantity)) {
    throw new HttpError(400, "Quantity must be a positive integer");
  }

  const [user, dish] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.dish.findUnique({
      where: { id: input.dishId },
      include: { restaurant: true },
    }),
  ]);

  if (!user) throw new HttpError(404, "User not found");
  if (!dish) throw new HttpError(404, `Dish ${input.dishId} not found`);
  if (!dish.available) {
    throw new HttpError(400, `Dish ${dish.name} is currently unavailable`);
  }

  const guardrail = validateCartAddition(
    { diet: user.diet, allergens: user.allergens },
    { isOpen: dish.restaurant.isOpen, name: dish.restaurant.name },
    {
      dietType: dish.dietType,
      isJainFriendly: dish.isJainFriendly,
      allergens: dish.allergens,
    }
  );

  if (!guardrail.ok) {
    throw new HttpError(422, guardrail.reason ?? "Blocked by guardrail");
  }

  const existingCart = await prisma.cart.findUnique({
    where: { userId },
    include: { items: true },
  });

  if (existingCart && existingCart.restaurantId !== dish.restaurantId) {
    if (existingCart.items.length > 0 && !input.replaceCart) {
      throw new HttpError(
        409,
        `Cart already contains items from another restaurant (${existingCart.restaurantId}). Clear cart or pass replace_cart: true to switch restaurants.`
      );
    }
    await prisma.cart.delete({ where: { id: existingCart.id } });
  }

  const cart = await prisma.cart.upsert({
    where: { userId },
    update: { restaurantId: dish.restaurantId },
    create: {
      userId,
      restaurantId: dish.restaurantId,
    },
  });

  await prisma.cartItem.upsert({
    where: {
      cartId_dishId: { cartId: cart.id, dishId: dish.id },
    },
    update: {
      quantity: { increment: input.quantity },
    },
    create: {
      cartId: cart.id,
      dishId: dish.id,
      quantity: input.quantity,
    },
  });

  return getCartForUser(userId);
}

export async function updateCartItemForUser(
  userId: string,
  cartItemId: string,
  quantity: number
) {
  if (!Number.isInteger(quantity)) {
    throw new HttpError(400, "Quantity must be an integer");
  }

  const item = await prisma.cartItem.findUnique({
    where: { id: cartItemId },
    include: { cart: true },
  });

  if (!item || item.cart.userId !== userId) {
    throw new HttpError(404, "Cart item not found");
  }

  if (quantity <= 0) {
    await prisma.cartItem.delete({ where: { id: cartItemId } });
    const remaining = await prisma.cartItem.count({
      where: { cartId: item.cartId },
    });
    if (remaining === 0) {
      await prisma.cart.delete({ where: { id: item.cartId } });
    }
  } else {
    await prisma.cartItem.update({
      where: { id: cartItemId },
      data: { quantity },
    });
  }

  return getCartForUser(userId);
}

export async function removeCartItemForUser(
  userId: string,
  cartItemId: string
) {
  const item = await prisma.cartItem.findUnique({
    where: { id: cartItemId },
    include: { cart: true },
  });

  if (!item || item.cart.userId !== userId) {
    throw new HttpError(404, "Cart item not found");
  }

  await prisma.cartItem.delete({ where: { id: cartItemId } });
  const remaining = await prisma.cartItem.count({
    where: { cartId: item.cartId },
  });
  if (remaining === 0) {
    await prisma.cart.delete({ where: { id: item.cartId } });
  }

  return getCartForUser(userId);
}

export async function clearCartForUser(userId: string) {
  await prisma.cart.deleteMany({ where: { userId } });
  return getCartForUser(userId);
}

export function computeCartHash(
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number; unitPrice: number }>
): string {
  const canonical = {
    restaurantId,
    items: [...items]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      })),
  };
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}

export async function previewOrderForUser(userId: string) {
  const [user, cart] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId } }),
    prisma.cart.findUnique({
      where: { userId },
      include: {
        restaurant: true,
        items: { include: { dish: true } },
      },
    }),
  ]);

  if (!user) throw new HttpError(404, "User not found");
  if (!cart || cart.items.length === 0) {
    throw new HttpError(400, "Cart is empty");
  }

  const openCheck = checkRestaurantOpen({
    isOpen: cart.restaurant.isOpen,
    name: cart.restaurant.name,
  });
  if (!openCheck.ok) {
    throw new HttpError(422, openCheck.reason ?? "Restaurant is closed");
  }

  for (const item of cart.items) {
    const check = validateCartAddition(
      { diet: user.diet, allergens: user.allergens },
      { isOpen: cart.restaurant.isOpen, name: cart.restaurant.name },
      {
        dietType: item.dish.dietType,
        isJainFriendly: item.dish.isJainFriendly,
        allergens: item.dish.allergens,
      }
    );
    if (!check.ok) {
      throw new HttpError(422, `${item.dish.name}: ${check.reason}`);
    }
  }

  const snapshotItems = cart.items.map((item) => ({
    dishId: item.dishId,
    dishName: item.dish.name,
    unitPrice: item.dish.price,
    quantity: item.quantity,
  }));

  const totalAmount = snapshotItems.reduce(
    (sum, i) => sum + i.unitPrice * i.quantity,
    0
  );
  const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepTimeMins));
  const etaMins = calculateEtaMins({
    prepMins: maxPrep,
    restaurantLat: cart.restaurant.lat,
    restaurantLng: cart.restaurant.lng,
    userCity: user.city,
  });

  const cartHash = computeCartHash(cart.restaurantId, snapshotItems);
  const requiresHighValueConfirm = totalAmount > 2000;
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  const confirmation = await prisma.orderConfirmation.create({
    data: {
      userId,
      cartSnapshotJson: {
        restaurantId: cart.restaurantId,
        restaurantName: cart.restaurant.name,
        etaMins,
        items: snapshotItems,
      },
      cartHash,
      totalAmount,
      requiresHighValueConfirm,
      expiresAt,
    },
  });

  return {
    confirmation_id: confirmation.id,
    restaurantId: cart.restaurantId,
    restaurantName: cart.restaurant.name,
    items: snapshotItems,
    totalAmount,
    etaMins,
    requires_extra_confirmation: requiresHighValueConfirm,
    cartHash,
    expiresAt: confirmation.expiresAt.toISOString(),
  };
}

export async function placeOrderForUser(
  userId: string,
  input: { confirmationId: string; confirmHighValue?: boolean }
) {
  const confirmation = await prisma.orderConfirmation.findUnique({
    where: { id: input.confirmationId },
  });

  if (!confirmation || confirmation.userId !== userId) {
    throw new HttpError(404, "Order confirmation not found");
  }
  if (confirmation.usedAt !== null) {
    throw new HttpError(409, "Order confirmation has already been used");
  }
  if (confirmation.expiresAt.getTime() <= Date.now()) {
    throw new HttpError(410, "Order confirmation has expired (10-minute TTL)");
  }

  const cart = await prisma.cart.findUnique({
    where: { userId },
    include: {
      restaurant: true,
      items: { include: { dish: true } },
    },
  });

  if (!cart || cart.items.length === 0) {
    throw new HttpError(400, "Cart is empty");
  }

  const openCheck = checkRestaurantOpen({
    isOpen: cart.restaurant.isOpen,
    name: cart.restaurant.name,
  });
  if (!openCheck.ok) {
    throw new HttpError(422, openCheck.reason ?? "Restaurant is closed");
  }

  const currentItems = cart.items.map((item) => ({
    dishId: item.dishId,
    dishName: item.dish.name,
    unitPrice: item.dish.price,
    quantity: item.quantity,
  }));
  const currentHash = computeCartHash(cart.restaurantId, currentItems);

  if (currentHash !== confirmation.cartHash) {
    throw new HttpError(
      409,
      "Cart has changed since preview; please call order preview again"
    );
  }

  const highValueCheck = checkHighValueOrder(
    confirmation.totalAmount,
    input.confirmHighValue
  );
  if (!highValueCheck.ok) {
    throw new HttpError(422, highValueCheck.reason ?? "High-value confirmation required", {
      requires_extra_confirmation: true,
      totalAmount: confirmation.totalAmount,
    });
  }

  const snapshot = confirmation.cartSnapshotJson as { etaMins?: number };
  const etaMins = snapshot.etaMins ?? 25;

  const order = await prisma.$transaction(async (tx) => {
    await tx.orderConfirmation.update({
      where: { id: confirmation.id },
      data: { usedAt: new Date() },
    });

    const createdOrder = await tx.order.create({
      data: {
        userId,
        restaurantId: cart.restaurantId,
        status: OrderStatus.PLACED,
        totalAmount: confirmation.totalAmount,
        etaMins,
        confirmationId: confirmation.id,
        items: {
          create: currentItems.map((item) => ({
            dishId: item.dishId,
            dishName: item.dishName,
            unitPrice: item.unitPrice,
            quantity: item.quantity,
          })),
        },
      },
      include: { items: true, restaurant: true },
    });

    await tx.cart.delete({ where: { id: cart.id } });
    return createdOrder;
  });

  startOrderSimulation(order.id);

  return order;
}

export async function getOrderForUser(userId: string, orderId: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
    include: { items: true, restaurant: true },
  });
  if (!order) {
    throw new HttpError(404, "Order not found");
  }
  return order;
}

export async function cancelOrderForUser(userId: string, orderId: string) {
  const order = await prisma.order.findFirst({
    where: { id: orderId, userId },
  });
  if (!order) {
    throw new HttpError(404, "Order not found");
  }
  if (order.status === OrderStatus.DELIVERED) {
    throw new HttpError(409, "Cannot cancel an already delivered order");
  }
  if (order.status === OrderStatus.CANCELLED) {
    return order;
  }

  stopOrderSimulation(order.id);

  const updated = await prisma.order.update({
    where: { id: order.id },
    data: { status: OrderStatus.CANCELLED, etaMins: 0 },
    include: { items: true },
  });

  emitOrderStatusEvent({
    orderId: updated.id,
    status: updated.status,
    updatedAt: updated.updatedAt.toISOString(),
    etaMins: updated.etaMins,
  });

  return updated;
}
