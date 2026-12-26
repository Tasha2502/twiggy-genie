import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import {
  LoginSchema,
  ProfileUpdateSchema,
  SignupSchema,
} from "@twiggy/shared";
import { prisma } from "../lib/prisma.js";
import {
  requireAuth,
  sanitizeUser,
  signUserToken,
} from "../middleware/auth.js";

export const authRouter = Router();
export const profileRouter = Router();

authRouter.post("/signup", async (req, res) => {
  const parsed = SignupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid signup payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const data = parsed.data;
  const existing = await prisma.user.findUnique({
    where: { email: data.email.toLowerCase() },
  });
  if (existing) {
    res.status(409).json({ error: "An account with this email already exists" });
    return;
  }

  const passwordHash = await bcrypt.hash(data.password, 10);
  const tempToken = `tg_${crypto.randomBytes(24).toString("hex")}`;

  const created = await prisma.user.create({
    data: {
      email: data.email.toLowerCase(),
      passwordHash,
      name: data.name,
      address: data.address,
      city: data.city,
      diet: data.diet,
      allergens: data.allergens,
      defaultBudget: data.defaultBudget,
      apiToken: tempToken,
    },
  });

  const jwtToken = signUserToken(created);
  const user = await prisma.user.update({
    where: { id: created.id },
    data: { apiToken: jwtToken },
  });

  res.status(201).json({
    token: jwtToken,
    user: sanitizeUser(user),
  });
});

authRouter.post("/login", async (req, res) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid login payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
  });

  if (!user) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const token = signUserToken(user);
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { apiToken: token },
  });

  res.json({
    token,
    user: sanitizeUser(updated),
  });
});

profileRouter.get("/", requireAuth, async (req, res) => {
  res.json({ user: sanitizeUser(req.user!) });
});

profileRouter.patch("/", requireAuth, async (req, res) => {
  const parsed = ProfileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Invalid profile update payload",
      details: parsed.error.flatten(),
    });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: req.user!.id },
    data: parsed.data,
  });

  res.json({ user: sanitizeUser(updated) });
});
