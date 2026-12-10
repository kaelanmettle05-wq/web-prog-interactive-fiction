// Puts one small story in an EMPTY database. Does nothing if a story exists.
import { prisma } from '../src/db.js';

if ((await prisma.story.count()) === 0) {
  const story = await prisma.story.create({
    data: { title: 'The Lighthouse', summary: 'The lamp is out and a ship is coming.' },
  });

  const add = (title, body, isEnding = false) =>
    prisma.scene.create({ data: { title, body, isEnding, storyId: story.id } });

  const door = await add('The door', 'The lighthouse is dark. Out at sea, a ship is heading for the rocks.');
  const hall = await add('The hall', 'It smells of salt. Stairs go up, and a trapdoor leads down.');
  const beach = await add('The beach', 'Waves crash around you. A pile of dry driftwood sits above the tide.');
  const cellar = await add('The cellar', 'Barrels of lamp oil. The keeper sits among them, his ankle broken.');
  const lamp = await add('The lamp room', 'The great lamp is whole, but its tank is empty.');
  const saved = await add('The light returns', 'The beam sweeps the water and the ship turns away in time.', true);
  const fire = await add('A fire on the sand', 'The driftwood catches. Slowly, the ship changes course.', true);
  const wreck = await add('The wreck', 'You hear the hull break before you see it.', true);

  const link = (from, text, to) =>
    prisma.choice.create({ data: { text, fromSceneId: from.id, toSceneId: to.id } });

  await link(door, 'Go inside', hall);
  await link(door, 'Run to the beach', beach);
  await link(hall, 'Climb the stairs', lamp);
  await link(hall, 'Open the trapdoor', cellar);
  await link(beach, 'Light the driftwood', fire);
  await link(beach, 'Go back to the door', door);
  await link(cellar, 'Carry oil up to the lamp', saved);
  await link(cellar, 'Stay with the keeper', wreck);
  await link(lamp, 'Go back down', hall);
  await link(lamp, 'Shout at the ship', wreck);

  await prisma.story.update({
    where: { id: story.id },
    data: { startSceneId: door.id, published: true },
  });
  console.log('Seed story created.');
}

await prisma.$disconnect();
