import { Router } from 'express';
import { prisma } from '../db.js';
import { HttpError, parseId } from '../http.js';

export const playsRouter = Router();

// What the client may see: the current scene and the choices that leave it.
// toSceneId is deliberately NOT exposed: the player never needs to know where a choice leads.
async function view(id) {
  const play = await prisma.playthrough.findUnique({
    where: { id },
    include: {
      currentScene: {
        include: { outgoing: { select: { id: true, text: true }, orderBy: { id: 'asc' } } },
      },
    },
  });
  if (!play) throw new HttpError(404, 'playthrough not found');
  const s = play.currentScene;
  return {
    id: play.id,
    storyId: play.storyId,
    scene: { id: s.id, title: s.title, body: s.body, isEnding: s.isEnding },
    choices: s.outgoing,
  };
}

// Start a play. The start scene comes from the DB, never from the request.
// Decision: unpublished stories ARE playable (lets the author preview). Add a
// `published` check here if you decide otherwise, and say so in the README.
playsRouter.post('/plays', async (req, res) => {
  const storyId = parseId(req.body?.storyId, 'storyId');
  const story = await prisma.story.findUnique({ where: { id: storyId } });
  if (!story) throw new HttpError(404, 'story not found');
  if (story.startSceneId == null) throw new HttpError(409, 'this story has no start scene yet');

  const play = await prisma.playthrough.create({
    data: { storyId, currentSceneId: story.startSceneId },
  });
  res.status(201).json(await view(play.id));
});

playsRouter.get('/plays/:id', async (req, res) => {
  res.json(await view(parseId(req.params.id)));
});

// RULE 2: the move must be legal. Current scene = what the DB says, not the browser.
playsRouter.post('/plays/:id/choices', async (req, res) => {
  const id = parseId(req.params.id);
  const choiceId = parseId(req.body?.choiceId, 'choiceId');

  const play = await prisma.playthrough.findUnique({ where: { id } });
  if (!play) throw new HttpError(404, 'playthrough not found');
  const choice = await prisma.choice.findUnique({ where: { id: choiceId } });
  if (!choice) throw new HttpError(404, 'choice not found');

  // Covers "other scene" AND "other story": a foreign choice can't leave our scene.
  if (choice.fromSceneId !== play.currentSceneId) {
    throw new HttpError(409, 'illegal move: this choice does not leave the current scene');
  }

  // Compare-and-set: only move if the play is STILL on the scene we checked.
  // Two quick clicks can't both advance from the same scene.
  const moved = await prisma.playthrough.updateMany({
    where: { id, currentSceneId: play.currentSceneId },
    data: { currentSceneId: choice.toSceneId },
  });
  if (moved.count === 0) throw new HttpError(409, 'the playthrough moved in the meantime');

  res.json(await view(id));
});
