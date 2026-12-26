"use client";

import { useState } from "react";
import { Check, Copy, KeyRound, ShieldAlert, User, X } from "lucide-react";
import type { DietType } from "@twiggy/shared";
import {
  login,
  MCP_BASE_URL,
  signup,
  updateProfile,
  type UserProfile,
} from "@/lib/api";

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const DIETS: Array<{ value: DietType; label: string }> = [
  { value: "veg", label: "Veg" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-Veg" },
];
const ALLERGEN_OPTIONS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "shellfish",
  "soy",
  "egg",
];

interface AuthProfileModalProps {
  isOpen: boolean;
  token: string | null;
  user: UserProfile | null;
  onClose: () => void;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onProfileUpdated: (user: UserProfile) => void;
}

export function AuthProfileModal({
  isOpen,
  token,
  user,
  onClose,
  onAuthenticated,
  onProfileUpdated,
}: AuthProfileModalProps) {
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState(user?.name ?? "");
  const [address, setAddress] = useState(
    user?.address ?? "100 Feet Road, Indiranagar"
  );
  const [city, setCity] = useState(user?.city ?? "Bengaluru");
  const [diet, setDiet] = useState<DietType>(user?.diet ?? "veg");
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [defaultBudget, setDefaultBudget] = useState<number>(
    user?.defaultBudget ?? 500
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<"token" | "snippet" | null>(null);

  if (!isOpen) return null;

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        authMode === "login"
          ? await login({ email, password })
          : await signup({
              email,
              password,
              name: name || "Twiggy User",
              address: address || "100 Feet Road, Indiranagar",
              city,
              diet,
              allergens,
              defaultBudget,
            });
      onAuthenticated(res.token, res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setSavedMsg(null);
    setLoading(true);
    try {
      const res = await updateProfile(token, {
        name,
        address,
        city,
        diet,
        allergens,
        defaultBudget,
      });
      onProfileUpdated(res.user);
      setSavedMsg("Profile saved");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setLoading(false);
    }
  };

  const bearerToken = token ?? user?.apiToken ?? "";
  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: MCP_BASE_URL,
          headers: {
            Authorization: `Bearer ${bearerToken}`,
          },
        },
      },
    },
    null,
    2
  );

  const copyText = async (value: string, kind: "token" | "snippet") => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(kind);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-neutral-100 pb-4">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-100 text-orange-600">
              <User className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-neutral-900">
                {user ? "Profile & MCP Access" : "Sign in to Twiggy Genie"}
              </h2>
              <p className="text-xs text-neutral-500">
                {user
                  ? user.email
                  : "Your diet, allergens, and cart are strictly isolated per account."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {savedMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
            <Check className="h-4 w-4 shrink-0" />
            <span>{savedMsg}</span>
          </div>
        )}

        {!user ? (
          <form onSubmit={handleAuthSubmit} className="mt-4 space-y-4">
            <div className="grid grid-cols-2 rounded-xl bg-neutral-100 p-1 text-sm font-medium">
              <button
                type="button"
                onClick={() => setAuthMode("login")}
                className={`rounded-lg py-1.5 transition ${
                  authMode === "login"
                    ? "bg-white text-neutral-900 shadow-xs"
                    : "text-neutral-600"
                }`}
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode("signup")}
                className={`rounded-lg py-1.5 transition ${
                  authMode === "signup"
                    ? "bg-white text-neutral-900 shadow-xs"
                    : "text-neutral-600"
                }`}
              >
                Sign Up
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-neutral-700">
                Email
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                />
              </label>
              <label className="block text-xs font-medium text-neutral-700">
                Password
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                />
              </label>
            </div>

            {authMode === "signup" && (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-neutral-700">
                    Name
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Aarav"
                      className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                    />
                  </label>
                  <label className="block text-xs font-medium text-neutral-700">
                    City
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-500"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-neutral-700">
                    Diet
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as DietType)}
                      className="mt-1 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-500"
                    >
                      {DIETS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-xs font-medium text-neutral-700">
                    Default Budget (₹)
                    <input
                      type="number"
                      min={50}
                      value={defaultBudget}
                      onChange={(e) => setDefaultBudget(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                    />
                  </label>
                </div>

                <label className="block text-xs font-medium text-neutral-700">
                  Address
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                  />
                </label>

                <div>
                  <span className="block text-xs font-medium text-neutral-700">
                    Allergens (hard-blocked by guardrail engine)
                  </span>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {ALLERGEN_OPTIONS.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                            active
                              ? "border-red-300 bg-red-50 text-red-700"
                              : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                          }`}
                        >
                          {a}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-orange-600 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:opacity-50"
            >
              {loading
                ? "Please wait..."
                : authMode === "login"
                  ? "Log In"
                  : "Create Account"}
            </button>
          </form>
        ) : (
          <div className="mt-4 space-y-6">
            <form onSubmit={handleProfileSave} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-neutral-700">
                  Name
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                  />
                </label>
                <label className="block text-xs font-medium text-neutral-700">
                  City
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-500"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-neutral-700">
                  Diet
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="mt-1 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm outline-none focus:border-orange-500"
                  >
                    {DIETS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-medium text-neutral-700">
                  Default Budget (₹)
                  <input
                    type="number"
                    min={50}
                    value={defaultBudget}
                    onChange={(e) => setDefaultBudget(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                  />
                </label>
              </div>

              <label className="block text-xs font-medium text-neutral-700">
                Delivery Address
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-orange-500"
                />
              </label>

              <div>
                <span className="block text-xs font-medium text-neutral-700">
                  Allergens
                </span>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {ALLERGEN_OPTIONS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                          active
                            ? "border-red-300 bg-red-50 text-red-700"
                            : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                        }`}
                      >
                        {a}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-orange-600 py-2 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:opacity-50"
              >
                {loading ? "Saving..." : "Save Profile"}
              </button>
            </form>

            <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-neutral-800">
                  <KeyRound className="h-4 w-4 text-orange-600" />
                  <span>Personal MCP Bearer Token</span>
                </div>
                <button
                  type="button"
                  onClick={() => copyText(bearerToken, "token")}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                >
                  {copiedKey === "token" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Token
                    </>
                  )}
                </button>
              </div>
              <p className="mt-2 truncate rounded-lg bg-white px-2.5 py-1.5 font-mono text-xs text-neutral-600 border border-neutral-200">
                {bearerToken}
              </p>

              <div className="mt-3 flex items-center justify-between">
                <span className="text-xs font-medium text-neutral-700">
                  Claude Desktop / Cursor MCP Config
                </span>
                <button
                  type="button"
                  onClick={() => copyText(mcpConfigSnippet, "snippet")}
                  className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                >
                  {copiedKey === "snippet" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Copied Config
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Config
                    </>
                  )}
                </button>
              </div>
              <pre className="mt-1.5 overflow-x-auto rounded-lg bg-neutral-900 p-3 font-mono text-[11px] text-neutral-100">
                {mcpConfigSnippet}
              </pre>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
