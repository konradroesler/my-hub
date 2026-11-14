# Goal Roadmap: Spec

An applet of the hub, in `site/roadmap/`. The hub's rules in the repo's `CLAUDE.md` apply: storage, design, themes and security. This spec only adds what is specific to the roadmap. How to build it is laid out in §11, and the progress is documented in `PROGRESS.md` (§12).

## 1. Purpose

A single page where I write down my goals, describe how I plan to reach each one, and connect goals that feed into bigger ones.

It is a tool for thinking and structuring, not a project manager. Writing and structure come first. Tracking is kept to a minimum.

Example:

```
              Work as a data scientist
                         ▲
            Get a data science internship
                 ▲                  ▲
            Polish CV     Build a portfolio project

Learn Spanish   (standalone goal, connected to nothing)
```

## 2. Principles

- **There is one concept: the goal.** A big goal and a small step are the same thing. A goal is only "big" because other goals contribute to it.
- **"How" is answered in two ways.** The *description* explains the plan in prose. *Supporting goals* break the plan into parts. Neither is required.
- **There is one kind of connection: "contributes to".** Connections have no types, labels or weights.
- **Writing comes first.** The description field is roomy and always one click away.
- **Tracking is minimal.** A goal is open or done, nothing else.
- **A feature is only added when it is clearly needed.** Section 9 lists what was left out on purpose.

## 3. Concepts

### Goal

| Field           | Type                   | Notes                                                                 |
|-----------------|------------------------|-----------------------------------------------------------------------|
| `id`            | string                 | UUID from `crypto.randomUUID()`. Never changes, so renaming is safe.  |
| `title`         | string                 | Short. Shown on the card.                                             |
| `status`        | `"open"` \| `"done"`   | Set by hand. New goals are `open`.                                    |
| `description`   | string                 | Free text of any length. This is where the "how" goes.                |
| `contributesTo` | string[]               | IDs of the goals this one helps to reach.                             |

### Contributes to

- `A.contributesTo` contains `B` means that reaching A helps reach B.
- A goal can contribute to several goals, and any number of goals can contribute to one goal.
- **Cycles are not allowed.** The editor never offers a connection that would create one (see 6.3).
- A goal that contributes to nothing is a **top goal**. A goal with no connections at all is fine. It is simply a standalone top goal.

### Status

| Status | Meaning                                       | Look                                    |
|--------|-----------------------------------------------|-----------------------------------------|
| `open` | Not reached yet, whether planned or under way | Outlined card with an empty circle (○)  |
| `done` | Reached                                       | Card filled with `--sage`, check (✓)    |

Nothing is computed from status. No goal is "locked" and there is no progress percentage. Each status has its own icon, so colour is never the only cue. A goal I decide against is deleted, or its description says so.

## 4. Data

The roadmap is stored like every hub applet: under its own top-level key, **`data.roadmap`**, in the hub's shared `data/data.json` (see "Persistent data" in `CLAUDE.md`). The app reads and writes no other key and stores no attachments.

```json
{
  "roadmap": {
    "schemaVersion": 1,
    "goals": [
      {
        "id": "0b6f1c9e-3d2a-4f7e-9c41-6a8e2d5b7f10",
        "title": "Get a data science internship",
        "status": "open",
        "description": "Target: marketing-analytics companies.\nNeed: portfolio + clean CV.",
        "contributesTo": ["e47a2d18-95c3-4b0f-8e6d-1f2c3b4a5d69"]
      },
      {
        "id": "e47a2d18-95c3-4b0f-8e6d-1f2c3b4a5d69",
        "title": "Work as a data scientist",
        "status": "open",
        "description": "",
        "contributesTo": []
      }
    ]
  }
}
```

- `schemaVersion` is the format version. If the format ever changes, older documents are migrated on load, one version after the other, and saved. There are no migrations yet.
- The **empty document** is `{"schemaVersion": 1, "goals": []}`. The app starts from it when `data.roadmap` is missing (first run).
- The order of `goals` has no meaning, because the layout is computed. New goals are appended.
- **On load the data is checked, and the app warns instead of crashing:**
  - IDs in `contributesTo` that don't exist are dropped.
  - Duplicate IDs in `contributesTo` are removed.
  - A goal can't contribute to itself, so such entries are removed.
  - If a hand-edited file contains a cycle, the connection that closes it is ignored for the layout and the warning names it.

  The fixes are made in memory and saved with the next edit. A small notice card above the graph lists what was fixed.
