import mongoose from "mongoose";

export const SPECIALTIES = ["networks", "software", "hardware", "general"];

const agentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 3, maxlength: 100 },
    // unique: true creates a UNIQUE INDEX in MongoDB (it isn't a Mongoose validator).
    // A repeated email makes the database reject the write with error code 11000,
    // which middleware/errors.js turns into a 400.
    email: { type: String, required: true, trim: true, lowercase: true, unique: true },
    specialty: { type: String, enum: SPECIALTIES, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Hide __v in JSON responses
agentSchema.set("toJSON", {
  transform(_doc, ret) {
    delete ret.__v;
    return ret;
  },
});

// Third argument: the collection's explicit name in MongoDB
export default mongoose.model("Agent", agentSchema, "agents");
