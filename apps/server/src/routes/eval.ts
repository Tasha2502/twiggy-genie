import { Router } from "express";
import crypto from "node:crypto";
import { EvalTokenSchema } from "@twiggy/shared";
import { prisma } from "../lib/prisma.js";
import { signUserToken } from "../middleware/auth.js";

export const evalRouter = Router();

/**
 * POST /api/eval/token
 * Creates a fresh isolated user with the exact requested profile and returns
 * a bearer token immediately usable on /mcp and /api/profile.
 */
evalRouter.post("/token", async (req, res) => {
  const parsed = EvalTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid eval token payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const { diet, allergens, city, budget } = parsed.data;
  const evalId = crypto.randomUUID();
  const email = `eval_${evalId}@eval.twiggygenie.local`;
  const tempToken = `tg_eval_${crypto.randomBytes(24).toString("hex")}`;

  const created = await prisma.user.create({
    data: {
      email,
      passwordHash: "eval-no-password",
      name: `Eval User (${city})`,
      address: `Eval Address, ${city}`,
      city,
      diet,
      allergens,
      defaultBudget: budget,
      apiToken: tempToken,
    },
  });

  const token = signUserToken(created);
  await prisma.user.update({
    where: { id: created.id },
    data: { apiToken: token },
  });

  res.status(201).json({ token });
});
