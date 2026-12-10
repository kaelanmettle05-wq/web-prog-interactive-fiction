import { HttpError } from '../http.js';

// Mount AFTER all routes, in this order: notFound, then errorHandler.
export function notFound(req, res) {
  res.status(404).json({ error: `no route for ${req.method} ${req.originalUrl}` });
}

// Express only treats a function as an error handler if it has 4 arguments.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'request body is not valid JSON' });
  }
  if (err?.code === 'P2002') return res.status(409).json({ error: 'a record with this value already exists' });
  if (err?.code === 'P2025') return res.status(404).json({ error: 'record not found' });
  console.error(err);
  res.status(500).json({ error: 'internal server error' });
}
