export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const notFound = (what) => new HttpError(404, `${what} not found`);
export const badRequest = (m, d) => new HttpError(400, m, d);

const PRISMA = {
  P2002: (e) => {
    const t = e.meta?.target;
    const name = Array.isArray(t) ? t.join(", ") : (t ?? "field");
    return new HttpError(409, `${name} is already taken`);
  },
  P2003: () => new HttpError(400, "that related record does not exist"),
  P2025: () => new HttpError(404, "record not found"),
};

/**
 * express.json() throws before any route runs when the body is not valid JSON,
 * or is too big. Without these two branches a CLIENT mistake is reported as a
 * SERVER error — and nothing in the application looks wrong, which is why it
 * survives code review and gets caught by a test instead.
 */
const BODY_PARSER = {
  "entity.parse.failed": () => new HttpError(400, "body must be valid JSON"),
  "entity.too.large": () => new HttpError(413, "body too large"),
};

export function errorHandler(err, req, res, next) {
  const mapped = BODY_PARSER[err.type]?.() ?? PRISMA[err.code]?.(err) ?? err;

  if (mapped instanceof HttpError) {
    return res.status(mapped.status).json({
      error: mapped.message,
      ...(mapped.details ? { details: mapped.details } : {}),
    });
  }

  console.error(err);
  res.status(500).json({ error: "internal server error" });
}

export const notFoundHandler = (req, res) =>
  res.status(404).json({ error: `no route for ${req.method} ${req.path}` });
