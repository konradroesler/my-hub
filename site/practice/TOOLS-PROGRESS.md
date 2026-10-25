# Practice tools: implementation progress

Work log for [TODO.md](TODO.md). Newest step last. File descriptions are in PROGRESS.md → Files.

## Status

| Step | Scope | Status |
|---|---|---|
| 1 | Restructure js/ | done |
| 2 | Audio core, tools host and metronome | done |
| 3 | Tool defaults per exercise | done |
| 4 | Drone | not started |
| 5 | Playback for transcription | not started |
| 6 | Chord progression player | not started |

## Step 1: restructure js/

- **Built:** no behaviour change. Modules moved with `git mv` into the layout from TODO.md:
  - `js/script.js` (unchanged place; `index.html` still loads `js/script.js`)
  - `js/views/`: library, exercise, exercise-history, routines, routine, review, player, history
  - `js/dialogs/`: modal, exercise-form, log-entry, import
  - `js/model/`: storage, session, types, config, tags
  - `js/ui/`: util, picker, snippet, filter
- **Interfaces:** unchanged. Imports are relative: `./x.js` within a folder, `../model/x.js` across. JSDoc types: `import('../model/types.js').Exercise` (from `script.js`: `./model/types.js`).
- **Data:** none.
- **Decisions:**
  - Kept the planned layout as is. `ui/picker.js` imports `matchesSearch` from `views/library.js` (a ui → views import); left alone since the step is purely mechanical. Move `matchesSearch` to `ui/` or `model/` if it gets in the way.
  - `js/tools/` not created yet (step 2).
  - Fixed stale facts in PROGRESS.md while updating Files: `SCHEMA_VERSION` is 4 (said 3), migrate runs 1 → 4, and the test-server recipe now patches `PORT = 8000` (server.py has a `PORT` constant now).
- **Tested:** on the throwaway server (port 8001) with seeded data: library (search), exercise detail (snippet, history chart), new/edit form, import dialog (preview), log entry editor, routines, routine editor, review, ad-hoc builder, player running (snippet, `body.playing`), pause, leave → banner → resume, stop → summary, history. Data saved as expected. Console: no errors (only the favicon 404). Dark theme at 375 px: no horizontal scroll.
- **Not done / known issues:** auto-advance and a completed (not stopped) summary weren't clicked through; no code in them changed besides import paths, which all resolve (checked with a script).

## Step 2: audio core, tools host and metronome

