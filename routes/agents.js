import { Router } from "express";
import Joi from "joi";
import Agent, { SPECIALTIES } from "../models/Agent.js";
import Ticket, { AGENT_FIELDS } from "../models/Ticket.js";
import { validateBody, validateQuery, validateId } from "../middleware/validate.js";

const router = Router();

// ───────────── Joi schemas ─────────────

const createAgentSchema = Joi.object({
  name: Joi.string().trim().min(3).max(100).required(),
  email: Joi.string().trim().lowercase().email().required(),
  specialty: Joi.string().valid(...SPECIALTIES).required(),
  active: Joi.boolean(),
});

const updateAgentSchema = Joi.object({
  name: Joi.string().trim().min(3).max(100),
  email: Joi.string().trim().lowercase().email(),
  specialty: Joi.string().valid(...SPECIALTIES),
  active: Joi.boolean(),
}).min(1);

// ?active=true arrives as text: Joi.boolean() converts it to true/false
const filtersSchema = Joi.object({
  specialty: Joi.string().valid(...SPECIALTIES),
  active: Joi.boolean(),
});

// ───────────── Routes ─────────────
// Mind the order: /stats must come BEFORE /:id, or Express would take "stats" as an :id.

// GET /api/agents?specialty=&active=
router.get("/", validateQuery(filtersSchema), async (req, res) => {
  const filter = {};
  if (req.filters.specialty) filter.specialty = req.filters.specialty;
  if (req.filters.active !== undefined) filter.active = req.filters.active;

  const agents = await Agent.find(filter).sort({ name: 1 });
  res.json(agents);
});

// GET /api/agents/stats — open/resolved tickets per agent, with $lookup
router.get("/stats", async (_req, res) => {
  const stats = await Agent.aggregate([
    {
      $lookup: {
        from: "tickets", // the tickets collection
        localField: "_id", // the agent's _id...
        foreignField: "agentId", // ...against the ticket's agentId
        as: "tickets",
      },
    },
    {
      $project: {
        name: 1,
        email: 1,
        specialty: 1,
        active: 1,
        open: {
          $size: { $filter: { input: "$tickets", cond: { $eq: ["$$this.status", "open"] } } },
        },
        resolved: {
          $size: { $filter: { input: "$tickets", cond: { $eq: ["$$this.status", "resolved"] } } },
        },
        total: { $size: "$tickets" },
      },
    },
    { $sort: { open: -1, name: 1 } },
  ]);

  res.json(stats);
});

// GET /api/agents/:id
router.get("/:id", validateId, async (req, res) => {
  const agent = await Agent.findById(req.params.id);
  if (!agent) return res.status(404).json({ error: "Agent not found" });
  res.json(agent);
});

// GET /api/agents/:id/tickets — the tickets assigned to that agent
router.get("/:id/tickets", validateId, async (req, res) => {
  const agent = await Agent.findById(req.params.id);
  if (!agent) return res.status(404).json({ error: "Agent not found" });

  const tickets = await Ticket.find({ agentId: agent._id })
    .sort({ createdAt: -1 })
    .populate("agentId", AGENT_FIELDS);

  res.json(tickets);
});

// POST /api/agents — a repeated email → error 11000 → 400 in middleware/errors.js
router.post("/", validateBody(createAgentSchema), async (req, res) => {
  const agent = await Agent.create(req.body);
  res.status(201).json(agent);
});

// PUT /api/agents/:id — same handling of a repeated email
router.put("/:id", validateId, validateBody(updateAgentSchema), async (req, res) => {
  const agent = await Agent.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });
  if (!agent) return res.status(404).json({ error: "Agent not found" });
  res.json(agent);
});

// DELETE /api/agents/:id — 409 if the agent has OPEN tickets assigned
router.delete("/:id", validateId, async (req, res) => {
  const agent = await Agent.findById(req.params.id);
  if (!agent) return res.status(404).json({ error: "Agent not found" });

  const open = await Ticket.countDocuments({ agentId: agent._id, status: "open" });
  if (open > 0) {
    return res.status(409).json({
      error:
        `${agent.name} can't be deleted: they have ${open} open ticket(s) assigned. ` +
        "Resolve them or reassign them to another agent first.",
    });
  }

  await agent.deleteOne();
  // Their resolved tickets become unassigned, so no broken references are left
  await Ticket.updateMany({ agentId: agent._id }, { $set: { agentId: null } });

  res.status(204).end();
});

export default router;
