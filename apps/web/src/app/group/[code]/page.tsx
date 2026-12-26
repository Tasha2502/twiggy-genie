"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Plus, ShieldAlert, Users, Utensils } from "lucide-react";
import {
  addGroupOrderItem,
  fetchGroupOrder,
  fetchRestaurantMenu,
  stripUntrustedTags,
  type MenuDish,
  type RestaurantSummary,
} from "@/lib/api";

interface GroupItem {
  id: string;
  participantName: string;
  quantity: number;
  dish: { id: string; name: string; price: number; dietType: string };
}

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const shareCode = String(params.code ?? "").toUpperCase();

  const [participantName, setParticipantName] = useState("");
  const [restaurant, setRestaurant] = useState<RestaurantSummary | null>(null);
  const [dishes, setDishes] = useState<MenuDish[]>([]);
  const [items, setItems] = useState<GroupItem[]>([]);
  const [totalAmount, setTotalAmount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadGroup = useCallback(async () => {
    try {
      const data = await fetchGroupOrder(shareCode);
      setRestaurant(data.groupOrder.restaurant);
      setItems(data.groupOrder.items);
      setTotalAmount(data.totalAmount);

      const menu = await fetchRestaurantMenu(data.groupOrder.restaurantId);
      setDishes(menu.dishes);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load group order"
      );
    } finally {
      setLoading(false);
    }
  }, [shareCode]);

  useEffect(() => {
    if (shareCode) {
      void loadGroup();
    }
  }, [shareCode, loadGroup]);

  const handleAddDish = async (dishId: string) => {
    const trimmedName = participantName.trim();
    if (!trimmedName) {
      setError("Enter your name first before adding items.");
      return;
    }

    setError(null);
    setAddingDishId(dishId);
    try {
      await addGroupOrderItem(shareCode, {
        participantName: trimmedName,
        dishId,
        quantity: 1,
      });
      await loadGroup();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add item");
    } finally {
      setAddingDishId(null);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="border-b border-neutral-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-xl border border-neutral-200 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </Link>
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-orange-600" />
              <div>
                <h1 className="text-sm font-bold text-neutral-900">
                  Group Order · {shareCode}
                </h1>
                {restaurant && (
                  <p className="text-xs text-neutral-500">
                    {restaurant.name} ({restaurant.city})
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800">
            Group Total: ₹{totalAmount}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl p-4">
        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500">
            Loading group order...
          </div>
        ) : !restaurant ? (
          <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center text-sm text-neutral-500">
            Group order not found.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-12">
            <section className="space-y-3 lg:col-span-8">
              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <label className="block text-xs font-semibold text-neutral-700">
                  Your Name (shown to friends in this group order)
                  <input
                    type="text"
                    value={participantName}
                    onChange={(e) => setParticipantName(e.target.value)}
                    placeholder="e.g., Tanisha"
                    className="mt-1.5 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                  />
                </label>
              </div>

              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Utensils className="h-4 w-4 text-orange-600" />
                  <h2 className="text-sm font-semibold text-neutral-900">
                    {restaurant.name} Menu
                  </h2>
                </div>
                <div className="divide-y divide-neutral-100">
                  {dishes.map((dish) => (
                    <div
                      key={dish.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-neutral-900">
                          {stripUntrustedTags(dish.name)}
                        </p>
                        <p className="text-xs text-neutral-500">
                          ₹{dish.price} · {dish.dietType}
                          {dish.isJainFriendly ? " · Jain" : ""} · Spice{" "}
                          {dish.spiceLevel}/5
                          {dish.allergens.length > 0
                            ? ` · Allergens: ${dish.allergens.join(", ")}`
                            : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={addingDishId === dish.id}
                        onClick={() => handleAddDish(dish.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {addingDishId === dish.id ? "Adding..." : "Add"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            <aside className="lg:col-span-4">
              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <h2 className="border-b border-neutral-100 pb-2 text-sm font-semibold text-neutral-900">
                  Shared Basket ({items.length} items)
                </h2>
                {items.length === 0 ? (
                  <p className="py-8 text-center text-xs text-neutral-500">
                    No items added yet. Enter your name and add a dish!
                  </p>
                ) : (
                  <ul className="mt-2 divide-y divide-neutral-100">
                    {items.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between py-2 text-xs"
                      >
                        <div>
                          <p className="font-medium text-neutral-900">
                            {item.quantity}x {item.dish.name}
                          </p>
                          <p className="text-neutral-500">
                            Added by {item.participantName}
                          </p>
                        </div>
                        <span className="font-semibold text-neutral-900">
                          ₹{item.dish.price * item.quantity}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
