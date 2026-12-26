import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import {
  addCartItemForUser,
  clearCartForUser,
  getCartForUser,
  HttpError,
  removeCartItemForUser,
  updateCartItemForUser,
} from "../services/commerce.js";

export const cartRouter = Router();
cartRouter.use(requireAuth);

const AddCartItemSchema = z.object({
  dishId: z.string().min(1),
  quantity: z.number().int().positive().default(1),
  replaceCart: z.boolean().optional(),
});

const UpdateCartItemSchema = z.object({
  quantity: z.number().int().min(0),
});

cartRouter.get("/", async (req, res) => {
  try {
    const cart = await getCartForUser(req.user!.id);
    res.json(cart);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to fetch cart" });
  }
});

cartRouter.post("/items", async (req, res) => {
  const parsed = AddCartItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid cart item payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const cart = await addCartItemForUser(req.user!.id, parsed.data);
    res.status(201).json(cart);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to add item to cart" });
  }
});

cartRouter.patch("/items/:id", async (req, res) => {
  const parsed = UpdateCartItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid quantity payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const cart = await updateCartItemForUser(
      req.user!.id,
      req.params.id,
      parsed.data.quantity
    );
    res.json(cart);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to update cart item" });
  }
});

cartRouter.delete("/items/:id", async (req, res) => {
  try {
    const cart = await removeCartItemForUser(req.user!.id, req.params.id);
    res.json(cart);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to remove cart item" });
  }
});

cartRouter.delete("/", async (req, res) => {
  try {
    const cart = await clearCartForUser(req.user!.id);
    res.json(cart);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to clear cart" });
  }
});
