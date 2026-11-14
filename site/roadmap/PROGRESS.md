# Roadmap: implementation progress

Status of the work on [SPEC.md](SPEC.md), which is the source of truth for behaviour.

## Status

| Step | Scope                          | Status |
|------|--------------------------------|--------|
| 1    | Skeleton, data and editor      | done   |
| 2    | Graph                          | open   |
| 3    | Selection, keyboard and finish | open   |

## Done in step 1

Checklist items 1, 2, 4, 5, 8, 9, 10 and 11 pass (tested in the browser against a throwaway server).

All code is in `script.js`, one ES module, no exports:

- `doc`, `persist`: from `store('roadmap', {schemaVersion: 1, goals: []})`.
- `update(fn)`: runs `fn(doc)`, calls `persist()` and `render()`. Every change goes through it.
- `render()`: calls `renderGoals()`, and `renderEditor()` if the editor is open.
- `renderGoals()`: **the temporary list; step 2 replaces its body with the graph.** It fills `#graph` (the graph card) with `.goals` > `goalCard(g)` buttons, or with the empty state.
- `goalCard(g)`: builds one card, a `<button class="goal">` (plus class `done`), with `data-id`, status icon, `.title` (3-line clamp) and the notes icon `.notes`. Its click calls `openEditor(g.id)`. Reusable for the graph.
- `sel`: id of the selected goal, or `null`. It stays set after the editor closes; only deleting the goal clears it. Nothing styles it yet (step 3).
- `openEditor(id, selectTitle)`: sets `sel`, shows the dialog, renders.
- The editor's `close` listener focuses `.goal[data-id=sel]`. Keep that selector working, or change the listener.
- `ignored`: `Set` of `"fromId>toId"` strings, the cycle-closing connections found on load. **The layout in step 2 must skip these.** They stay in `contributesTo`.
- `checkDoc()`: the load check of SPEC §4. After it, every goal has a string `id`, `title` and `description`, a `status` of `open` or `done`, and a clean `contributesTo` array.
- Helpers: `goalOf(id)`, `titleOf(g)` (title, or "Untitled goal" if blank), `supportersOf(g)`, `addable(g)` (SPEC §6.3), `linksIn(text)`, `el(tag, props, ...children)`.
- `createGoal(target?)`, `deleteGoal(goal)`.
- `pending`, `failed`: save state for the "leave page?" prompt.

## Files

- `index.html`: page, with the header (New goal, theme toggle), the notice card `#notice`, the graph card `#graph` and the editor dialog `#editor` (fields `#edTitle`, `#edDone`, `#edDesc`, `#edLinks`, `#edTargets`, `#edAdd`, `#edSupporters`, `#edAddSupport`, `#edDelete`, `#edClose`).
- `style.css`: notice, goal cards (`.goal`), empty state, editor dialog (`dialog.modal`).
- `script.js`: everything else (see above).
- `SPEC.md`, `PROGRESS.md`.

Outside `roadmap/`: the launcher entry in `site/index.html`.

## Decisions

- The load check also repairs things SPEC §4 doesn't list: a `goals` that isn't an array, entries that aren't objects, missing or wrong-typed fields, an unknown status (becomes `open`), and missing or duplicate goal IDs (get a new UUID). All but the field defaults are listed in the notice.
- The cycle check walks goals in `goals` order, depth-first along `contributesTo`. The connection that leads back into the current path is the ignored one.
- An open card has a `--soft` border, because `--line` is too faint on `--card` in both themes. A done card has a `--sage` fill and a `--sage-ink` border.
- The notes icon is `≡`, the status icons are `○` and `✓`. No colours were added to `theme.css`.
- A goal with a blank title shows as "Untitled goal"; the stored title stays blank.
- Trailing punctuation (`.,;:!?)]`) is cut from the links listed under the description.
- If the first load failed, edits also trigger the "leave page?" prompt, because `persist()` answers `false`.
- The column still has the hub's default width. The wider column of SPEC §6 belongs to step 2.

## Open questions

None.

## Testing notes

- Recipe: `site/practice/PROGRESS.md`, "Testing without touching real data", with `/roadmap/`.
- Seed with a `POST /api/data` that has the header `Origin: http://127.0.0.1:8001`.
- Stub `window.confirm` before deleting. Abort `**/api/data` requests to simulate the hub being down.
- A page with a failed save shows a `beforeunload` dialog when you navigate away; accept it.