- Unknown fields on the document or on goals are kept when saving. The code changes goals in place and never rebuilds them from the known fields. This lets the format grow without data loss.

## 5. Saving

The app saves through `store()` in `base.js`, like the other applets:

```js
const [doc, persist] = await store('roadmap', {schemaVersion: 1, goals: []});
```

- Every edit calls `persist()` (through `update()`, §7). `store()` does load → replace `data.roadmap` → save, never runs two writes at once, and folds edits made during a write into the next one. So text fields can save on every `input` event without an extra debounce.
- If a save fails, `store()` shows the hub's "hub offline · changes not saved" notice. The edits stay in memory, and the next edit saves them all, because every save writes the whole `data.roadmap`.
- If the first load fails, `store()` never saves, so an empty roadmap can never overwrite the real one. The page then shows the empty state together with the "hub offline" notice.
- While a save is pending or the last one failed (tracked from the promise `persist()` returns), closing the tab triggers the browser's "leave page?" prompt.
- Single user, last write wins, like the rest of the hub. An edit made on another device shows up after a reload.

## 6. Screen

The page follows the hub's applet design (`CLAUDE.md`, "Applet design"):

- The header comes from `template.html`: back link, the title "roadmap" and the theme toggle. It also holds a **New goal** button.
- Below it, in the centered column, are the load notice card (§4, only when something was fixed) and one card that holds the graph.
- The column is wider than the hub default (`main` max width about 1000 px), because trees grow sideways.

### 6.1 Graph

**Layout** is computed on every render. Positions are never stored and cards can't be dragged.

- The flow runs bottom to top, like a tree with the big goal on top. **All top goals sit in the top row**, and the goals that contribute to them sit below.
- Row rule: if a goal's longest chain of "contributes to" steps up to a top goal is `d` steps, the goal sits `d` rows below the top row.
- Each connected group of goals is laid out separately and centred, and the groups are stacked vertically with a gap. Groups are ordered by the position of their earliest goal in `goals`.
- Standalone goals (no connections at all) come last, together, as many per row as fit.
- Within a row, goals are ordered by the average horizontal position of the goals they connect to in the neighbouring rows. Two sweeps of this (downwards, then upwards) are enough to remove most crossings.

**Cards:**

- A card has a fixed width (about 180 px, a bit narrower at phone width).
- It shows the status icon and the title, and looks as in §3. The title wraps to at most 3 lines, then is cut off with an ellipsis.
- A small notes icon appears when the description is not empty, so it's visible which goals are fleshed out.
- The description itself is not shown on the card.

**Connections:**

- Each connection is a curve from the top edge of the contributing card to the bottom edge of the target card, with an arrowhead at the target.
- All connections have one neutral colour (`--soft`).
- A connection that skips rows (A contributes to a goal more than one row up) gets its own narrow lane in each row it passes, next to the cards, so it is never hidden behind a card. The lanes take part in the row ordering like cards do.

**Selection:**

- Clicking a card selects it and opens it in the editor (6.2).
- The selected card gets a ring (`--lav-ink`).
- Every goal it contributes to (all the way up) and every goal that contributes to it (all the way down) stay at full strength, together with their connections. Everything else fades to about 40%.
- The selection stays when the editor closes, so the chain can be looked at. Clicking empty graph space or pressing `Escape` clears it.

**Scrolling:** the page scrolls vertically as usual. When a group is wider than the card, the graph area scrolls horizontally inside the card. The page itself never scrolls sideways, at phone width included. There is no zoom (browser zoom works).

**Empty state:** "No goals yet" and a **New goal** button, inside the graph card.

### 6.2 Editor

The editor is a modal `<dialog>` holding one card, over the `--backdrop` colour. At phone width it is full width. It edits the selected goal. Changes apply immediately, and saving is automatic (§5).

1. **Title**: a text input.
2. **Done**: a checkbox. Unchecked means `open`.
3. **Description**: a textarea that grows with its content. Line breaks are kept. Links (`http://…`, `https://…`) in the description are listed below it as clickable links that open in a new tab.
4. **Contributes to**: each target is a chip with a remove button. An **Add…** dropdown lists the goals that can be added (see 6.3).
5. **Supported by**: a read-only list of the goals that contribute to this one. Clicking one switches the editor (and the selection) to it.
   Below it is a **+ Add supporting goal** button. It creates a new goal that contributes to this one, switches the editor to it and focuses its title. This is the main way to break a goal down.
6. **Delete goal**: asks for confirmation first ("Goals that contribute to it stay, just disconnected."). It removes the goal and every connection to it, and closes the editor.

