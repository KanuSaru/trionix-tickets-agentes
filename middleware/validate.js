// Reusable middleware for Joi validation and ObjectId format checks.

export const OBJECT_ID_REGEX = /^[0-9a-fA-F]{24}$/;

const messages = {
  "any.required": "The field {{#label}} is required",
  "any.only": "The field {{#label}} must be one of: {{#valids}}",
  "string.base": "The field {{#label}} must be text",
  "string.empty": "The field {{#label}} can't be empty",
  "string.min": "The field {{#label}} must have at least {{#limit}} characters",
  "string.max": "The field {{#label}} can't be longer than {{#limit}} characters",
  "string.email": "The field {{#label}} must be a valid email address",
  "boolean.base": "The field {{#label}} must be true or false",
  "object.base": "The request body must be a JSON object",
  "object.min": "Send at least one field to update",
};

const joiOptions = {
  abortEarly: false, // report every error, not just the first
  stripUnknown: true, // drop fields that aren't in the schema (e.g. "status" on create)
  messages,
  errors: { wrap: { label: false, array: false } },
};

function sendError(res, error) {
  const details = error.details.map((d) => ({ field: d.path.join("."), message: d.message }));
  return res.status(400).json({
    error: details.map((d) => d.message).join(". "),
    details,
  });
}

/** Validates req.body against a Joi schema. If valid, replaces req.body with the clean value. */
export const validateBody = (schema) => (req, res, next) => {
  // In Express 5, req.body is undefined when no JSON was sent: treat it as an empty object
  const { error, value } = schema.validate(req.body ?? {}, joiOptions);
  if (error) return sendError(res, error);
  req.body = value;
  next();
};

/** Validates the req.query filters. The result goes in req.filters (req.query is read-only in Express 5). */
export const validateQuery = (schema) => (req, res, next) => {
  const { error, value } = schema.validate(req.query, joiOptions);
  if (error) return sendError(res, error);
  req.filters = value;
  next();
};

/** 400 if the :id parameter isn't shaped like an ObjectId (24 hex characters). */
export const validateId = (req, res, next) => {
  if (!OBJECT_ID_REGEX.test(req.params.id)) {
    return res.status(400).json({ error: `The id "${req.params.id}" isn't a valid ObjectId` });
  }
  next();
};
