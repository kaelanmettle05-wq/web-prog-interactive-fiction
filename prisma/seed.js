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


  // ---- A second, longer story: 15 scenes, 4 endings, several loops. ----
  const manor = await prisma.story.create({
    data: {
      title: "The Clockmaker's House",
      summary: 'Every clock in the old house stopped at midnight. Find out why before dawn.',
    },
  });
  const room = (title, body, isEnding = false) =>
    prisma.scene.create({ data: { title, body, isEnding, storyId: manor.id } });

  const gate = await room('The iron gate',
    'Rain drips from the rusted gate. Beyond it, the clockmaker\'s house stands dark. In every window, a clock face shows midnight.');
  const garden = await room('The overgrown garden',
    'Roses strangle a stone sundial. Its shadow points at nothing, though the moon is bright. Something glints in the soil.');
  const foyer = await room('The silent foyer',
    'A hundred clocks line the walls, all frozen at 12:00. Your footsteps are the only ticking left in the house.');
  const key = await room('The brass key',
    'You dig up a small brass key, engraved with a tiny crescent moon. It is warm, as if someone held it a moment ago.');
  const library = await room('The library',
    'Shelves of clock repair manuals. One book lies open: "A stopped heart cannot be wound. A stopped clock can."');
  const workshop = await room('The workshop',
    'Gears are scattered across a workbench. A half-built clock sits in a vice, its mainspring missing.');
  const stairs = await room('The grand staircase',
    'The stairs creak under you. At the top, a locked door is carved with a crescent moon.');
  const floodedCellar = await room('The flooded cellar',
    'Black water reaches your knees. Beneath the surface, something heavy and metallic catches your torch light.');
  const spring = await room('The mainspring',
    'You pull a coiled steel spring from the water. It is the size of your hand, and it fits the clock in the workshop.');
  const tower = await room('The clock tower',
    'The crescent key turns. Inside, the great tower clock waits, its pendulum hanging still in the dark.');
  const portrait = await room('The portrait',
    'A painting of the clockmaker watches you. Behind it, a note: "If you are reading this, I ran out of time."');
  const dawn = await room('Dawn', 'You wind the tower clock. One by one, a hundred clocks start ticking, and the sun rises over the house.', true);
  const trapped = await room('Trapped in time', 'The door slams shut behind you. Midnight never ends, and neither does your night in the house.', true);
  const leave = await room('Walking away', 'You decide some mysteries are better left alone. Behind you, the clocks stay silent forever.', true);
  const apprentice = await room('The new clockmaker', 'You finish the workshop clock. It ticks, and the house seems to sigh. Perhaps it has found a new keeper.', true);

  const path = (from, text, to) =>
    prisma.choice.create({ data: { text, fromSceneId: from.id, toSceneId: to.id } });

  await path(gate, 'Push open the gate', foyer);
  await path(gate, 'Walk around to the garden', garden);
  await path(gate, 'Turn back and go home', leave);
  await path(garden, 'Dig where the metal glints', key);
  await path(garden, 'Go to the front door', foyer);
  await path(key, 'Take the key inside', foyer);
  await path(foyer, 'Enter the library', library);
  await path(foyer, 'Enter the workshop', workshop);
  await path(foyer, 'Climb the stairs', stairs);
  await path(foyer, 'Go down to the cellar', floodedCellar);
  await path(library, 'Look behind the portrait', portrait);
  await path(library, 'Back to the foyer', foyer);
  await path(portrait, 'Back to the foyer', foyer);
  await path(floodedCellar, 'Reach into the water', spring);
  await path(floodedCellar, 'Back up the steps', foyer);
  await path(spring, 'Carry it to the workshop', workshop);
  await path(workshop, 'Fit the spring into the clock', apprentice);
  await path(workshop, 'Back to the foyer', foyer);
  await path(stairs, 'Use the crescent key', tower);
  await path(stairs, 'Force the door open', trapped);
  await path(stairs, 'Back down', foyer);
  await path(tower, 'Wind the great clock', dawn);
  await path(tower, 'Leave it alone and go down', stairs);

  await prisma.story.update({
    where: { id: manor.id },
    data: { startSceneId: gate.id, published: true },
  });
  console.log('Seed stories created.');
}

await prisma.$disconnect();
