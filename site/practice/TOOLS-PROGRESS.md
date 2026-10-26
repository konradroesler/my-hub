# Practice tools: implementation progress

Work log for [TODO.md](TODO.md). Newest step last. File descriptions are in PROGRESS.md → Files.

## Status

| Step | Scope | Status |
|---|---|---|
| 1 | Restructure js/ | done |
| 2 | Audio core, tools host and metronome | done |
| 3 | Tool defaults per exercise | done |
| 4 | Drone | done |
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

## Step 4: drone

- **Built:** a "drone" chip after "metronome". Panel: play/stop, per note a pitch select (C … B, ♯/♭ shown) and an octave select (1–5), × per note (when > 1), + (adds the first of 5th, octave, 3rd, … above the first note not yet there; hidden at 4 notes). Form: a text field "notes" ("D3 A3"). Detail and import preview: "drone D3 A3". SPEC §4.3, §5.1, §10, §12.1, §13 intro and §13.4 (new) updated.
- **Interfaces:**
  - `drone.js` exports `drone` (ToolDef), `OCTAVE_MIN`, `OCTAVE_MAX`, `MAX_NOTES` (4). Module-internal: `parseNote(s) → midi | null` (letter, optional `#`/`b`/`♯`/`♭`, optional octave; no octave → A2…G♯3), `noteName(midi)` ("Bb2", "F#3"; spelling fixed by `NAMES`).
  - `settings()` → `{notes: string[]}`. Tool buttons use `data-d` (+ `data-i` = note index).
  - `button.pill.toolplay` (was `.mplay`) is the shared play/stop button style; the metronome uses it too.
  - On phones, the drone's + button has class `toolhead` (header line); `.dnotes` is `display: contents` so the notes flow next to play.
- **Data:** `Exercise.tools.drone = {notes?: string[]}`: 1–4 different notes, normalised to `noteName()`; `["C3"]` (the default) is stored as `{}`. Import accepts `"D"`, `"a3"`, `"E♭2"`; errors: not a note / out of C1…B5, duplicate, not a list / 0 or > 4 notes, unknown setting. No migration (still schema 5).
- **Decisions:**
  - **Synthesized, not sampled** (tried first, as planned; it sounds warm enough and needs no files): per note 3 sawtooths (−7/0/+7 cents, panned −0.4/0/+0.4) + a sine, staggered starts so peaks don't line up; all notes → one lowpass (1300 Hz, Q 0.5, LFO 0.11 Hz ± 350 Hz) → channel. To try a sample, replace `voice()`.
  - Gains use `setTargetAtTime` with their own constants (attack τ 0.1, release τ 0.15, change/add/remove τ 0.06), not `audio.js`'s `ramp()` (15 ms, and it reads the module's context, which breaks offline renders). Add/remove move all notes with the same τ, so the per-note gains always sum to `LEVEL`; a slower release on remove overshot by ~15%.
  - Level: `LEVEL` 1.7 shared as 1.7/n per note. A single note peaks at ≤ 0.50 × its gain (measured C1…B5; worst E1), so any combination stays ≤ 0.85 at full volume, before master gain and limiter.
  - `destroy()` cuts all voices, including ones still fading, at +150 ms (`CUT`), hidden by the host's channel fade. With the full 1.5 s release they froze when leaving the player suspended the context at 300 ms.
  - Tuning `A4 = 440` is a constant in `drone.js`, not `config.js` as TODO.md suggested, because tools must not import `model/`.
  - Default note C3 (TODO.md didn't name one). Duplicates are allowed in the panel but rejected in stored settings.
  - Also fixed for both tools: `.toolname` min-width 7.5em so controls line up below "metronome"; `.toolvol` has `margin-left: auto` so a wrapped slider stays right.
- **Tested** (throwaway server, Chromium):
  - Offline renders (48 kHz, stereo, channel gain 1): peaks for single notes C1…A5, 2- and 4-note low clusters, a 9 s sequence (add ×3, pitch change, octave change, remove ×2, stop, destroy). Max 0.843; first/last sample 0; silent after stop. At every event, the largest sample step is no larger than the steady signal's. A render diffed against one without the event changes smoothly from 0 at the event.
  - App: import (4 valid, 6 invalid cases), form (prefill, "g2, d3 bb3" → `["G2","D3","Bb3"]`, invalid note error, empty → `{}`, untick → removed), detail line, player opens defaults silent, space pause/resume with metronome + drone (both stop, both restart; a tool started while paused keeps running), auto-advance while sounding (all 9 oscillators ended, next item's drone open, silent), reload (paused, defaults, silent), stop (all oscillators ended, context suspended). No console errors except favicon 404. Light and dark at 1100 px (1 line up to 3 notes; 4 notes wrap the volume) and 375 px (2 lines up to 2 notes, 3 lines for 3–4; no horizontal scroll), plus the form at 375 px.
- **Not done / known issues:** the sound wasn't heard (can't be). If it sounds thin or buzzy, tune `PARTS`, `CUTOFF` and `LEVEL` in `drone.js`.

## Open questions

None.
