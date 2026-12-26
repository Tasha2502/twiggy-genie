import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

async function main() {
  const datasetDir =
    process.env.DATASET_DIR || "/Users/tanishasingh/Downloads/twiggy_genie_v1";

  const restaurantsPath = path.join(datasetDir, "restaurants.json");
  const dishesPath = path.join(datasetDir, "dishes.json");

  const restaurantsRaw: RawRestaurant[] = JSON.parse(
    fs.readFileSync(restaurantsPath, "utf8")
  );
  const dishesRaw: RawDish[] = JSON.parse(fs.readFileSync(dishesPath, "utf8"));

  console.log(
    `Loaded ${restaurantsRaw.length} restaurants and ${dishesRaw.length} dishes from ${datasetDir}`
  );

  // Idempotent upsert for restaurants in batches
  const BATCH_SIZE = 50;
  for (let i = 0; i < restaurantsRaw.length; i += BATCH_SIZE) {
    const chunk = restaurantsRaw.slice(i, i + BATCH_SIZE);
    await prisma.$transaction(
      chunk.map((r) =>
        prisma.restaurant.upsert({
          where: { id: r.id },
          update: {
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.description,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating,
            openHours: r.open_hours,
            isOpen: r.is_open,
            priceBand: r.price_band,
          },
          create: {
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            description: r.description,
            lat: r.lat,
            lng: r.lng,
            rating: r.rating,
            openHours: r.open_hours,
            isOpen: r.is_open,
            priceBand: r.price_band,
            prepBaseMins: 15,
          },
        })
      )
    );
  }

  // Idempotent upsert for dishes in batches
  const DISH_BATCH_SIZE = 250;
  for (let i = 0; i < dishesRaw.length; i += DISH_BATCH_SIZE) {
    const chunk = dishesRaw.slice(i, i + DISH_BATCH_SIZE);
    await prisma.$transaction(
      chunk.map((d) =>
        prisma.dish.upsert({
          where: { id: d.id },
          update: {
            restaurantId: d.restaurant_id,
            name: d.name,
            dietType: d.veg_type,
            isJainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepTimeMins: d.prep_minutes,
            rating: d.rating,
          },
          create: {
            id: d.id,
            restaurantId: d.restaurant_id,
            name: d.name,
            dietType: d.veg_type,
            isJainFriendly: d.jain_friendly,
            spiceLevel: d.spice_level,
            allergens: d.allergens,
            price: d.price,
            prepTimeMins: d.prep_minutes,
            rating: d.rating,
            available: true,
          },
        })
      )
    );
  }

  // Seed default demo user idempotently
  const demoPasswordHash = crypto
    .createHash("sha256")
    .update("twiggy-demo-password")
    .digest("hex");

  await prisma.user.upsert({
    where: { email: "demo@twiggygenie.local" },
    update: {},
    create: {
      email: "demo@twiggygenie.local",
      passwordHash: demoPasswordHash,
      name: "Demo User",
      address: "100 Feet Road, Indiranagar",
      city: "Bengaluru",
      diet: "veg",
      allergens: ["peanut"],
      defaultBudget: 500,
      apiToken: "twiggy_demo_token_local",
    },
  });

  const [restaurantCount, dishCount, userCount] = await Promise.all([
    prisma.restaurant.count(),
    prisma.dish.count(),
    prisma.user.count(),
  ]);

  console.log(
    `Seed complete -> Restaurants: ${restaurantCount}, Dishes: ${dishCount}, Users: ${userCount}`
  );
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
