import type { NextFunction, Request, Response } from "express";
import type { User } from "@prisma/client";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";

const JWT_SECRET = process.env.JWT_SECRET ?? "twiggy-genie-local-dev-secret";

export interface AuthJwtPayload {
  sub: string;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export function signUserToken(user: { id: string; email: string }): string {
  return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, {
    expiresIn: "7d",
  });
}

export function sanitizeUser(user: User) {
  const { passwordHash: _passwordHash, ...safeUser } = user;
  return safeUser;
}

/**
 * Resolves a User from an Authorization header ("Bearer <token>").
 * Supports both signed JWTs and direct apiToken matches in the DB.
 */
export async function resolveUserFromBearerHeader(
  authHeader: string | undefined
): Promise<User | null> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return null;
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthJwtPayload;
    if (decoded?.sub) {
      const user = await prisma.user.findUnique({ where: { id: decoded.sub } });
      if (user) {
        return user;
      }
    }
  } catch {
    // Fall through to apiToken lookup for opaque/seeded tokens
  }

  return prisma.user.findUnique({ where: { apiToken: token } });
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const user = await resolveUserFromBearerHeader(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: "Unauthorized: invalid or missing bearer token" });
    return;
  }
  req.user = user;
  next();
}
