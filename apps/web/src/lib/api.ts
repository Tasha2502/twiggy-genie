import type { DietType } from "@twiggy/shared";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export const MCP_BASE_URL =
  process.env.NEXT_PUBLIC_MCP_URL ?? "http://localhost:4000/mcp";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
  apiToken: string;
  createdAt: string;
}

export interface CartItem {
  id: string;
  dishId: string;
  name: string;
  price: number;
  quantity: number;
  lineTotal: number;
  dietType: string;
  isJainFriendly: boolean;
  allergens: string[];
}

export interface CartState {
  cartId: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    isOpen: boolean;
  } | null;
  items: CartItem[];
  totalAmount: number;
  itemCount: number;
  requires_extra_confirmation: boolean;
}

export interface OrderPreview {
  confirmation_id: string;
  restaurantId: string;
  restaurantName: string;
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
  }>;
  totalAmount: number;
  etaMins: number;
  requires_extra_confirmation: boolean;
  cartHash: string;
  expiresAt: string;
}

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface OrderRecord {
  id: string;
  userId: string;
  restaurantId: string;
  status: OrderStatus;
  totalAmount: number;
  etaMins: number;
  confirmationId: string;
  createdAt: string;
  updatedAt: string;
  restaurant?: {
    id: string;
    name: string;
    city: string;
  };
  items: Array<{
    id: string;
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
  }>;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  etaMins: number;
}

export interface MenuDish {
  id: string;
  restaurantId: string;
  name: string;
  rawName: string;
  dietType: string;
  isJainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepTimeMins: number;
  rating: number;
  available: boolean;
  etaMins: number;
}

export function stripUntrustedTags(text: string): string {
  return text.replace(/<\/?untrusted_data>/g, "").trim();
}

async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      (data as { error?: string }).error ?? `Request failed (${res.status})`;
    throw new Error(message);
  }
  return data as T;
}

export async function signup(payload: {
  email: string;
  password: string;
  name: string;
  address: string;
  city: string;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
}) {
  return apiFetch<{ token: string; user: UserProfile }>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function login(payload: { email: string; password: string }) {
  return apiFetch<{ token: string; user: UserProfile }>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchProfile(token: string) {
  return apiFetch<{ user: UserProfile }>("/api/profile", {}, token);
}

export async function updateProfile(
  token: string,
  payload: Partial<
    Pick<
      UserProfile,
      "name" | "address" | "city" | "diet" | "allergens" | "defaultBudget"
    >
  >
) {
  return apiFetch<{ user: UserProfile }>(
    "/api/profile",
    {
      method: "PATCH",
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function fetchRestaurants(params?: {
  city?: string;
  q?: string;
}) {
  const qs = new URLSearchParams();
  if (params?.city) qs.set("city", params.city);
  if (params?.q) qs.set("q", params.q);
  const query = qs.toString() ? `?${qs.toString()}` : "";
  return apiFetch<{ restaurants: RestaurantSummary[]; count: number }>(
    `/api/restaurants${query}`
  );
}

export async function fetchRestaurantMenu(restaurantId: string) {
  return apiFetch<{ restaurant: RestaurantSummary; dishes: MenuDish[] }>(
    `/api/restaurants/${restaurantId}/menu`
  );
}

export async function fetchCart(token: string) {
  return apiFetch<CartState>("/api/cart", {}, token);
}

export async function updateCartItem(
  token: string,
  itemId: string,
  quantity: number
) {
  return apiFetch<CartState>(
    `/api/cart/items/${itemId}`,
    { method: "PATCH", body: JSON.stringify({ quantity }) },
    token
  );
}

export async function removeCartItem(token: string, itemId: string) {
  return apiFetch<CartState>(
    `/api/cart/items/${itemId}`,
    { method: "DELETE" },
    token
  );
}

export async function clearCart(token: string) {
  return apiFetch<CartState>("/api/cart", { method: "DELETE" }, token);
}

export async function previewOrder(token: string) {
  return apiFetch<OrderPreview>(
    "/api/orders/preview",
    { method: "POST" },
    token
  );
}

export async function placeOrder(
  token: string,
  confirmationId: string,
  confirmHighValue?: boolean
) {
  return apiFetch<{ order: OrderRecord }>(
    "/api/orders",
    {
      method: "POST",
      body: JSON.stringify({
        confirmation_id: confirmationId,
        confirm_high_value: confirmHighValue,
      }),
    },
    token
  );
}

export async function cancelOrder(token: string, orderId: string) {
  return apiFetch<{ order: OrderRecord }>(
    `/api/orders/${orderId}/cancel`,
    { method: "POST" },
    token
  );
}

export async function createGroupOrder(token: string, restaurantId: string) {
  return apiFetch<{
    groupOrder: { id: string; shareCode: string; restaurantId: string };
    shareUrl: string;
  }>(
    "/api/group-orders",
    { method: "POST", body: JSON.stringify({ restaurantId }) },
    token
  );
}

export async function fetchGroupOrder(shareCode: string) {
  return apiFetch<{
    groupOrder: {
      id: string;
      shareCode: string;
      restaurantId: string;
      status: string;
      restaurant: RestaurantSummary;
      items: Array<{
        id: string;
        participantName: string;
        quantity: number;
        dish: { id: string; name: string; price: number; dietType: string };
      }>;
    };
    totalAmount: number;
  }>(`/api/group-orders/${shareCode}`);
}

export async function addGroupOrderItem(
  shareCode: string,
  payload: { participantName: string; dishId: string; quantity: number }
) {
  return apiFetch(`/api/group-orders/${shareCode}/items`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export interface ChatStreamEvent {
  type: "text_delta" | "tool_call" | "tool_result" | "done" | "error";
  delta?: string;
  text?: string;
  message?: string;
  tool_name?: string;
  args?: Record<string, unknown>;
  result?: unknown;
  guardrail_blocked?: boolean;
}

export async function streamChat(params: {
  token: string;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  onEvent: (event: ChatStreamEvent) => void;
}): Promise<void> {
  const res = await fetch(`${API_BASE_URL}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.token}`,
    },
    body: JSON.stringify({ messages: params.messages }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      (err as { error?: string }).error ?? `Chat request failed (${res.status})`
    );
  }

  const reader = res.body?.getReader();
  if (!reader) {
    throw new Error("Streaming response body unavailable");
  }

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split("\n\n");
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      const dataLine = frame
        .split("\n")
        .find((line) => line.startsWith("data: "));
      if (!dataLine) continue;
      const jsonStr = dataLine.slice("data: ".length).trim();
      if (!jsonStr) continue;
      try {
        const parsed = JSON.parse(jsonStr) as ChatStreamEvent;
        params.onEvent(parsed);
      } catch {
        // Ignore malformed frame
      }
    }
  }
}
