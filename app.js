// Example wiring. Merge with the shared skeleton; A mounts the stories/scenes routers.
// Export `app` WITHOUT calling listen (server.js does that), so tests can use it.
import express from 'express';
import { choicesRouter } from './routes/choices.js';
import { playsRouter } from './routes/plays.js';
import { notFound, errorHandler } from './middleware/errors.js';

export const app = express();
app.use(express.json());
app.use(express.static('public'));

app.use('/api', choicesRouter);
app.use('/api', playsRouter);
// app.use('/api', storiesRouter, scenesRouter);   // Partner A

app.use('/api', notFound);   // final 404 layer...
app.use(errorHandler);       // ...then the error handler
