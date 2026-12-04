import "dotenv/config"; // loads .env locally (in production the variables come from the host)
import express from "express";
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { connectDB } from "./db.js";
import Ticket from "./models/Ticket.js";
import Agent from "./models/Agent.js";
import ticketsRouter from "./routes/tickets.js";
import agentsRouter from "./routes/agents.js";
import { notFound, handleErrors } from "./middleware/errors.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

// Middleware
app.use(express.json());
app.use(express.static(path.join(__dirname, "public"))); // static frontend

// Service status (handy for checking a deployment)
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
  });
});

// API routes
app.use("/api/tickets", ticketsRouter);
app.use("/api/agents", agentsRouter);

// 404 for unknown /api routes and uniform error handling (always last)
app.use("/api", notFound);
app.use(handleErrors);

// Startup: MongoDB first, then app.listen
const PORT = process.env.PORT || 3000;

try {
  await connectDB();

  // Make sure the schema's indexes exist in the database (including the unique email),
  // in production (Atlas) too, before accepting requests.
  await Agent.createIndexes();
  await Ticket.createIndexes();
  console.log("✔ Indexes checked (agents.email unique, tickets.agentId+status)");

  app.listen(PORT, () => {
    console.log(`✔ Server listening on http://localhost:${PORT}`);
  });
} catch (err) {
  console.error("✘ The app couldn't start:", err.message);
  process.exit(1);
}
