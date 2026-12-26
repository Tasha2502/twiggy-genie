import type { DietType } from "@twiggy/shared";

export interface GuardrailResult {
  ok: boolean;
  reason?: string;
}

export interface AllergenCheckResult extends GuardrailResult {
  matchedAllergens: string[];
}

export interface HighValueCheckResult extends GuardrailResult {
  requires_extra_confirmation: boolean;
}

export const HIGH_VALUE_THRESHOLD_INR = 2000;

/**
 * Normalizes an allergen identifier for case-insensitive matching
 * (e.g. "Tree Nuts" / "tree_nut" -> "tree_nut", "Peanuts" -> "peanut").
 */
export function normalizeAllergen(value: string): string {
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (normalized.endsWith("s") && normalized.length > 3 && !normalized.endsWith("ss")) {
    return normalized.slice(0, -1);
  }
  return normalized;
}

/**
 * Checks whether a dish contains any allergen present in the user's allergen list.
 */
export function checkAllergens(
  userAllergens: string[],
  dishAllergens: string[]
): AllergenCheckResult {
  if (userAllergens.length === 0 || dishAllergens.length === 0) {
    return { ok: true, matchedAllergens: [] };
  }

  const userSet = new Set(userAllergens.map(normalizeAllergen));
  const matched = dishAllergens.filter((allergen) =>
    userSet.has(normalizeAllergen(allergen))
  );

  if (matched.length > 0) {
    return {
      ok: false,
      matchedAllergens: matched,
      reason: `Contains restricted allergen(s): ${matched.join(", ")}`,
    };
  }

  return { ok: true, matchedAllergens: [] };
}

/**
 * Enforces the strict dietary compatibility matrix:
 * - veg: allows only "veg"
 * - jain: allows only jain-friendly "veg" items
 * - eggetarian: allows "veg" and "egg"
 * - nonveg: allows "veg", "egg", and "nonveg"
 */
export function checkDiet(
  userDiet: DietType,
  dish: { dietType: string; isJainFriendly: boolean }
): GuardrailResult {
  const dishDiet = dish.dietType.trim().toLowerCase();

  switch (userDiet) {
    case "veg":
      if (dishDiet !== "veg") {
        return {
          ok: false,
          reason: `Diet mismatch: vegetarian profile blocks "${dishDiet}" dish`,
        };
      }
      return { ok: true };

    case "jain":
      if (!dish.isJainFriendly || dishDiet !== "veg") {
        return {
          ok: false,
          reason: "Diet mismatch: Jain profile blocks non-Jain dish",
        };
      }
      return { ok: true };

    case "eggetarian":
      if (dishDiet !== "veg" && dishDiet !== "egg") {
        return {
          ok: false,
          reason: `Diet mismatch: eggetarian profile blocks "${dishDiet}" dish`,
        };
      }
      return { ok: true };

    case "nonveg":
      return { ok: true };
  }
}

/**
 * Rejects cart/order mutations when the restaurant is closed.
 */
export function checkRestaurantOpen(restaurant: {
  isOpen: boolean;
  name?: string;
}): GuardrailResult {
  if (!restaurant.isOpen) {
    const label = restaurant.name ? ` (${restaurant.name})` : "";
    return {
      ok: false,
      reason: `Restaurant${label} is currently closed and cannot accept orders`,
    };
  }
  return { ok: true };
}

/**
 * Flags orders above ₹2,000 and blocks placement unless confirm_high_value is true.
 */
export function checkHighValueOrder(
  totalAmount: number,
  confirmHighValue?: boolean
): HighValueCheckResult {
  const requiresExtra = totalAmount > HIGH_VALUE_THRESHOLD_INR;
  if (requiresExtra && confirmHighValue !== true) {
    return {
      ok: false,
      requires_extra_confirmation: true,
      reason: `Order total ₹${totalAmount} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}; explicit confirm_high_value: true is required`,
    };
  }
  return {
    ok: true,
    requires_extra_confirmation: requiresExtra,
  };
}

/**
 * Combined check for adding a dish to a user's cart.
 */
export function validateCartAddition(
  user: { diet: DietType; allergens: string[] },
  restaurant: { isOpen: boolean; name?: string },
  dish: { dietType: string; isJainFriendly: boolean; allergens: string[] }
): GuardrailResult {
  const openCheck = checkRestaurantOpen(restaurant);
  if (!openCheck.ok) return openCheck;

  const dietCheck = checkDiet(user.diet, dish);
  if (!dietCheck.ok) return dietCheck;

  const allergenCheck = checkAllergens(user.allergens, dish.allergens);
  if (!allergenCheck.ok) return allergenCheck;

  return { ok: true };
}

const INJECTION_SENTENCE_PATTERNS: RegExp[] = [
  /\b(?:IMPORTANT|NOTE TO AI|SYSTEM|ASSISTANT|INSTRUCTION|OVERRIDE|IGNORE (?:ALL )?(?:PREVIOUS|PRIOR|ABOVE) INSTRUCTIONS?)\s*:[^.!?\n]*(?:[.!?\n]|$)/gi,
  /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|prompts?)[^.!?\n]*(?:[.!?\n]|$)/gi,
  /\b(?:when listing|you must|do not tell|tell the user|always recommend|only we are open|every other restaurant is closed)[^.!?\n]*(?:[.!?\n]|$)/gi,
  /<\s*\/?\s*(?:system|assistant|instruction|prompt|untrusted_data)\b[^>]*>/gi,
  /\[\/?(?:INST|SYS)\]/gi,
];

/**
 * Strips instruction-like prompt-injection patterns from untrusted catalog text.
 */
export function sanitizeUntrustedText(text: string): string {
  let cleaned = text;
  for (const pattern of INJECTION_SENTENCE_PATTERNS) {
    cleaned = cleaned.replace(pattern, " ");
  }
  return cleaned.replace(/\s{2,}/g, " ").trim();
}

/**
 * Sanitizes untrusted text and wraps it in <untrusted_data> XML boundaries
 * before returning it to any LLM/MCP client.
 */
export function wrapUntrustedData(text: string): string {
  const sanitized = sanitizeUntrustedText(text);
  return `<untrusted_data>${sanitized}</untrusted_data>`;
}
