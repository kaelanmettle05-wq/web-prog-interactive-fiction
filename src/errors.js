// The ONLY HttpError in the project. Routes throw it, errorHandler turns it into JSON.
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

// Ids from the URL are strings ("7"), ids from a JSON body are numbers (7).
// Accept both, refuse everything else.
export function parseId(value, name = 'id') {
  if (!/^[1-9]\d{0,8}$/.test(value)) {
    throw new HttpError(400, `${name} must be a positive integer`);
  }
  return Number(value);
}

// Reached only when no route answered.
export function notFound(req, res) {
  res.status(404).json({ error: `no route for ${req.method} ${req.originalUrl}` });
}

// Prisma error code -> [HTTP status, message]
const PRISMA_ERRORS = {
  P2002: [409, 'this value is already used'],
  P2003: [400, 'a related record does not exist'],
  P2025: [404, 'record not found'],
};

// Express recognises an error handler by its FOUR arguments: keep `next`.
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    // details is left out of the JSON when undefined
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'the body is not valid JSON' });
  }
  if (PRISMA_ERRORS[err.code]) {
    const [status, message] = PRISMA_ERRORS[err.code];
    return res.status(status).json({ error: message });
  }
  console.error(err);
  res.status(500).json({ error: 'internal server error' });
}
