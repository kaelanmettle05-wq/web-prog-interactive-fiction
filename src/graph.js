// RULE 3: can this story be published?
// A pure function: data in, problems out. No database, so it is easy to test.
//
// startSceneId: the id of the start scene, can be null
// scenes: [{ id, title, isEnding }]
// choices: [{ fromSceneId, toSceneId }]
//
// Returns { noStart, unreachable, deadEnds }. Everything empty/false = OK.
export function checkStory({ startSceneId, scenes, choices }) {
  // For each scene, the list of scenes its choices lead to.
  const next = new Map(scenes.map((s) => [s.id, []]));
  for (const c of choices) next.get(c.fromSceneId)?.push(c.toSceneId);

  // Walk the graph from the start (breadth-first search).
  // "seen" = every scene a player can reach.
  const seen = new Set();
  if (next.has(startSceneId)) {
    const queue = [startSceneId];
    seen.add(startSceneId);
    while (queue.length > 0) {
      const id = queue.shift();
      for (const to of next.get(id)) {
        if (!seen.has(to)) {
          seen.add(to);
          queue.push(to);
        }
      }
    }
  }

  const short = (s) => ({ id: s.id, title: s.title });
  return {
    noStart: !next.has(startSceneId),
    unreachable: scenes.filter((s) => !seen.has(s.id)).map(short),
    // A dead end: no way out, and not marked as an ending.
    deadEnds: scenes.filter((s) => next.get(s.id).length === 0 && !s.isEnding).map(short),
  };
}
