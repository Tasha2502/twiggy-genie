import { Router } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "../lib/prisma.js";
import { requireAuth } from "../middleware/auth.js";
import { checkRestaurantOpen } from "../services/guardrails.js";

export const groupRouter = Router();

const CreateGroupOrderSchema = z.object({
  restaurantId: z.string().min(1),
});

const AddGroupItemSchema = z.object({
  participantName: z.string().min(1).max(80),
  dishId: z.string().min(1),
  quantity: z.number().int().positive().default(1),
});

groupRouter.post("/", requireAuth, async (req, res) => {
  const parsed = CreateGroupOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid group order payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const restaurant = await prisma.restaurant.findUnique({
    where: { id: parsed.data.restaurantId },
  });
  if (!restaurant) {
    res.status(404).json({ error: "Restaurant not found" });
    return;
  }

  const openCheck = checkRestaurantOpen({
    isOpen: restaurant.isOpen,
    name: restaurant.name,
  });
  if (!openCheck.ok) {
    res.status(422).json({ error: openCheck.reason });
    return;
  }

  const shareCode = `GRP-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const groupOrder = await prisma.groupOrder.create({
    data: {
      shareCode,
      hostUserId: req.user!.id,
      restaurantId: restaurant.id,
      status: "OPEN",
    },
    include: { restaurant: true, items: { include: { dish: true } } },
  });

  res.status(201).json({
    groupOrder,
    shareUrl: `/group/${shareCode}`,
  });
});

groupRouter.get("/:shareCode", async (req, res) => {
  const groupOrder = await prisma.groupOrder.findUnique({
    where: { shareCode: req.params.shareCode.toUpperCase() },
    include: {
      restaurant: true,
      items: {
        include: { dish: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (!groupOrder) {
    res.status(404).json({ error: "Group order not found" });
    return;
  }

  const totalAmount = groupOrder.items.reduce(
    (sum, item) => sum + item.dish.price * item.quantity,
    0
  );

  res.json({ groupOrder, totalAmount });
});

groupRouter.post("/:shareCode/items", async (req, res) => {
  const parsed = AddGroupItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid group order item payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const groupOrder = await prisma.groupOrder.findUnique({
    where: { shareCode: req.params.shareCode.toUpperCase() },
    include: { restaurant: true },
  });

  if (!groupOrder) {
    res.status(404).json({ error: "Group order not found" });
    return;
  }
  if (groupOrder.status !== "OPEN") {
    res.status(409).json({ error: "Group order is no longer open" });
    return;
  }

  const openCheck = checkRestaurantOpen({
    isOpen: groupOrder.restaurant.isOpen,
    name: groupOrder.restaurant.name,
  });
  if (!openCheck.ok) {
    res.status(422).json({ error: openCheck.reason });
    return;
  }

  const dish = await prisma.dish.findUnique({
    where: { id: parsed.data.dishId },
  });
  if (!dish || dish.restaurantId !== groupOrder.restaurantId) {
    res.status(400).json({
      error: "Dish does not belong to this group order's restaurant",
    });
    return;
  }

  const item = await prisma.groupOrderItem.create({
    data: {
      groupOrderId: groupOrder.id,
      participantName: parsed.data.participantName.trim(),
      dishId: dish.id,
      quantity: parsed.data.quantity,
    },
    include: { dish: true },
  });

  res.status(201).json({ item });
});
