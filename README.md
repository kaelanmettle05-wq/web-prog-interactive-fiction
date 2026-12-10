# Interactive Fiction

Write and play branching stories. Node + Express, SQLite through Prisma 7, vanilla JavaScript.

## Run it

    npm install
    npm run setup     # generates the Prisma Client, creates the database, adds a story
    npm start         # http://localhost:3000

- Play the seed story: http://localhost:3000/player.html?story=1
- Edit a scene's choices: http://localhost:3000/choices.html?scene=1
- Tests (run setup first): `npm test`

## Who did what

- **Partner A (name):** Story and Scene, publishing, story list, story editor, scene editor. Rule 3.
- **Partner B (name):** Choice and Playthrough, choice editor, player. Rule 2.

## Not done yet

Partner A's part: the stories and scenes API, publishing, and their screens.

## Decisions (Partner B)

- **Named relations:** Choice points at Scene twice (`fromScene`, `toScene`). Without names,
  Prisma cannot tell them apart and refuses the schema.
- **Illegal move = 409, not 400:** the request is well written, but it conflicts with the current
  state. The same request would be fine from another scene. 400 is for bad input.
- **The current scene is in the database.** If the browser sent it, a player could type a number
  and jump to the ending.
- **onDelete:**
  - Scene -> its choices (in and out): Cascade. A choice missing one end means nothing.
  - Scene or Story -> playthroughs: Cascade. You cannot be on a scene that is gone; the play then answers 404.
  - Story -> scenes: Cascade. A scene belongs to its story.
  - Start scene -> story: SetNull. Deleting a scene must not delete the whole story.
- **Start scene = `startSceneId` on Story:** a story can only have one, with no extra code.
  Cost: it is optional, and a second (named) relation.
- **Two fast clicks:** the move only happens if the play is still on the scene that was checked.
- **Unpublished stories can be played**, so the author can preview.
