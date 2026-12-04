// Sample data. CAREFUL: it deletes the existing tickets and agents in the MONGODB_URI database.
// Usage: npm run seed
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import Agent from "./models/Agent.js";
import Ticket from "./models/Ticket.js";

try {
  await connectDB();

  await Ticket.deleteMany({});
  await Agent.deleteMany({});
  await Agent.createIndexes();
  await Ticket.createIndexes();

  const [laura, carlos, sofia] = await Agent.insertMany([
    { name: "Laura Gómez", email: "laura.gomez@trionixlabs.com", specialty: "networks" },
    { name: "Carlos Martínez", email: "carlos.martinez@trionixlabs.com", specialty: "software" },
    { name: "Sofía Herrera", email: "sofia.herrera@trionixlabs.com", specialty: "hardware" },
    // An inactive agent: for trying the 400 on assignment
    { name: "Andrés Pérez", email: "andres.perez@trionixlabs.com", specialty: "general", active: false },
  ]);

  await Ticket.insertMany([
    {
      customer: "Distribuidora Caribe",
      subject: "No internet connection at the north office",
      priority: "high",
      agentId: laura._id,
      comments: [{ author: "Laura Gómez", text: "Checking the office's main router." }],
    },
    {
      customer: "Clínica del Prado",
      subject: "Error when generating invoices in the system",
      priority: "high",
      agentId: carlos._id,
    },
    {
      customer: "Colegio San Marcos",
      subject: "The lab printer won't print",
      priority: "medium",
      agentId: sofia._id,
      status: "resolved",
      comments: [
        { author: "Sofía Herrera", text: "Replaced the printer's fuser." },
        { author: "Colegio San Marcos", text: "Confirmed, it works now. Thanks!" },
      ],
    },
    {
      customer: "Ferretería El Puerto",
      subject: "Request to install antivirus software",
      priority: "low",
    },
    {
      customer: "Hotel Malecón",
      subject: "Guest wifi very slow on the 3rd floor",
      priority: "medium",
      agentId: laura._id,
    },
    {
      customer: "Restaurante La Cayena",
      subject: "Update the point-of-sale software",
      priority: "low",
      agentId: carlos._id,
      status: "resolved",
    },
  ]);

  const [agentCount, ticketCount] = await Promise.all([Agent.countDocuments(), Ticket.countDocuments()]);
  console.log(`✔ Seed done: ${agentCount} agents and ${ticketCount} tickets`);
} catch (err) {
  console.error("✘ Seed error:", err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
