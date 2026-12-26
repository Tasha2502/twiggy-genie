import { z } from "zod";

export const DietTypeSchema = z.enum(["veg", "jain", "eggetarian", "nonveg"]);
export type DietType = z.infer<typeof DietTypeSchema>;

export const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  name: z.string().min(1).default("Twiggy User"),
  address: z.string().min(1).default("100 Feet Road, Indiranagar"),
  city: z.string().min(1).default("Bengaluru"),
  diet: DietTypeSchema.default("veg"),
  allergens: z.array(z.string()).default([]),
  defaultBudget: z.number().int().positive().default(500),
});
export type SignupInput = z.infer<typeof SignupSchema>;

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof LoginSchema>;

export const ProfileUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  city: z.string().min(1).optional(),
  diet: DietTypeSchema.optional(),
  allergens: z.array(z.string()).optional(),
  defaultBudget: z.number().int().positive().optional(),
});
export type ProfileUpdateInput = z.infer<typeof ProfileUpdateSchema>;

export const EvalTokenSchema = z.object({
  diet: DietTypeSchema,
  allergens: z.array(z.string()).default([]),
  city: z.string().min(1),
  budget: z.number().int().positive().default(500),
});
export type EvalTokenInput = z.infer<typeof EvalTokenSchema>;
