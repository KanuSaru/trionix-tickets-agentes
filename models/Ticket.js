import mongoose from "mongoose";

export const PRIORITIES = ["low", "medium", "high"];
export const STATUSES = ["open", "resolved"];

// Agent fields returned when populate resolves the reference
export const AGENT_FIELDS = "name specialty";

const ticketSchema = new mongoose.Schema(
  {
    customer: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
    subject: { type: String, required: true, trim: true, minlength: 5, maxlength: 200 },
    priority: { type: String, enum: PRIORITIES, required: true },
    status: { type: String, enum: STATUSES, default: "open" },
    // EMBEDDED comments: they live inside the ticket's document
    comments: [{ author: String, text: String, date: { type: Date, default: Date.now } }],
    // REFERENCE to the agents collection. Without `ref: "Agent"`, populate() wouldn't work.
    agentId: { type: mongoose.Schema.Types.ObjectId, ref: "Agent", default: null },
  },
  { timestamps: true }
);

// Compound index { agentId, status }.
// It serves the queries that filter tickets by agent (and optionally by status):
//   - GET /api/agents/:id/tickets            → find({ agentId })
//   - DELETE /api/agents/:id (the 409 rule)  → countDocuments({ agentId, status: "open" })
//   - the $lookup in GET /api/agents/stats   → finds tickets by agentId
ticketSchema.index({ agentId: 1, status: 1 });

// When converting to JSON: if populate resolved agentId, expose it as `agent`
// (an object with name and specialty) and keep `agentId` as the plain id.
// With no agent assigned, `agent` is null.
ticketSchema.set("toJSON", {
  transform(_doc, ret) {
    if (!Object.hasOwn(ret, "agentId")) return ret; // leave subdocuments (comments) alone
    const ref = ret.agentId;

    if (ref instanceof mongoose.Types.ObjectId) {
      // Unpopulated reference: left as is (every route populates it)
    } else if (ref) {
      ret.agent = ref; // { _id, name, specialty }
      ret.agentId = ref._id;
    } else {
      ret.agent = null; // unassigned (or the agent no longer exists)
      ret.agentId = null;
    }

    delete ret.__v;
    return ret;
  },
});

export default mongoose.model("Ticket", ticketSchema, "tickets");
