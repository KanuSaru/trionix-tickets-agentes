import mongoose from "mongoose";

/** The same 404 for any /api route that doesn't exist. */
export function notFound(req, res) {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
}

/**
 * Error middleware (4 parameters). Express 5 sends any error thrown inside an
 * async route here automatically.
 * Every error response has the shape { error: "readable message" }.
 */
// eslint-disable-next-line no-unused-vars
export function handleErrors(err, req, res, next) {
  // Malformed JSON in the body (thrown by express.json())
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "The request body isn't valid JSON" });
  }

  // MongoDB unique index violation (e.g. a repeated agent email).
  // It is NOT a Mongoose ValidationError: it comes from the database with code 11000.
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue ?? err.keyPattern ?? {})[0];
    const value = err.keyValue?.[field];
    const message =
      field === "email"
        ? `An agent with the email ${value} already exists`
        : `A record with that value already exists in the field ${field ?? "unique"}`;
    return res.status(400).json({ error: message });
  }

  // Mongoose schema validation (minlength, enum, required...)
  if (err instanceof mongoose.Error.ValidationError) {
    const messages = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ error: messages.join(". ") });
  }

  // A value that couldn't be cast to the schema's type (e.g. a malformed id)
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: `Invalid value for the field ${err.path}` });
  }

  console.error(err);
  res.status(500).json({ error: "Internal server error" });
}
