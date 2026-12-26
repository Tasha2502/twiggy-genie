import "dotenv/config";
import express from "express";
import cors from "cors";
import { authRouter, profileRouter } from "./routes/auth.js";
import { evalRouter } from "./routes/eval.js";
import { restaurantsRouter } from "./routes/restaurants.js";
import { cartRouter } from "./routes/cart.js";
import { ordersRouter } from "./routes/orders.js";
import { groupRouter } from "./routes/group.js";
import { mcpRouter } from "./mcp/router.js";
import { chatRouter } from "./routes/chat.js";

export const app = express();
const port = Number(process.env.PORT ?? 4000);

app.use(cors({ origin: process.env.CORS_ORIGIN ?? "http://localhost:3000" }));
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "twiggy-genie-server" });
});

app.use("/api/auth", authRouter);
app.use("/api/profile", profileRouter);
app.use("/api/eval", evalRouter);
app.use("/api/restaurants", restaurantsRouter);
app.use("/api/cart", cartRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/group-orders", groupRouter);
app.use("/mcp", mcpRouter);
app.use("/api/chat", chatRouter);

if (process.env.NODE_ENV !== "test") {
  app.listen(port, () => {
    console.log(`Twiggy Genie server listening on http://localhost:${port}`);
  });
}
