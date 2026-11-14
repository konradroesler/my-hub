# Roadmap: implementation progress

Status of the work on [SPEC.md](SPEC.md), which is the source of truth for behaviour.

## Status

| Step | Scope                          | Status |
|------|--------------------------------|--------|
| 1    | Skeleton, data and editor      | done   |
| 2    | Graph                          | done   |
| 3    | Selection, keyboard and finish | open   |

## Done in step 1

Checklist items 1, 2, 4, 5, 8, 9, 10 and 11 pass (tested in the browser against a throwaway server).

All code is in `script.js`, one ES module, no exports:

- `doc`, `persist`: from `store('roadmap', {schemaVersion: 1, goals: []})`.
- `update(fn)`: runs `fn(doc)`, calls `persist()` and `render()`. Every change goes through it.
- `render()`: calls `renderGoals()`, and `renderEditor()` if the editor is open.
- `renderGoals()`: fills `#graph` with the graph (step 2), or with the empty state.
- `goalCard(g)`: builds one card, a `<button class="goal">` (plus class `done`), with `data-id`, status icon, `.title` (3-line clamp) and the notes icon `.notes`. Its click calls `openEditor(g.id)`. Reusable for the graph.
- `sel`: id of the selected goal, or `null`. It stays set after the editor closes; only deleting the goal clears it. Nothing styles it yet (step 3).
- `openEditor(id, selectTitle)`: sets `sel`, shows the dialog, renders.
- The editor's `close` listener focuses `.goal[data-id=sel]`. Keep that selector working, or change the listener.
- `ignored`: `Set` of `"fromId>toId"` strings, the cycle-closing connections found on load. The layout skips these. They stay in `contributesTo`.
- `checkDoc()`: the load check of SPEC §4. After it, every goal has a string `id`, `title` and `description`, a `status` of `open` or `done`, and a clean `contributesTo` array.
- Helpers: `goalOf(id)`, `titleOf(g)` (title, or "Untitled goal" if blank), `supportersOf(g)`, `addable(g)` (SPEC §6.3), `linksIn(text)`, `el(tag, props, ...children)`.
- `createGoal(target?)`, `deleteGoal(goal)`.
- `pending`, `failed`: save state for the "leave page?" prompt.

## Done in step 2

Checklist items 3, 6 and 13 pass. 150 generated goals (205 connections): no overlaps, about 14 ms per full redraw.

- `structure()`: returns `{groups, alone, links}`. `groups`: one list of rows per connected group, top row first, each row ordered left to right. `alone`: the standalone goals. `links`: `{from, to, via}` per connection, without the `ignored` ones.
- **Passes:** a row can also hold `{pass: true}` placeholders, one per row a connection skips (`via`, bottom up). They are `PASS_W` wide and give the line its own lane. Filter them out (`!item.pass`) wherever only goals are wanted.
- `orderRows(rows, above, below)`: the two ordering sweeps, in place.
- `renderGoals()`: builds `#graph` > `.scroller` (scrolls sideways) > `.canvas` (sized by JS) > `svg.links` + the cards. It measures the cards, then sets `left`/`top`, then draws the paths. It keeps the scroller's `scrollLeft` across redraws.
- **For step 3:** every connection is a `<path class="link">` with `data-from` and `data-to` (goal ids); every card is `.goal[data-id]`. The cards' DOM order is already the layout order (group by group, row by row, left to right, standalone last), so Tab order is done. "Empty graph space" is a click whose target is `.canvas`, `.scroller` or `#graph`.
- Constants at the top of the graph section: `GAP_X`, `GAP_Y`, `GROUP_GAP`, `PASS_W`, `PAD`. The card width is read from the first card (180 px, 140 px at phone width, set in `style.css`).
- A `resize` listener redraws when the window width changes.

## Files

- `index.html`: page, with the header (New goal, theme toggle), the notice card `#notice`, the graph card `#graph` and the editor dialog `#editor` (fields `#edTitle`, `#edDone`, `#edDesc`, `#edLinks`, `#edTargets`, `#edAdd`, `#edSupporters`, `#edAddSupport`, `#edDelete`, `#edClose`).
- `style.css`: column width, graph (`.scroller`, `.canvas`, `.links`), notice, goal cards (`.goal`), empty state, editor dialog (`dialog.modal`).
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
- Connections that skip rows get lanes ("passes", now in SPEC §6.1). Without them such a line ran behind the cards in between.
- Rows of a group are each centred on the group's middle; there is no finer horizontal placement (a parent is not forced to sit exactly above its supporters).
- Cards in a row are top-aligned and keep their own heights.
- All connections into a goal end at the same point, the middle of its bottom edge.
- Standalone goals form a left-aligned grid that is centred as a block.
- The ordering sweep uses positions counted in slots from the row's middle, not pixels.

## Open questions

None.

## Testing notes

- Recipe: `site/practice/PROGRESS.md`, "Testing without touching real data", with `/roadmap/`.
- Seed with a `POST /api/data` that has the header `Origin: http://127.0.0.1:8001`.
- Stub `window.confirm` before deleting. Abort `**/api/data` requests to simulate the hub being down.
- After a test navigates, wait a moment before reading `document.activeElement`: the dialog's `close` event (which moves the focus) fires asynchronously.
- A page with a failed save shows a `beforeunload` dialog when you navigate away; accept it.
