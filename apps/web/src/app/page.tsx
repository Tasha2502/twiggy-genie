"use client";

import { useCallback, useEffect, useState } from "react";
import { KeyRound, LogOut, MapPin, ShieldCheck, Sparkles, User } from "lucide-react";
import {
  fetchCart,
  fetchProfile,
  type CartState,
  type OrderRecord,
  type OrderStatus,
  type UserProfile,
} from "@/lib/api";
import { AuthProfileModal } from "@/components/AuthProfileModal";
import { GenieChat, type ChatTimelineMessage } from "@/components/GenieChat";
import { CartOrderPanel } from "@/components/CartOrderPanel";

const TOKEN_STORAGE_KEY = "twiggy_genie_token";

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<CartState | null>(null);
  const [activeOrder, setActiveOrder] = useState<OrderRecord | null>(null);
  const [messages, setMessages] = useState<ChatTimelineMessage[]>([]);
  const [loadingAuth, setLoadingAuth] = useState(true);
  const [loadingCart, setLoadingCart] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const syncCart = useCallback(async (authToken: string) => {
    setLoadingCart(true);
    try {
      const nextCart = await fetchCart(authToken);
      setCart(nextCart);
    } catch {
      // Ignore transient cart errors
    } finally {
      setLoadingCart(false);
    }
  }, []);

  useEffect(() => {
    const saved =
      typeof window !== "undefined"
        ? window.localStorage.getItem(TOKEN_STORAGE_KEY)
        : null;
    if (!saved) {
      setLoadingAuth(false);
      return;
    }

    fetchProfile(saved)
      .then((res) => {
        setToken(saved);
        setUser(res.user);
        return syncCart(saved);
      })
      .catch(() => {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      })
      .finally(() => {
        setLoadingAuth(false);
      });
  }, [syncCart]);

  const handleAuthenticated = (nextToken: string, nextUser: UserProfile) => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, nextToken);
    setToken(nextToken);
    setUser(nextUser);
    void syncCart(nextToken);
  };

  const handleLogout = () => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setCart(null);
    setActiveOrder(null);
    setMessages([]);
  };

  const handleOrderStatusChange = useCallback(
    (status: OrderStatus, etaMins: number, orderId: string) => {
      const label =
        status === "DELIVERED"
          ? `Order ${orderId} has been DELIVERED!`
          : status === "CANCELLED"
            ? `Order ${orderId} was CANCELLED.`
            : `Live Update (${orderId}): ${status.replaceAll("_", " ")} · ${etaMins} min ETA`;

      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "status_event",
          content: label,
        },
      ]);
    },
    []
  );

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-600 text-white shadow-xs">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-neutral-900">
                Twiggy Genie
              </h1>
              <p className="text-[11px] text-neutral-500">
                Safe AI Food Ordering · MCP
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {loadingAuth ? (
              <span className="text-xs text-neutral-400">Loading...</span>
            ) : user ? (
              <>
                <div className="hidden items-center gap-2 rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1 text-xs text-neutral-700 md:flex">
                  <MapPin className="h-3.5 w-3.5 text-orange-600" />
                  <span className="font-medium">{user.city}</span>
                  <span className="text-neutral-300">|</span>
                  <span className="uppercase text-emerald-700 font-semibold">
                    {user.diet}
                  </span>
                  {user.allergens.length > 0 && (
                    <>
                      <span className="text-neutral-300">|</span>
                      <span className="inline-flex items-center gap-1 text-red-600">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        No {user.allergens.join(", ")}
                      </span>
                    </>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                >
                  <KeyRound className="h-3.5 w-3.5 text-orange-600" />
                  <span className="hidden sm:inline">Profile &amp; MCP Token</span>
                  <span className="sm:hidden">Profile</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 rounded-xl border border-neutral-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-600 hover:bg-neutral-50"
                  title="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-orange-700"
              >
                <User className="h-3.5 w-3.5" />
                Sign In / Sign Up
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-7xl gap-4 p-4 lg:grid-cols-12">
        <div className="lg:col-span-7 xl:col-span-8">
          <GenieChat
            token={token}
            messages={messages}
            setMessages={setMessages}
            onOpenAuth={() => setAuthModalOpen(true)}
            onSyncCartAndOrder={() => {
              if (token) void syncCart(token);
            }}
          />
        </div>

        <div className="lg:col-span-5 xl:col-span-4">
          <CartOrderPanel
            token={token}
            cart={cart}
            activeOrder={activeOrder}
            loadingCart={loadingCart}
            onCartUpdated={setCart}
            onOrderPlaced={(order) => {
              setActiveOrder(order);
              handleOrderStatusChange(order.status, order.etaMins, order.id);
            }}
            onOrderStatusChange={handleOrderStatusChange}
            onOpenAuth={() => setAuthModalOpen(true)}
          />
        </div>
      </main>

      <AuthProfileModal
        isOpen={authModalOpen}
        token={token}
        user={user}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
        onProfileUpdated={(updated) => setUser(updated)}
      />
    </div>
  );
}
