"use client";

import { useEffect, useState } from "react";
import {
  Bike,
  CheckCircle2,
  ChefHat,
  Clock,
  PackageCheck,
  Receipt,
  XCircle,
} from "lucide-react";
import {
  API_BASE_URL,
  cancelOrder,
  type OrderRecord,
  type OrderStatus,
} from "@/lib/api";

const STEPS: Array<{
  key: OrderStatus;
  label: string;
  icon: typeof Receipt;
}> = [
  { key: "PLACED", label: "Placed", icon: Receipt },
  { key: "ACCEPTED", label: "Accepted", icon: CheckCircle2 },
  { key: "PREPARING", label: "Preparing", icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "On the way", icon: Bike },
  { key: "DELIVERED", label: "Delivered", icon: PackageCheck },
];

interface OrderTrackerCardProps {
  token: string;
  initialOrder: OrderRecord;
  onStatusChange?: (status: OrderStatus, etaMins: number, orderId: string) => void;
}

export function OrderTrackerCard({
  token,
  initialOrder,
  onStatusChange,
}: OrderTrackerCardProps) {
  const [status, setStatus] = useState<OrderStatus>(initialOrder.status);
  const [etaMins, setEtaMins] = useState<number>(initialOrder.etaMins);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setStatus(initialOrder.status);
    setEtaMins(initialOrder.etaMins);
  }, [initialOrder.id, initialOrder.status, initialOrder.etaMins]);

  useEffect(() => {
    const url = `${API_BASE_URL}/api/orders/${initialOrder.id}/stream?token=${encodeURIComponent(
      token
    )}`;
    const es = new EventSource(url);

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as {
          orderId: string;
          status: OrderStatus;
          etaMins: number;
        };
        setStatus((prev) => {
          if (prev !== data.status) {
            onStatusChange?.(data.status, data.etaMins, data.orderId);
          }
          return data.status;
        });
        setEtaMins(data.etaMins);
        if (data.status === "DELIVERED" || data.status === "CANCELLED") {
          es.close();
        }
      } catch {
        // Ignore malformed SSE payload
      }
    };

    es.onerror = () => {
      // Browser EventSource handles reconnects automatically unless closed
    };

    return () => {
      es.close();
    };
  }, [initialOrder.id, token, onStatusChange]);

  const handleCancel = async () => {
    setCancelling(true);
    setError(null);
    try {
      const res = await cancelOrder(token, initialOrder.id);
      setStatus(res.order.status);
      setEtaMins(0);
      onStatusChange?.(res.order.status, 0, res.order.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel order");
    } finally {
      setCancelling(false);
    }
  };

  const currentStepIndex = STEPS.findIndex((s) => s.key === status);
  const isTerminal = status === "DELIVERED" || status === "CANCELLED";

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-orange-600">
            Live Order Tracker
          </span>
          <h3 className="text-sm font-semibold text-neutral-900">
            {initialOrder.restaurant?.name ?? "Restaurant"} · ₹
            {initialOrder.totalAmount}
          </h3>
          <p className="font-mono text-[11px] text-neutral-500">
            ID: {initialOrder.id}
          </p>
        </div>

        <div className="flex items-center gap-1.5 rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-medium text-neutral-700">
          <Clock className="h-3.5 w-3.5 text-orange-600" />
          <span>
            {status === "DELIVERED"
              ? "Delivered"
              : status === "CANCELLED"
                ? "Cancelled"
                : `${etaMins} min ETA`}
          </span>
        </div>
      </div>

      {status === "CANCELLED" ? (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700">
          <XCircle className="h-4 w-4 shrink-0" />
          <span>This order has been cancelled.</span>
        </div>
      ) : (
        <div className="mt-4">
          <div className="grid grid-cols-5 gap-1">
            {STEPS.map((step, idx) => {
              const Icon = step.icon;
              const active = idx <= currentStepIndex;
              const current = idx === currentStepIndex;
              return (
                <div key={step.key} className="flex flex-col items-center">
                  <div
                    className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                      active
                        ? "border-orange-600 bg-orange-600 text-white"
                        : "border-neutral-200 bg-neutral-50 text-neutral-400"
                    } ${current ? "ring-4 ring-orange-100" : ""}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span
                    className={`mt-1.5 text-center text-[10px] font-medium ${
                      active ? "text-neutral-900" : "text-neutral-400"
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
            <div
              className="h-full rounded-full bg-orange-600 transition-all duration-500"
              style={{
                width: `${Math.max(
                  10,
                  ((currentStepIndex + 1) / STEPS.length) * 100
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {error && (
        <p className="mt-2 text-xs text-red-600">{error}</p>
      )}

      {!isTerminal && (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            disabled={cancelling}
            onClick={handleCancel}
            className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
          >
            {cancelling ? "Cancelling..." : "Cancel Order"}
          </button>
        </div>
      )}
    </div>
  );
}
