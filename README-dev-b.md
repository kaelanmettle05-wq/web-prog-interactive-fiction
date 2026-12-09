# Partner B: what I built and why

**Files:** Choice + Playthrough models, `routes/choices.js`, `routes/plays.js`,
choice editor, player screen, tests for rules 1 and 2. **Rule I own: rule 2 (move legality).**

## Decisions
- **Named relations (`ChoiceFrom` / `ChoiceTo`):** Choice has two relations to Scene. Without names,
  Prisma cannot tell which field belongs to which relation and refuses the schema.
- **Illegal move = 409, not 400:** the request is well-formed; it conflicts with the current state
  of the playthrough (the same request would be legal from another scene). 400 is for malformed input.
- **Rule 2 lives on the server:** the current scene is stored in `Playthrough`. If the browser sent
  it, a player could type any scene id and skip to the ending.
- **onDelete:** Choice -> Scene (from AND to): Cascade (a choice with a missing end is meaningless).
  Playthrough -> Scene / Story: Cascade (a play on a deleted scene cannot continue; GET then returns 404).
  Alternative considered: Restrict (refuse to delete a scene others point at) and return a 409.
- **Move is a compare-and-set** (`updateMany` where current scene is unchanged), so two fast clicks
  cannot both advance from the same scene.
- **Unpublished stories are playable** so authors can preview.

## Tests
`npm test` (node:test). Rule 1: cross-story choice -> 400. Rule 2: wrong-scene and wrong-story
choice -> 409 and the play does not move. Breaking rule 2 fails both rule-2 tests.