**Closing the editor:** the × button, `Escape`, or a click on the backdrop. Focus then returns to the card of the goal being edited.

### 6.3 Rules for adding connections

The **Add…** dropdown for goal A lists every goal except:

- A itself;
- goals A already contributes to;
- goals that already contribute to A, directly or indirectly. Adding one of these would create a cycle.

### 6.4 Creating goals

- **New goal** (header) creates a standalone goal with status `open` and the title "Untitled goal". It selects the goal, opens the editor and focuses the title with the text selected.
- **+ Add supporting goal** (editor) does the same, and the new goal contributes to the current one.

### 6.5 Keyboard

- `Tab` moves through the cards in layout order (group by group, row by row, left to right).
- `Enter` or `Space` opens the focused card in the editor.
- `Escape` closes the editor and returns focus to the card. A second `Escape` clears the selection.

## 7. Technical

- **Hub rules:** plain HTML, CSS and JS with no dependencies, no build step and no framework. All colours come from `site/theme.css`; a missing colour is added there, for both themes. Light and dark theme both work.
- **Files** in `site/roadmap/`:
  - `index.html`, copied from `site/template.html`;
  - `style.css`;
  - `script.js`, loaded with `<script type="module">`, because `store()` is awaited at the top level;
  - `SPEC.md` (this file) and `PROGRESS.md` (§12).

  Plus one entry in the launcher list in `site/index.html`: `{name: 'Roadmap', dir: 'roadmap', tint: 'sky'}`. `server.py` needs no changes.
- **One state object:** `doc`, the roadmap in memory, from `store()`.
  - Every change goes through one function, `update(fn)`. It runs `fn` on `doc`, calls `persist()` and calls `render()`.
  - `render()` redraws the graph and the open editor from `doc`. Redrawing everything on each change is fine at this size. The editor's fields are updated in place, not replaced, so the field being typed in keeps its focus and cursor.
- **Rendering:**
  - Cards are absolutely positioned `<button>`s inside a relatively positioned container.
  - One `<svg>` behind them draws all connections.
  - Card heights are measured before the rows are placed: each row is as tall as its tallest card. The connections are drawn last.
- **Targets:** current Firefox on desktop, plus a mobile browser for viewing and light editing. Must stay smooth up to about 150 goals.
- **Accessibility:**
  - Real buttons, inputs and labels.
  - A visible focus ring.
  - Text contrast of at least 4.5:1 in both themes.
  - Status is never shown by colour alone.

## 8. Acceptance checklist

1. [ ] With no `data.roadmap` in `data.json`, the page shows the empty state, and the first goal I create is saved under `data.roadmap`. No other key in `data.json` changes.
2. [ ] I can create a goal, give it a title, mark it done and write a description, and it is all still there after a reload.
3. [ ] I can make goal A contribute to goal B. A then appears below B, with a connection pointing up to B.
4. [ ] **+ Add supporting goal** creates a connected goal in one step.
5. [ ] The **Add…** dropdown never offers a connection that would create a cycle.
6. [ ] Standalone goals and separate groups are all visible and don't overlap.
7. [ ] Selecting a goal highlights its whole chain upward and downward.
8. [ ] Deleting a goal removes it and its connections, and nothing else.
9. [ ] With the server stopped, an edit shows "hub offline" and stays on the page. The first edit after the server is back saves everything.
10. [ ] If loading fails, nothing is saved, so the real roadmap is never overwritten.
11. [ ] A hand-edited `data.roadmap` with a missing ID, a duplicate, a self-connection or a cycle loads with a notice instead of crashing.
12. [ ] Every goal can be reached and opened with the keyboard, and `Escape` returns focus to its card.
13. [ ] Both themes are readable, and the page works at phone width (375 px) without the page scrolling sideways.

## 9. Out of scope (on purpose)

