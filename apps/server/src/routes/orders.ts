import { Router } from "express";
import { z } from "zod";
import {
  requireAuth,
  resolveUserFromBearerHeader,
} from "../middleware/auth.js";
import {
  cancelOrderForUser,
  getOrderForUser,
  HttpError,
  placeOrderForUser,
  previewOrderForUser,
} from "../services/commerce.js";
import { subscribeOrderEvents } from "../services/orderSimulator.js";

export const ordersRouter = Router();

const PlaceOrderSchema = z.object({
  confirmation_id: z.string().min(1),
  confirm_high_value: z.boolean().optional(),
});

ordersRouter.post("/preview", requireAuth, async (req, res) => {
  try {
    const preview = await previewOrderForUser(req.user!.id);
    res.json(preview);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to preview order" });
  }
});

ordersRouter.post("/", requireAuth, async (req, res) => {
  const parsed = PlaceOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid place order payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  try {
    const order = await placeOrderForUser(req.user!.id, {
      confirmationId: parsed.data.confirmation_id,
      confirmHighValue: parsed.data.confirm_high_value,
    });
    res.status(201).json({ order });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to place order" });
  }
});

ordersRouter.get("/:id", requireAuth, async (req, res) => {
  try {
    const order = await getOrderForUser(req.user!.id, String(req.params.id));
    res.json({ order });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to fetch order" });
  }
});

ordersRouter.post("/:id/cancel", requireAuth, async (req, res) => {
  try {
    const order = await cancelOrderForUser(req.user!.id, String(req.params.id));
    res.json({ order });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to cancel order" });
  }
});

ordersRouter.get("/:id/stream", async (req, res) => {
  // Support Authorization header or ?token=... for browser EventSource
  const bearerHeader =
    req.headers.authorization ??
    (typeof req.query.token === "string"
      ? `Bearer ${req.query.token}`
      : undefined);

  const user = await resolveUserFromBearerHeader(bearerHeader);
  if (!user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  let order;
  try {
    order = await getOrderForUser(user.id, req.params.id);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: "Failed to open order stream" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const sendEvent = (payload: unknown) => {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  // Send initial snapshot immediately
  sendEvent({
    orderId: order.id,
    status: order.status,
    etaMins: order.etaMins,
    updatedAt: order.updatedAt.toISOString(),
  });

  const unsubscribe = subscribeOrderEvents(order.id, (event) => {
    sendEvent(event);
  });

  const heartbeat = setInterval(() => {
    res.write(": ping\n\n");
  }, 15000);

  req.on("close", () => {
    clearInterval(heartbeat);
    unsubscribe();
    res.end();
  });
});
