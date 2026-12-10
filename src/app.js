// Builds the app but does not start it (server.js does), so tests can import it.
import express from 'express';
import { choicesRouter } from './routes/choices.js';
import { playsRouter } from './routes/plays.js';
import { notFound, errorHandler } from './errors.js';

export const app = express();

app.use(express.json());
app.use(express.static('public'));

app.use('/api', choicesRouter);
app.use('/api', playsRouter);
// Partner A: add app.use('/api', storiesRouter) and app.use('/api', scenesRouter) here.

// Order matters: routes first, then the 404, then the error handler.
app.use(notFound);
app.use(errorHandler);