- **Built:** in the player, a "metronome" chip under pause/stop opens a panel: play/stop, bpm (− field +, 20–300, default `suggestedBpm` else 80), beats per bar (select 1–12, default 4, first beat accented if ≥ 2), beat dots, volume. SPEC §13 (new), §7 and §10 updated.
- **Interfaces:**
  - `audio.js`: `audioContext(): Promise<AudioContext>`, `openChannel(gain): GainNode`, `closeChannel(g)`, `ramp(param, value)` (`setTargetAtTime`, `RAMP` = 15 ms), `releaseAudio()`, `loadSample(url): Promise<AudioBuffer>` (unused so far).
  - `scheduler.js`: `createScheduler(ac, onBeat(time, beat), bpm = 120)` → `{start(), stop(), setTempo(bpm), running(), tick()}`; `LOOKAHEAD` = 0.12 s, ticks every 25 ms from one shared Worker. Tempo change: next beat = last beat + new period, or `now + 0.05` if that's past. Missed beats (stall) are skipped.
  - Tool interface in `registry.js`. **Differs from TODO.md:** no `ctx.out`; `ctx.audio()` resolves to `{ac, out}` (the channel is created on the first call, from a gesture), and never resolves once the tool is closed. Reason: creating the context at mount (no gesture) leaves it suspended and logs a Chrome warning; step 3 mounts default tools without a gesture.
  - `mount(el, settings, ctx)` fills only the tool's controls; the host adds the name and the volume slider and owns the channel gain. Children of `el` with class `toolhead` go on the header line on phones (the metronome's dots).
  - `host.js`: `createToolHost()` → `{el, load(exercise: {suggestedBpm}, defaults = {}), pause(), resume(), destroy()}`. `defaults` is `{[toolId]: settings}`; each key opens that tool (step 3 passes `exercise.tools`). `resume()` restarts only the tools `pause()` stopped that are still open and silent.
  - Metronome `settings()` → `{beatsPerBar}`; reads `settings.beatsPerBar` (integer, clamped to 1–12). Exports `BPM_MIN`, `BPM_MAX`, `BEATS_MAX`.
  - Tool buttons use `data-m` (not `data-act`, which the player's click handler on `#plMain` uses for toggle/stop).
- **Data:** none in `data.json`. `localStorage['practice.toolVolume.<id>']` = slider value 0–1 (gain = value², default 0.7).
- **Decisions:**
  - Clicks are synthesized (three damped inharmonic partials + a 1 ms noise burst, 80 ms, 880 Hz / accent 1320 Hz), rendered once into AudioBuffers; no sample vendored. To use a sample, decode it with `loadSample()` in `sounds()` in `metronome.js`.
  - Stopping cancels clicks scheduled but not started; a sounding click rings out. Closing a tool fades its channel and disconnects it after ~120 ms. Leaving the player suspends the context.
  - A tool may run while the session is paused; resume doesn't stop it.
  - Master gain 0.8, compressor threshold −6 dB, ratio 12 (limiter). Max click level at full volume is 0.72, so it can't clip.
  - SPEC: the tools section is §13; §7.1 lists the tools under the controls; §1 lists Web Audio and Workers.
- **Tested** (throwaway server, Chromium): scheduler alone at 20/60/120/200/300 bpm, every interval exactly 60/bpm (error < 1e-15) and each beat handed out ≥ 50 ms ahead; 3 runs × 30 random tempo changes: every interval on the new grid or placed right at the change, none doubled, none after stop. In the app: tempo change while playing, pause/resume (space and button), stop with a click queued (cancelled), close via chip (fade + disconnect), volume ramp and restore, auto-advance (stops and closes, same host node), reload (paused, nothing open), leave → banner → resume (no tools), session stop, context suspended after leaving. Click buffers: peak 0.9/0.6, start and end at 0. No console errors. Light and dark, 1100 px (one line) and 375 px (two lines, no horizontal scroll).
- **Not done / known issues:** a background tab wasn't tested directly (the Worker ticks it). The completed-session path uses the same teardown as stop but wasn't run with the metronome. `loadSample()` is untested.

## Step 3: tool defaults per exercise

- **Built:** exercise form "tools" row (checkbox per tool, metronome: beats per bar below it when ticked), detail facts line "tools metronome 3/bar", import field `"tools"` (shown in the preview), and the player opens the exercise's default tools at every item start (silent). SPEC §4.1, §4.3, §5.1, §5.2, §12, §13.2, §13.3 updated.
- **Interfaces:**
  - `ToolDef` gained (in `registry.js`): `formFields(settings) → html` (controls marked `data-tf`), `readForm(el) → raw settings`, `validate(raw) → {settings?, errors: string[]}` (`settings` only without errors, stripped to non-default fields, so `{}` = defaults; used by form and import), `describe(settings) → string` ("" for defaults).
  - `registry.js`: `checkTools(raw) → {tools?, errors}` (null/undefined → `{}`; non-object, unknown id or invalid settings → errors, prefixed with the tool id; `tools` in chip order). `describeTools(tools) → "metronome 3/bar · …"` (unknown ids skipped; "" if none known).
  - `ui/util.js`: `isObject(v)` (moved out of `import.js`, so tools can use it without a registry ↔ tool import cycle).
  - Player: `tools.load({suggestedBpm}, ex?.tools ?? {})`.
  - Form: `#fTools` holds `[data-tooldef=<id>]` blocks with `[data-tool-on]` checkbox and `.toolfields`.
- **Data:** `schemaVersion` 5; `Exercise.tools: {[toolId]: settings}`. Migration 4 → 5 adds `tools: {}` to every exercise. New and imported exercises get `tools`. Metronome settings: `{beatsPerBar?: 1–12}` (4 is left out); `bpm` is rejected with a hint (tempo = `suggestedBpm`).
- **Decisions:**
  - **Auto-start (asked, answered by the user):** default tools open silent; nothing starts by itself. Recorded in SPEC §13.2.
  - Import: invalid tool settings (bad value, unknown setting) are errors too, not just unknown tool ids, so a typo doesn't silently turn into the defaults.
  - Unchecking a tool in the form only hides its fields; the settings aren't saved. Unknown tool ids in stored data are ignored (host, detail) and dropped when the form saves.
  - Validation returns only non-default fields, so changing a tool's default later changes every exercise that didn't override it.
- **Tested** (throwaway server, Chromium): migration of a version 4 document (other top-level key intact); form: tick + 3/bar, re-open shows it, 4 → `{metronome: {}}`, untick → `{}`, new exercise, unknown id dropped on save; `checkTools` with 13 valid/invalid inputs; import with valid, `{}`, unknown id, bad value, non-object and missing `tools` (preview and saved data); player: item 1 opens metronome at 3/bar and the suggested 96 bpm, silent; play; auto-advance closes it and opens item 2's defaults; reload mid-session opens paused with defaults, silent. Detail with only an unknown id shows no tools line. Form and detail in light and dark at 375 px, no horizontal scroll. No console errors (favicon 404 only).
- **Not done / known issues:** the form's metronome field is a select, so its validation error path is only reachable from import. Step 4 must add `formFields/readForm/validate/describe` to the drone.

## Open questions

None.
