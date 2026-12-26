"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  Minus,
  Plus,
  ShoppingBag,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import {
  clearCart,
  createGroupOrder,
  placeOrder,
  previewOrder,
  removeCartItem,
  updateCartItem,
  type CartState,
  type OrderPreview,
  type OrderRecord,
  type OrderStatus,
} from "@/lib/api";
import { OrderTrackerCard } from "./OrderTrackerCard";

interface CartOrderPanelProps {
  token: string | null;
  cart: CartState | null;
  activeOrder: OrderRecord | null;
  loadingCart: boolean;
  onCartUpdated: (cart: CartState) => void;
  onOrderPlaced: (order: OrderRecord) => void;
  onOrderStatusChange: (status: OrderStatus, etaMins: number, orderId: string) => void;
  onOpenAuth: () => void;
}

export function CartOrderPanel({
  token,
  cart,
  activeOrder,
  loadingCart,
  onCartUpdated,
  onOrderPlaced,
  onOrderStatusChange,
  onOpenAuth,
}: CartOrderPanelProps) {
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [highValueConfirmed, setHighValueConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [groupShareUrl, setGroupShareUrl] = useState<string | null>(null);
  const [copiedGroup, setCopiedGroup] = useState(false);

  const handleQty = async (itemId: string, nextQty: number) => {
    if (!token) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const next =
        nextQty <= 0
          ? await removeCartItem(token, itemId)
          : await updateCartItem(token, itemId, nextQty);
      onCartUpdated(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update cart");
    } finally {
      setBusy(false);
    }
  };

  const handleClear = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const next = await clearCart(token);
      onCartUpdated(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear cart");
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    if (!token) return;
    setBusy(true);
    setError(null);
    setHighValueConfirmed(false);
    try {
      const res = await previewOrder(token);
      setPreview(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to preview order");
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!token || !preview) return;
    if (preview.requires_extra_confirmation && !highValueConfirmed) {
      setError("Please confirm the high-value order (> ₹2,000) checkbox first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await placeOrder(
        token,
        preview.confirmation_id,
        preview.requires_extra_confirmation ? highValueConfirmed : undefined
      );
      setPreview(null);
      onCartUpdated({
        cartId: null,
        restaurant: null,
        items: [],
        totalAmount: 0,
        itemCount: 0,
        requires_extra_confirmation: false,
      });
      onOrderPlaced(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to place order");
    } finally {
      setBusy(false);
    }
  };

  const handleCreateGroupOrder = async () => {
    if (!token || !cart?.restaurant?.id) return;
    setBusy(true);
    setError(null);
    try {
      const res = await createGroupOrder(token, cart.restaurant.id);
      setGroupShareUrl(res.shareUrl);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to create group order"
      );
    } finally {
      setBusy(false);
    }
  };

  const copyGroupLink = async () => {
    if (!groupShareUrl) return;
    const full = `${window.location.origin}${groupShareUrl}`;
    await navigator.clipboard.writeText(full);
    setCopiedGroup(true);
    setTimeout(() => setCopiedGroup(false), 1800);
  };

  return (
    <aside className="flex flex-col gap-4">
      {activeOrder && token && (
        <OrderTrackerCard
          token={token}
          initialOrder={activeOrder}
          onStatusChange={onOrderStatusChange}
        />
      )}

      <div className="flex flex-col rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-orange-600" />
            <h2 className="text-sm font-semibold text-neutral-900">
              Live Cart
            </h2>
          </div>
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleClear}
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 hover:text-red-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {error && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!token ? (
          <div className="py-10 text-center">
            <p className="text-xs text-neutral-500">
              Sign in to manage your cart and place orders.
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="mt-3 rounded-xl bg-orange-600 px-4 py-2 text-xs font-semibold text-white hover:bg-orange-700"
            >
              Sign In / Sign Up
            </button>
          </div>
        ) : loadingCart ? (
          <div className="py-10 text-center text-xs text-neutral-500">
            Loading cart...
          </div>
        ) : !cart || cart.items.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-neutral-700">
              Your cart is empty
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Ask Genie on the left to search menus and add dishes.
            </p>
          </div>
        ) : (
          <>
            {cart.restaurant && (
              <div className="mt-3 flex items-center justify-between rounded-xl bg-neutral-50 px-3 py-2">
                <div>
                  <p className="text-xs font-semibold text-neutral-900">
                    {cart.restaurant.name}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    {cart.restaurant.city}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCreateGroupOrder}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100"
                >
                  <Users className="h-3.5 w-3.5 text-orange-600" />
                  Group Order
                </button>
              </div>
            )}

            {groupShareUrl && (
              <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-xs">
                <Link
                  href={groupShareUrl}
                  className="truncate font-medium text-orange-800 underline"
                >
                  {groupShareUrl}
                </Link>
                <button
                  type="button"
                  onClick={copyGroupLink}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-medium text-neutral-700 border border-orange-200"
                >
                  {copiedGroup ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      Copy
                    </>
                  )}
                </button>
              </div>
            )}

            <ul className="mt-3 divide-y divide-neutral-100">
              {cart.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-neutral-900">
                      {item.name}
                    </p>
                    <p className="text-xs text-neutral-500">
                      ₹{item.price} · {item.dietType}
                      {item.isJainFriendly ? " · Jain" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded-lg border border-neutral-200">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQty(item.id, item.quantity - 1)}
                        className="p-1 text-neutral-600 hover:bg-neutral-100"
                        aria-label="Decrease quantity"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="px-2 text-xs font-semibold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleQty(item.id, item.quantity + 1)}
                        className="p-1 text-neutral-600 hover:bg-neutral-100"
                        aria-label="Increase quantity"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="w-14 text-right text-xs font-semibold text-neutral-900">
                      ₹{item.lineTotal}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-3 border-t border-neutral-100 pt-3">
              <div className="flex items-center justify-between text-sm font-semibold text-neutral-900">
                <span>Total ({cart.itemCount} items)</span>
                <span>₹{cart.totalAmount}</span>
              </div>

              {!preview ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePreview}
                  className="mt-3 w-full rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:opacity-50"
                >
                  {busy ? "Generating Preview..." : "Preview & Place Order"}
                </button>
              ) : (
                <div className="mt-3 space-y-3 rounded-xl border border-orange-200 bg-orange-50/70 p-3">
                  <div className="flex items-center justify-between text-xs font-medium text-neutral-800">
                    <span>Estimated Delivery</span>
                    <span>{preview.etaMins} mins</span>
                  </div>

                  {preview.requires_extra_confirmation && (
                    <label className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                      <input
                        type="checkbox"
                        checked={highValueConfirmed}
                        onChange={(e) =>
                          setHighValueConfirmed(e.target.checked)
                        }
                        className="mt-0.5"
                      />
                      <span>
                        High-value order (₹{preview.totalAmount} &gt; ₹2,000).
                        Check to confirm placement.
                      </span>
                    </label>
                  )}

                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPreview(null)}
                      className="flex-1 rounded-xl border border-neutral-200 bg-white py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handlePlaceOrder}
                      className="flex-1 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {busy ? "Placing..." : "Confirm & Place Order"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
