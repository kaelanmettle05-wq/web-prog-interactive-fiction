import { Router } from 'express';
import { prisma } from '../db.js';
import { HttpError, parseId } from '../errors.js';

export const playsRouter = Router();

// What the browser receives: the current scene and the choices leaving it.
// Where each choice leads is not sent: the player does not need to know.
async function getPlay(id) {
  const play = await prisma.playthrough.findUnique({
    where: { id },
    include: {
      currentScene: {
        include: { outgoing: { select: { id: true, text: true }, orderBy: { id: 'asc' } } },
      },
    },
  });
  if (!play) throw new HttpError(404, 'playthrough not found');

  const { id: sceneId, title, body, isEnding, outgoing } = play.currentScene;
  return {
    id: play.id,
    storyId: play.storyId,
    scene: { id: sceneId, title, body, isEnding },
    choices: outgoing,
  };
}

// Start a play. The browser gives the story; the server picks the start scene.
// Unpublished stories can be played too, so an author can preview.
playsRouter.post('/plays', async (req, res) => {
  const storyId = parseId(req.body?.storyId, 'storyId');
  const story = await prisma.story.findUnique({ where: { id: storyId } });
  if (!story) throw new HttpError(404, 'story not found');
  if (story.startSceneId === null) throw new HttpError(409, 'this story has no start scene yet');

  const play = await prisma.playthrough.create({
    data: { storyId, currentSceneId: story.startSceneId },
  });
  res.status(201).json(await getPlay(play.id));
});

playsRouter.get('/plays/:id', async (req, res) => {
  res.json(await getPlay(parseId(req.params.id)));
});

// RULE 2: a move must be legal.
playsRouter.post('/plays/:id/choices', async (req, res) => {
  const id = parseId(req.params.id);
  const choiceId = parseId(req.body?.choiceId, 'choiceId');

  const play = await prisma.playthrough.findUnique({ where: { id } });
  if (!play) throw new HttpError(404, 'playthrough not found');
  const choice = await prisma.choice.findUnique({ where: { id: choiceId } });
  if (!choice) throw new HttpError(404, 'choice not found');

  // The current scene comes from the DATABASE, never from the browser.
  // This one test also refuses choices from another story.
  if (choice.fromSceneId !== play.currentSceneId) {
    throw new HttpError(409, 'illegal move: this choice does not leave the current scene');
  }

  // Move only if the play is STILL on that scene: two fast clicks cannot both count.
  const moved = await prisma.playthrough.updateMany({
    where: { id, currentSceneId: play.currentSceneId },
    data: { currentSceneId: choice.toSceneId },
  });
  if (moved.count === 0) throw new HttpError(409, 'the player has already moved');

  res.json(await getPlay(id));
});
