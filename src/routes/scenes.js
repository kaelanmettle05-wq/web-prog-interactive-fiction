import { Router } from 'express';
import { prisma } from '../db.js';
import { HttpError, parseId } from '../errors.js';

export const scenesRouter = Router();

// Only the fields a scene may have. storyId is NEVER read from the body:
// it comes from the URL when creating, and never changes after.
function readScene(body, { partial }) {
  const b = body ?? {};
  const data = {};
  if (!partial || b.title !== undefined) {
    if (typeof b.title !== 'string' || b.title.trim() === '' || b.title.length > 100) {
      throw new HttpError(400, 'title is required (1 to 100 characters)');
    }
    data.title = b.title.trim();
  }
  if (b.body !== undefined) {
    if (typeof b.body !== 'string' || b.body.length > 5000) {
      throw new HttpError(400, 'body must be text (5000 characters max)');
    }
    data.body = b.body;
  }
  if (b.isEnding !== undefined) {
    if (typeof b.isEnding !== 'boolean') throw new HttpError(400, 'isEnding must be true or false');
    data.isEnding = b.isEnding;
  }
  return data;
}

scenesRouter.get('/stories/:id/scenes', async (req, res) => {
  const storyId = parseId(req.params.id);
  if (!(await prisma.story.findUnique({ where: { id: storyId } }))) throw new HttpError(404, 'story not found');
  res.json(await prisma.scene.findMany({ where: { storyId }, orderBy: { id: 'asc' } }));
});

scenesRouter.post('/stories/:id/scenes', async (req, res) => {
  const storyId = parseId(req.params.id);
  const data = readScene(req.body, { partial: false });
  const story = await prisma.story.findUnique({ where: { id: storyId } });
  if (!story) throw new HttpError(404, 'story not found');
  const scene = await prisma.scene.create({ data: { ...data, storyId } });
  // The first scene of a story becomes its start scene, so the author has one less step.
  if (story.startSceneId === null) {
    await prisma.story.update({ where: { id: storyId }, data: { startSceneId: scene.id } });
  }
  res.status(201).json(scene);
});

scenesRouter.get('/scenes/:id', async (req, res) => {
  const scene = await prisma.scene.findUnique({
    where: { id: parseId(req.params.id) },
    include: { story: { select: { id: true, title: true, startSceneId: true } } },
  });
  if (!scene) throw new HttpError(404, 'scene not found');
  res.json(scene);
});

scenesRouter.patch('/scenes/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const data = readScene(req.body, { partial: true });
  if (Object.keys(data).length === 0) throw new HttpError(400, 'nothing to update');
  res.json(await prisma.scene.update({ where: { id }, data })); // missing -> P2025 -> 404
});

// Deleting a scene ALSO deletes every choice leading to it or leaving it
// (onDelete: Cascade on both Choice relations). If it was the start scene,
// the story's startSceneId becomes null (SetNull), and rule 3 will refuse
// to publish until a new start is chosen. A choice with one end missing
// would mean nothing, so we remove it instead of answering 500.
scenesRouter.delete('/scenes/:id', async (req, res) => {
  await prisma.scene.delete({ where: { id: parseId(req.params.id) } });
  res.status(204).end();
});