| Left out                                                                 | Why                                                                          |
|--------------------------------------------------------------------------|------------------------------------------------------------------------------|
| Node types (milestone, optional, phase)                                  | A goal is a goal. Its size shows in its connections.                         |
| Other connection types (requires, any-of, recommended, related)          | "Contributes to" covers the use case. More types mean more decisions per connection. |
| More statuses (planned, active, dropped)                                 | Open/done is enough. Anything finer goes in the description.                 |
| Computed states (locked/ready), "up next", progress percentages          | This is a planning tool, not a tracker.                                      |
| Dragging cards, stored positions, zoom                                   | Automatic layout plus scrolling is enough, and it removes a lot of code.     |
| Drag-to-connect                                                          | Connections are made in the editor, where cycles can be prevented.           |
| Search, filters, tags                                                    | Not needed at the size of one person's goals.                               |
| Dates and deadlines                                                      | Write them in the description for now.                                      |
| Markdown in descriptions                                                 | Plain text with line breaks and clickable links is enough to start.         |
| Undo/redo, history                                                       | Delete is confirmed. Everything else is easy to change back.                |
| Detecting conflicting saves from two devices                             | Single user. Last write wins, as everywhere in the hub.                      |
| Multiple roadmaps, users, sharing, offline editing                       | One page, one roadmap. Access is handled by the hub.                        |

## 10. Maybe later

Each of these would only be added once the need is real:

- An optional `due` date shown on the card.
- A short note on a connection explaining *how* A helps B.
- Light markdown in descriptions (lists, bold, links).
- "*n* of *m* supporting goals done" on goals that have supporting goals.

## 11. Implementation steps

The app is built in three steps, in order, one step per session. When told "implement step N", do only step N.

### How to work on a step

1. Read this spec and, from step 2 on, all of `PROGRESS.md`. Where PROGRESS.md records something that differs from this spec, PROGRESS.md wins.
2. Check that all earlier steps are marked done in PROGRESS.md. If one isn't, stop and tell the user.
3. Implement the step. Follow the style of the other applets (`site/todoboard/` is a small example): tabs, plain functions, colours only from `theme.css`.
4. Test against a throwaway copy of the server, never the real `data/`. The recipe is in `site/practice/PROGRESS.md`, "Testing without touching real data"; open `/roadmap/` instead of `/practice/`. Check both themes and phone width (375 px).
5. Update PROGRESS.md (§12). Update this spec wherever the step changed specified behaviour, so it stays the source of truth.
6. Don't commit unless asked. If asked, make one commit per step (`feat: roadmap step N, …`).

If something is unclear and not settled here, pick the simpler option and note it under "Decisions" in PROGRESS.md. If it is a real product question (how something should behave for me), note it under "Open questions" and ask instead of guessing.

### Step 1: skeleton, data and editor

- The files of §7 and the launcher entry.
- Storage with `store()` (§5), the load check and its notice (§4), `update()` and `render()`.
- Instead of the graph, a temporary plain list of goal cards (status icon and title). Clicking one opens the editor.
- The whole editor (§6.2), the connection rules (§6.3), creating goals (§6.4), the empty state and the "leave page?" prompt.
- **Done when** checklist items 1, 2, 4, 5, 8, 9, 10 and 11 pass.

### Step 2: graph

- Replace the temporary list with the graph of §6.1: row layout, groups, standalone goals, the ordering sweeps, cards, SVG connections, ignoring cycle-closing connections (§4) and horizontal scrolling inside the card. The wider column (§6).
- **Done when** checklist items 3, 6 and 13 pass, and about 150 generated goals still render smoothly.

### Step 3: selection, keyboard and finish

- Selection ring and chain highlight, and clearing the selection (§6.1).
- Keyboard (§6.5) and focus return after closing the editor.
- Accessibility pass (§7): focus ring, contrast in both themes, status not by colour alone.
- **Done when** the whole acceptance checklist (§8) passes. Tick its items in this spec.

## 12. Progress

`site/roadmap/PROGRESS.md` documents the progress of the implementation. It is created in step 1 and updated at the end of every step. The next step runs in a fresh session that only has the files to go on, so it records everything that session needs. Every session reads all of it, so it stays short: facts (names, signatures, shapes, choices) in bullet points, no narrative, and nothing this spec already says.

Structure:

```md
# Roadmap: implementation progress

Status of the work on SPEC.md, which is the source of truth for behaviour.

## Status

| Step | Scope                          | Status |
|------|--------------------------------|--------|
| 1    | Skeleton, data and editor      | done   |
| 2    | Graph                          | open   |
| 3    | Selection, keyboard and finish | open   |

## Done in step N

- What was built: functions, data shapes, anything the next step builds on.

## Files

- One line per file and its role.

## Decisions

- Choices this spec didn't fix.

## Open questions

- Product questions for the user. Ask, don't guess.
```

## 13. Open questions

None. The earlier ones are settled: the status is `open` or `done` (§3), the layout runs top to bottom (§6.1), and the roadmap is stored in the hub's `data.json` like every other applet (§4, §5). New questions go under "Open questions" in PROGRESS.md.
