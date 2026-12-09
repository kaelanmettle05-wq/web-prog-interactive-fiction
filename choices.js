import { Router } from 'express';
import { prisma } from '../db.js';
import { HttpError, parseId } from '../http.js';

// Assumes Express 5 (async handlers forward rejections to the error middleware).
// On Express 4, wrap each handler so thrown errors reach next().
export const choicesRouter = Router();

function validText(text) {
  if (typeof text !== 'string' || text.trim() === '' || text.length > 200) {
    throw new HttpError(400, 'text is required (1 to 200 characters)');
  }
  return text.trim();
}

// RULE 1: a choice may only point at a scene of the SAME story. The schema can't
// enforce this, so the server does, on create AND on update.
async function assertSameStory(fromScene, toSceneId) {
  const target = await prisma.scene.findUnique({ where: { id: toSceneId } });
  if (!target) throw new HttpError(400, 'target scene does not exist');
  if (target.storyId !== fromScene.storyId) {
    throw new HttpError(400, 'a choice must point to a scene of the same story');
  }
}

choicesRouter.get('/scenes/:id/choices', async (req, res) => {
  const sceneId = parseId(req.params.id);
  const scene = await prisma.scene.findUnique({ where: { id: sceneId } });
  if (!scene) throw new HttpError(404, 'scene not found');
  const choices = await prisma.choice.findMany({
    where: { fromSceneId: sceneId },
    orderBy: { id: 'asc' },
    include: { toScene: { select: { id: true, title: true } } },
  });
  res.json(choices);
});

choicesRouter.post('/scenes/:id/choices', async (req, res) => {
  const sceneId = parseId(req.params.id);
  const text = validText(req.body?.text);
  const toSceneId = parseId(req.body?.toSceneId, 'toSceneId');

  const fromScene = await prisma.scene.findUnique({ where: { id: sceneId } });
  if (!fromScene) throw new HttpError(404, 'scene not found');
  await assertSameStory(fromScene, toSceneId);

  const choice = await prisma.choice.create({
    data: { text, fromSceneId: sceneId, toSceneId },
  });
  res.status(201).json(choice);
});

choicesRouter.patch('/choices/:id', async (req, res) => {
  const id = parseId(req.params.id);
  const choice = await prisma.choice.findUnique({ where: { id }, include: { fromScene: true } });
  if (!choice) throw new HttpError(404, 'choice not found');

  const data = {};
  if (req.body?.text !== undefined) data.text = validText(req.body.text);
  if (req.body?.toSceneId !== undefined) {
    const toSceneId = parseId(req.body.toSceneId, 'toSceneId');
    await assertSameStory(choice.fromScene, toSceneId);
    data.toSceneId = toSceneId;
  }
  if (Object.keys(data).length === 0) throw new HttpError(400, 'nothing to update');

  res.json(await prisma.choice.update({ where: { id }, data }));
});

choicesRouter.delete('/choices/:id', async (req, res) => {
  const id = parseId(req.params.id);
  await prisma.choice.delete({ where: { id } }); // P2025 -> 404 via the error handler
  res.status(204).end();
});
