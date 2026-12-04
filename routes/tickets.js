import { Router } from "express";
import Joi from "joi";
import Ticket, { PRIORITIES, STATUSES, AGENT_FIELDS } from "../models/Ticket.js";
import Agent from "../models/Agent.js";
import { validateBody, validateQuery, validateId, OBJECT_ID_REGEX } from "../middleware/validate.js";

const router = Router();

// ───────────── Joi schemas ─────────────

// Creating does NOT accept "status" or "agentId": stripUnknown drops them.
const createTicketSchema = Joi.object({
  customer: Joi.string().trim().min(2).max(100).required(),
  subject: Joi.string().trim().min(5).max(200).required(),
  priority: Joi.string().valid(...PRIORITIES).required(),
});

// Partial update: everything optional, but at least one field.
// The agent only changes through POST /:id/assign.
const updateTicketSchema = Joi.object({
  customer: Joi.string().trim().min(2).max(100),
  subject: Joi.string().trim().min(5).max(200),
  priority: Joi.string().valid(...PRIORITIES),
  status: Joi.string().valid(...STATUSES),
}).min(1);

const commentSchema = Joi.object({
  author: Joi.string().trim().min(2).max(100).required(),
  text: Joi.string().trim().min(3).max(1000).required(),
});

const assignSchema = Joi.object({
  agentId: Joi.string()
    .pattern(OBJECT_ID_REGEX)
    .required()
    .messages({ "string.pattern.base": "The agentId isn't a valid ObjectId" }),
});

const filtersSchema = Joi.object({
  status: Joi.string().valid(...STATUSES),
  priority: Joi.string().valid(...PRIORITIES),
  q: Joi.string().trim().max(100).allow(""), // text search
});

// Escapes special characters so the user's text is matched literally in the $regex
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ───────────── Routes ─────────────

// GET /api/tickets?status=&priority=&q=
router.get("/", validateQuery(filtersSchema), async (req, res) => {
  const { status, priority, q } = req.filters;
  const filter = {};
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (q) {
    const regex = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ subject: regex }, { customer: regex }];
  }

  const tickets = await Ticket.find(filter)
    .sort({ createdAt: -1 })
    .populate("agentId", AGENT_FIELDS); // the agent resolved, not just its id

  res.json(tickets);
});

// GET /api/tickets/:id
router.get("/:id", validateId, async (req, res) => {
  const ticket = await Ticket.findById(req.params.id).populate("agentId", AGENT_FIELDS);
  if (!ticket) return res.status(404).json({ error: "Ticket not found" });
  res.json(ticket);
});

// POST /api/tickets — a new ticket is always "open"
router.post("/", validateBody(createTicketSchema), async (req, res) => {
  const ticket = await Ticket.create({ ...req.body, status: "open", agentId: null });
  res.status(201).json(ticket);
});

// PUT /api/tickets/:id
router.put("/:id", validateId, validateBody(updateTicketSchema), async (req, res) => {
  const ticket = await Ticket.findByIdAndUpdate(req.params.id, req.body, {
    new: true, // return the updated document
    runValidators: true, // apply the schema's validation on updates too
  }).populate("agentId", AGENT_FIELDS);

  if (!ticket) return res.status(404).json({ error: "Ticket not found" });
  res.json(ticket);
});

// DELETE /api/tickets/:id
router.delete("/:id", validateId, async (req, res) => {
  const ticket = await Ticket.findByIdAndDelete(req.params.id);
  if (!ticket) return res.status(404).json({ error: "Ticket not found" });
  res.status(204).end();
});

// POST /api/tickets/:id/comments — an embedded comment
router.post("/:id/comments", validateId, validateBody(commentSchema), async (req, res) => {
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) return res.status(404).json({ error: "Ticket not found" });

  ticket.comments.push({ author: req.body.author, text: req.body.text }); // date: default Date.now
  await ticket.save();
  await ticket.populate("agentId", AGENT_FIELDS);

  res.status(201).json(ticket);
});

// POST /api/tickets/:id/assign — { "agentId": "<id>" }
router.post("/:id/assign", validateId, validateBody(assignSchema), async (req, res) => {
  // (validateId and assignSchema already ensured both ids are ObjectIds → 400)

  // a) The ticket must exist
  const ticket = await Ticket.findById(req.params.id);
  if (!ticket) return res.status(404).json({ error: "Ticket not found" });

  // b) The agent must exist...
  const agent = await Agent.findById(req.body.agentId);
  if (!agent) {
    return res.status(404).json({ error: "That agent doesn't exist" });
  }

  // c) ...and be active
  if (!agent.active) {
    return res.status(400).json({
      error: `${agent.name} is inactive and can't take tickets`,
    });
  }

  // d) All valid: write the assignment
  ticket.agentId = agent._id;
  await ticket.save();
  await ticket.populate("agentId", AGENT_FIELDS);

  res.json(ticket); // 200 with the agent already resolved
});

export default router;
