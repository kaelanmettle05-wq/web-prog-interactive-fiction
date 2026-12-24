import { Router } from 'express';
import { prisma } from '../db.js';
import { HttpError, parseId } from '../errors.js';
import { checkStory } from '../graph.js';

export const storiesRouter = Router();

const MAX_PER_PAGE = 50; // one caller cannot ask for everything

function checkTitle(title) {
  if (typeof title !== 'string' || title.trim() === '' || title.length > 100) {
    throw new HttpError(400, 'title is required (1 to 100 characters)');
  }
  return title.trim();
}

function checkSummary(summary) {
  if (summary === undefined || summary === null) return '';
  if (typeof summary !== 'string' || summary.length > 500) {
    throw new HttpError(400, 'summary must be text (500 characters max)');
  }
  return summary.trim();
}

async function findStory(id) {
  const story = await prisma.story.findUnique({ where: { id } });
  if (!story) throw new HttpError(404, 'story not found');
  return story;
}

// GET /api/stories?published=true&q=light&page=1&perPage=10
// req.query values are always STRINGS: "true", "2". They are converted here.
storiesRouter.get('/stories', async (req, res) => {
  const { published, q } = req.query;
  const page = req.query.page === undefined ? 1 : parseId(req.query.page, 'page');
  const perPage = req.query.perPage === undefined ? 10 : parseId(req.query.perPage, 'perPage');
  if (perPage > MAX_PER_PAGE) throw new HttpError(400, `perPage must be ${MAX_PER_PAGE} or less`);

  const where = {};
  if (published !== undefined) {
    if (published !== 'true' && published !== 'false') {
      throw new HttpError(400, 'published must be true or false');
    }
    where.published = published === 'true';
  }
  if (typeof q === 'string' && q.trim() !== '') where.title = { contains: q.trim() };

  const [total, stories] = await Promise.all([
    prisma.story.count({ where }),
    prisma.story.findMany({
      where,
      orderBy: { id: 'asc' },
      skip: (page - 1) * perPage,
      take: perPage,
      include: { _count: { select: { scenes: true } } },
    }),
  ]);
  res.json({ stories, page, perPage, total, pages: Math.max(1, Math.ceil(total / perPage)) });
});

// Only title and summary are read: sending "published": true does nothing,
// otherwise anyone could skip rule 3.
storiesRouter.post('/stories', async (req, res) => {
  const story = await prisma.story.create({
    data: { title: checkTitle(req.body?.title), summary: checkSummary(req.body?.summary) },
  });
  res.status(201).json(story);
});

// One story with its scenes.
storiesRouter.get('/stories/:id', async (req, res) => {
  const story = await prisma.story.findUnique({
    where: { id: parseId(req.params.id) },
    include: { scenes: { orderBy: { id: 'asc' }, include: { _count: { select: { outgoing: true } } } } },
  });
  if (!story) throw new HttpError(404, 'story not found');
  res.json(story);
});

// Change the title, the summary, or the start scene.
storiesRouter.patch('/stories/:id', async (req, res) => {
  const id = parseId(req.params.id);
  await findStory(id);
  const b = req.body ?? {};
  const data = {};
  if (b.title !== undefined) data.title = checkTitle(b.title);
  if (b.summary !== undefined) data.summary = checkSummary(b.summary);
  if (b.startSceneId !== undefined) {
    if (b.startSceneId === null) {
      data.startSceneId = null;
    } else {
      data.startSceneId = parseId(b.startSceneId, 'startSceneId');
      // The start scene must be one of THIS story's scenes.
      const scene = await prisma.scene.findUnique({ where: { id: data.startSceneId } });
      if (!scene || scene.storyId !== id) {
        throw new HttpError(400, 'the start scene must be a scene of this story');
      }
    }
  }
  if (Object.keys(data).length === 0) throw new HttpError(400, 'nothing to update');
  res.json(await prisma.story.update({ where: { id }, data }));
});

// RULE 3: a story cannot be published broken.
storiesRouter.post('/stories/:id/publish', async (req, res) => {
  const id = parseId(req.params.id);
  const story = await findStory(id);
  const scenes = await prisma.scene.findMany({
    where: { storyId: id },
    select: { id: true, title: true, isEnding: true },
    orderBy: { id: 'asc' },
  });
  const choices = await prisma.choice.findMany({
    where: { fromScene: { storyId: id } },
    select: { fromSceneId: true, toSceneId: true },
  });

  const { noStart, unreachable, deadEnds } = checkStory({ startSceneId: story.startSceneId, scenes, choices });
  if (noStart || unreachable.length > 0 || deadEnds.length > 0) {
    throw new HttpError(409, 'this story cannot be published', { noStartScene: noStart, unreachable, deadEnds });
  }
  res.json(await prisma.story.update({ where: { id }, data: { published: true } }));
});

// Deleting a story deletes its scenes, their choices and its plays (Cascade).
storiesRouter.delete('/stories/:id', async (req, res) => {
  await prisma.story.delete({ where: { id: parseId(req.params.id) } }); // missing -> P2025 -> 404
  res.status(204).end();
});
