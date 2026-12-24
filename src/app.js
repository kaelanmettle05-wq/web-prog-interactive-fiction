// Builds the app but does not start it (server.js does), so tests can import it.
import express from 'express';
import { choicesRouter } from './routes/choices.js';
import { playsRouter } from './routes/plays.js';
import { storiesRouter } from './routes/stories.js';
import { scenesRouter } from './routes/scenes.js';
import { notFound, errorHandler } from './errors.js';

export const app = express();

app.use(express.json());
app.use(express.static('public'));

app.use('/api', choicesRouter);
app.use('/api', playsRouter);
app.use('/api', storiesRouter);
app.use('/api', scenesRouter);

// Order matters: routes first, then the 404, then the error handler.
app.use(notFound);
app.use(errorHandler);
