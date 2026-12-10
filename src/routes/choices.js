import { Router } from 'express';
import { prisma } from '../db.js';
import { HttpError, parseId } from '../errors.js';

// Express 5: an error thrown in an async route goes to errorHandler by itself.
export const choicesRouter = Router();

function checkText(text) {
  if (typeof text !== 'string' || text.trim() === '' || text.length > 200) {
    throw new HttpError(400, 'text is required (1 to 200 characters)');
  }
  return text.trim();
}

async function findScene(id) {
  const scene = await prisma.scene.findUnique({ where: { id } });
  if (!scene) throw new HttpError(404, 'scene not found');
  return scene;
}

// RULE 1: a choice may only point at a scene of the same story.
// Used when creating a choice AND when changing one.
async function checkSameStory(fromScene, toSceneId) {
  const target = await prisma.scene.findUnique({ where: { id: toSceneId } });
  if (!target) throw new HttpError(400, 'the target scene does not exist');
  if (target.storyId !== fromScene.storyId) {
    throw new HttpError(400, 'a choice must point to a scene of the same story');
  }
}

// Everything the choice editor needs: the scene, its choices, the possible targets.
choicesRouter.get('/scenes/:id/choices', async (req, res) => {
  const scene = await findScene(parseId(req.params.id));
  const choices = await prisma.choice.findMany({
    where: { fromSceneId: scene.id },
    orderBy: { id: 'asc' },
    include: { toScene: { select: { id: true, title: true } } },
  });
  const targets = await prisma.scene.findMany({
    where: { storyId: scene.storyId },
    orderBy: { id: 'asc' },
    select: { id: true, title: true },
  });
  res.json({ scene: { id: scene.id, title: scene.title }, choices, targets });
});

choicesRouter.post('/scenes/:id/choices', async (req, res) => {
  const sceneId = parseId(req.params.id);
  const text = checkText(req.body?.text);
  const toSceneId = parseId(req.body?.toSceneId, 'toSceneId');

  const fromScene = await findScene(sceneId);
  await checkSameStory(fromScene, toSceneId);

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
  if (req.body?.text !== undefined) data.text = checkText(req.body.text);
  if (req.body?.toSceneId !== undefined) {
    data.toSceneId = parseId(req.body.toSceneId, 'toSceneId');
    await checkSameStory(choice.fromScene, data.toSceneId);
  }
  if (Object.keys(data).length === 0) throw new HttpError(400, 'nothing to update');

  res.json(await prisma.choice.update({ where: { id }, data }));
});

choicesRouter.delete('/choices/:id', async (req, res) => {
  // Missing choice: Prisma throws P2025, errorHandler answers 404.
  await prisma.choice.delete({ where: { id: parseId(req.params.id) } });
  res.status(204).end();
});
