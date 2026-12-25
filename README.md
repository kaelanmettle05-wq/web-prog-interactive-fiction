# Interactive Fiction

Write and play branching "choose your own adventure" stories.
Node + Express, SQLite through Prisma 7, vanilla JavaScript (no framework).

## Run it (from a clean clone)

    npm install
    npm run setup     # generates the Prisma Client, creates the database, adds a seed story
    npm start         # then open http://localhost:3000

Tests (after `npm run setup`): `npm test`

## Video

Demo and answers to the defence questions: https://drive.google.com/file/d/1pI56wGPWDIqKTQ3qARZMT4tJ4QTq4fv9/view?usp=sharing

## The screens

| Screen | Address |
|---|---|
| Story list (search, filter, pages, create) | `/` |
| Story editor (fields, start scene, scenes, publish, delete) | `/story.html?id=1` |
| Scene editor (title, text, ending, choices) | `/scene.html?id=1` |
| Player | `/player.html?story=1` |

Two seed stories are included: The Lighthouse (8 scenes) and The Clockmaker's House (15 scenes, 4 endings).

Every screen shows the three states: a message while the request runs, the result, and a readable error.

## Who did what

- **Ines Hammoutene (Partner A):** Story and Scene models, stories and scenes API, pagination and
  filters, publishing and **rule 3** (graph validation), story list, story editor, scene editor,
  their tests.
- **Kaelan Mettle (Partner B):** Choice and Playthrough models, choices API and **rule 1**, plays API
  and **rule 2** (move legality), choice editor, player, their tests.

Each of us touched Prisma, Express, the DOM and fetch.

## Level reached: 18

- **Level 10 to 13:** full CRUD on stories and scenes, choices created and deleted, correct status
  codes, server-side validation shown on screen, a final 404 layer then the error handler, `res.ok`
  checked in one `api()` helper that never parses a 204.
- **Level 16:** Playthrough stores the current scene in the database, rule 1 and rule 2 hold,
  Prisma errors mapped in one place (P2002 → 409, P2025 → 404), unit and HTTP tests pass.
- **Level 18:** rule 3 checks reachability and dead ends and names the scenes; tests cover all three
  rules; the list is paginated with `perPage` capped at 50.

## Decisions

**Start scene: `startSceneId` on Story.** The database itself guarantees a story has at most one
start, with no extra code. The cost: a second relation between Story and Scene, so both relations
need names, and the field must be optional, because a new story exists before any scene does
(chicken-and-egg). The first scene added to a story becomes its start automatically. Changing the
start scene checks that it belongs to the same story (400 otherwise).

**Why the relations are named.** Story and Scene are linked twice (`StoryScenes`: the scenes of a
story, `StoryStart`: its start scene), and Choice points at Scene twice (`ChoiceFrom`, `ChoiceTo`).
With two relations between the same models, Prisma cannot tell which list goes with which field,
and refuses the schema until each pair has a name.

**Why an illegal move is 409, not 400.** The request is well written: a real choice id, valid JSON.
It conflicts with the current state of the playthrough; the same request would be fine from
another scene. 400 means "your input is malformed", 409 means "it clashes with the state".
A refused publication is 409 for the same reason.

**The server owns the game state.** The current scene is stored in Playthrough. The browser only
sends the choice id. If it sent the scene it is on, a player could type a number and jump to the
ending. A move only happens if the play is still on the scene that was checked, so two fast clicks
cannot both count.

**onDelete, relation by relation:**
- Story → its scenes: **Cascade.** A scene cannot exist without its story.
- Story start scene → Scene: **SetNull.** Deleting the start scene must not delete the story; the
  story simply has no start, and rule 3 refuses to publish until a new one is chosen.
- Choice → from scene and to scene: **Cascade.** Deleting a scene that choices point at removes those
  choices: a choice with one end missing means nothing. This is our deliberate answer to "deleting a
  scene other choices point at" (the alternative was Restrict and a 409).
- Playthrough → Story and → current Scene: **Cascade.** A play on a deleted scene cannot continue;
  it then answers 404.

**Rule 3 (publishing).** The graph is walked breadth-first from the start scene, following choices.
Every scene not visited is unreachable. Every scene with no choice that is not marked as an ending
is a dead end. Each scene and each choice is looked at once, so the cost grows with
scenes + choices: a 200-scene story is instant. The check is a pure function (`src/graph.js`),
so it is unit-tested without a database. Creating a story never reads `published` from the body,
so nobody can skip the check.

**Other choices.**
- `req.params` and `req.query` are strings: ids go through `parseId`, `published` must be `true` or `false`.
- `storyId` is never read from a request body when the server already knows it (it comes from the URL
  or from the record).
- Unpublished stories can be played, so an author can preview before publishing.
- Editing a published story does not unpublish it.

## Tests

`npm test` runs `tests/rules.test.js` (rules 1 and 2, choices, plays) and `tests/stories.test.js`
(rule 3, stories and scenes, pagination). Breaking rule 2 makes the two rule-2 tests fail; breaking
rule 3 makes the two rule-3 tests fail.

## What does not work / known limits

- No authentication, by design (out of scope).
- Tests use the same database as the app (`dev.db`); they clean up the stories they create.
