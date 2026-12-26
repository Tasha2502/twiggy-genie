import { Router } from "express";
import { DietTypeSchema } from "@twiggy/shared";
import { resolveUserFromBearerHeader } from "../middleware/auth.js";
import {
  getRestaurantMenu,
  HttpError,
  listRestaurants,
} from "../services/commerce.js";

export const restaurantsRouter = Router();

restaurantsRouter.get("/", async (req, res) => {
  try {
    const user = await resolveUserFromBearerHeader(req.headers.authorization);
    const {
      city,
      cuisine,
      diet,
      veg,
      max_price,
      min_rating,
      max_eta,
      q,
    } = req.query;

    const parsedDiet =
      typeof diet === "string" ? DietTypeSchema.safeParse(diet) : null;

    const restaurants = await listRestaurants({
      city: typeof city === "string" ? city : undefined,
      cuisine: typeof cuisine === "string" ? cuisine : undefined,
      diet: parsedDiet?.success ? parsedDiet.data : undefined,
      veg: veg === "true" || veg === "1",
      maxPrice:
        typeof max_price === "string" && !Number.isNaN(Number(max_price))
          ? Number(max_price)
          : undefined,
      minRating:
        typeof min_rating === "string" && !Number.isNaN(Number(min_rating))
          ? Number(min_rating)
          : undefined,
      maxEta:
        typeof max_eta === "string" && !Number.isNaN(Number(max_eta))
          ? Number(max_eta)
          : undefined,
      q: typeof q === "string" ? q : undefined,
      userCity: user?.city,
    });

    res.json({ restaurants, count: restaurants.length });
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to list restaurants" });
  }
});

restaurantsRouter.get("/:id/menu", async (req, res) => {
  try {
    const user = await resolveUserFromBearerHeader(req.headers.authorization);
    const menu = await getRestaurantMenu(
      req.params.id,
      user
        ? { city: user.city, diet: user.diet, allergens: user.allergens }
        : undefined
    );
    res.json(menu);
  } catch (err) {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message, ...err.details });
      return;
    }
    res.status(500).json({ error: "Failed to load restaurant menu" });
  }
});
