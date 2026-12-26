import { prisma } from "../lib/prisma.js";

export interface PreferenceMemorySummary {
  recentOrderCount: number;
  summaryText: string;
}

/**
 * Preference Memory (G2): queries the user's past orders to surface
 * helpful personalized nudges (e.g., "Your usual from ...?").
 */
export async function getUserPreferenceMemory(
  userId: string
): Promise<PreferenceMemorySummary> {
  const recentOrders = await prisma.order.findMany({
    where: { userId, status: { not: "CANCELLED" } },
    include: {
      restaurant: { select: { id: true, name: true, cuisine: true } },
      items: { select: { dishId: true, dishName: true, quantity: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  if (recentOrders.length === 0) {
    return {
      recentOrderCount: 0,
      summaryText: "No past orders yet.",
    };
  }

  const lines = recentOrders.map((o) => {
    const itemsText = o.items
      .map((i) => `${i.quantity}x ${i.dishName} (${i.dishId})`)
      .join(", ");
    return `- ${o.restaurant.name} [${o.restaurant.id}, ${o.restaurant.cuisine}]: ${itemsText} (₹${o.totalAmount})`;
  });

  return {
    recentOrderCount: recentOrders.length,
    summaryText: lines.join("\n"),
  };
}
