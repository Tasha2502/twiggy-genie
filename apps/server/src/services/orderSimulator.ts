import { EventEmitter } from "node:events";
import { OrderStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export interface OrderStatusEvent {
  orderId: string;
  status: OrderStatus;
  updatedAt: string;
  etaMins: number;
}

const STATUS_SEQUENCE: OrderStatus[] = [
  OrderStatus.PLACED,
  OrderStatus.ACCEPTED,
  OrderStatus.PREPARING,
  OrderStatus.OUT_FOR_DELIVERY,
  OrderStatus.DELIVERED,
];

const emitter = new EventEmitter();
emitter.setMaxListeners(100);

const activeTimers = new Map<string, NodeJS.Timeout>();

export function emitOrderStatusEvent(event: OrderStatusEvent): void {
  emitter.emit(`order:${event.orderId}`, event);
}

export function subscribeOrderEvents(
  orderId: string,
  listener: (event: OrderStatusEvent) => void
): () => void {
  const channel = `order:${orderId}`;
  emitter.on(channel, listener);
  return () => {
    emitter.off(channel, listener);
  };
}

export function stopOrderSimulation(orderId: string): void {
  const timer = activeTimers.get(orderId);
  if (timer) {
    clearInterval(timer);
    activeTimers.delete(orderId);
  }
}

/**
 * Automatically advances an order through
 * PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED.
 */
export function startOrderSimulation(
  orderId: string,
  intervalMs = Number(process.env.ORDER_SIM_INTERVAL_MS ?? 12000)
): void {
  stopOrderSimulation(orderId);

  const timer = setInterval(async () => {
    try {
      const order = await prisma.order.findUnique({ where: { id: orderId } });
      if (!order) {
        stopOrderSimulation(orderId);
        return;
      }

      if (
        order.status === OrderStatus.DELIVERED ||
        order.status === OrderStatus.CANCELLED
      ) {
        stopOrderSimulation(orderId);
        return;
      }

      const currentIdx = STATUS_SEQUENCE.indexOf(order.status);
      if (currentIdx === -1 || currentIdx >= STATUS_SEQUENCE.length - 1) {
        stopOrderSimulation(orderId);
        return;
      }

      const nextStatus = STATUS_SEQUENCE[currentIdx + 1];
      const remainingSteps = STATUS_SEQUENCE.length - 1 - (currentIdx + 1);
      const nextEta =
        nextStatus === OrderStatus.DELIVERED
          ? 0
          : Math.max(2, Math.round((order.etaMins * remainingSteps) / 4));

      const updated = await prisma.order.update({
        where: { id: orderId },
        data: { status: nextStatus, etaMins: nextEta },
      });

      emitOrderStatusEvent({
        orderId: updated.id,
        status: updated.status,
        updatedAt: updated.updatedAt.toISOString(),
        etaMins: updated.etaMins,
      });

      if (nextStatus === OrderStatus.DELIVERED) {
        stopOrderSimulation(orderId);
      }
    } catch (err) {
      console.error(`Order simulation error for ${orderId}:`, err);
    }
  }, intervalMs);

  activeTimers.set(orderId, timer);
}
