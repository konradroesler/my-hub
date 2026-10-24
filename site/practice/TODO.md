# Practice app: practice tools (TODO)

Plan for the next feature of the practice app: **audio tools in the player** (metronome, drone, playback for transcription, chord progression player). It's split into steps that each fit one coding session. Do them in order and **one step per session**: when you're told "implement step N", do only step N.

## How to work on a step

1. Read only what the step needs. Don't read whole files "just in case":
   - **This file:** "How to work on a step", "Overall design" and your step. Skip the other steps.
   - **[TOOLS-PROGRESS.md](TOOLS-PROGRESS.md)** (exists from step 1 on): all of it. It records what earlier steps actually built, including interfaces and decisions that differ from this plan. **Where it differs from this file, TOOLS-PROGRESS.md wins.**
   - **[PROGRESS.md](PROGRESS.md):** the sections "Files", "Decisions" and "Testing without touching real data". Skip the "Done in step …" history.
   - **[SPEC.md](SPEC.md):** the headings (`grep -n '^#' SPEC.md`), then only the sections your step's **Read** line names, plus any section you're about to change.
   - **Code:** the files the step touches, and the existing files you need as a model for style. Look up other modules' exports with `grep` rather than reading them whole.

   The repo's `CLAUDE.md` is loaded automatically.
2. Check that all earlier steps are marked done in TOOLS-PROGRESS.md. If one isn't, stop and tell the user.
3. Implement the step. Follow the existing code style: plain ES modules, JSDoc types, tabs, the comment density of the existing files, colours only from `site/theme.css`, and the "Applet design" rules in `CLAUDE.md`.
4. Update [SPEC.md](SPEC.md) wherever the step changes specified behaviour (see "Spec changes" in each step). SPEC.md stays the source of truth for how the app behaves.
5. Keep the **Files** section of PROGRESS.md up to date for every file you add, move or change the role of. Keep the file descriptions there, not in TOOLS-PROGRESS.md.
6. Test as described under "Testing" below.
7. **Write your report in TOOLS-PROGRESS.md** (format below). The next step runs in a fresh session that only has the files to go on, so write down everything it needs.
8. Don't commit unless the user asks. If they do, make one commit per step (`feat: …` or `refactor: …`, like the existing history).

If something in a step is unclear and not settled here, pick the simpler option, write it under "Decisions" in TOOLS-PROGRESS.md, and mention it to the user. If it's a real product question (how something should behave for the user), put it under "Open questions" in TOOLS-PROGRESS.md and ask instead of guessing.

### TOOLS-PROGRESS.md format

Create it in step 1 with this structure, then add to it in each step. Every later session reads all of it, so keep it short: bullet points with facts (names, signatures, shapes, choices) and no narrative. Aim for at most ~40 lines per step. Don't repeat what TODO.md already says. Only record what's new or different.

```md
# Practice tools: implementation progress

Work log for [TODO.md](TODO.md). Newest step last. File descriptions are in PROGRESS.md → Files.

## Status

| Step | Scope | Status |
|---|---|---|
| 1 | Restructure js/ | done / in progress / not started |
| … | … | … |

## Step N: <title>

- **Built:** what now exists and works, from the user's point of view.
- **Interfaces:** module exports, the tool interface, data shapes, events. Give exact names and signatures so later steps can use them without reading every file.
- **Data:** schema changes, migrations, new keys or attachment names.
- **Decisions:** choices this plan didn't settle, and deviations from TODO.md (and why).
- **Tested:** what was tested, how, and in which themes and widths.
- **Not done / known issues:** anything left out or broken, and what the next step should know.

## Open questions

Questions for the user. Remove them once answered and record the answer under the step's Decisions.
```

### Testing

- Follow "Testing without touching real data" in PROGRESS.md: run a throwaway server copy on port 8001 with its own data dir. **Never** test against the real hub on port 8000.
- The Playwright browser tools are available for clicking through the UI, taking screenshots in both themes and checking 375 px width without horizontal scroll.
- You can't hear audio. Check timing by inspecting the scheduled event times (e.g. log the `AudioContext` times the scheduler produces and compare them to the expected beat grid), or render into an `OfflineAudioContext` and check the buffer (peaks at the expected sample positions, no clipping above 1.0). In the report, tell the user exactly what to listen for when they try it.

---

## Overall design (applies to all steps)

### Where the tools appear

- In the **player** (`view-play`), inside the player card, **between the controls (pause/stop) and the description**. Not on the summary screen, and not in the other views for now.
- The tools section has two parts:
  1. **A toggle row**: one chip per available tool (`<button class="chip" aria-pressed="true|false">`), in a fixed order: metronome, drone, playback, chords. Pressing a chip opens or closes that tool. It wraps at phone width and never scrolls sideways.
  2. **The open tools**, stacked in a column, one row (panel) per tool, **in chip order** (not in the order they were opened). Each panel has the tool's name, its controls and a volume control. Closing a tool stops its sound and removes its panel.
- At most **one instance per tool**. A drone with several notes is one drone tool with several notes.
- Panels are compact. Metronome and drone take about one line each at desktop width and two at phone width. Only playback and chords may be taller. The focus-on bullets are the main content of the screen (SPEC §7) and must still be easy to reach.
- With no tools open, only the toggle row shows, as a single unobtrusive line.

### Behaviour within a session

These are the defaults. The user can change them later:

- **Item start:** the tools open by default for the exercise (`exercise.tools`, from step 3 on) are opened with that exercise's settings. **Nothing starts sounding by itself.** The user presses play in the tool. (Open question for the user: should the metronome and drone auto-start? Ask in step 3.)
- **Item change** (auto-advance): all tools stop and close, then the next exercise's default tools open. Changes the user made during the item are not kept.
- **Session pause:** every tool that's sounding stops. **Resume** restarts exactly the tools that were sounding before the pause.
- **Stop / complete / leaving the player:** all tools stop and are destroyed, and the audio graph is disconnected.
- **Reload while in progress:** the session opens paused (SPEC §7.4) and tools open with the exercise defaults, silent.
- The **space** key stays pause/resume for the session. Tools get no global keyboard shortcuts.
- Settings changed during practice (bpm, drone note, …) are **not saved** to the exercise. Per-tool **volume** may be remembered in `localStorage`, since it's throwaway UI state allowed by `CLAUDE.md` (wrap it in try/catch).

### Code structure: tools are encapsulated

```
js/tools/
  audio.js      shared AudioContext, master bus, sample loading
  scheduler.js  lookahead scheduler for anything rhythmic (step 2)
  host.js       toggle row and panel stack; the only module the player talks to
  registry.js   list of tools in chip order
  metronome.js, drone.js, playback.js, chords.js
```

Rules:

- Tool modules import only from `tools/` and `ui/util.js` (or wherever `esc` etc. live after step 1). They **never** import from `model/` (`storage.js`, `session.js`, …) and never touch `doc` or `persist()`.
- `views/player.js` is the only module that knows both sides. It creates the host and passes in plain data (the exercise's tool defaults, its `suggestedBpm`, …). It tells the host about pause, resume, item change and teardown.
- The tool interface, to be fixed in step 2 and recorded exactly in TOOLS-PROGRESS.md:

```js
/** @typedef {object} ToolDef
 *  @property {string} id      e.g. 'metronome'; also the key in exercise.tools
 *  @property {string} label   chip text, e.g. 'metronome'
 *  @property {(el: HTMLElement, settings: object, ctx: ToolContext) => ToolInstance} mount */
/** @typedef {object} ToolContext
 *  @property {() => Promise<AudioContext>} audio  resumes the shared context (needs a user gesture)
 *  @property {AudioNode} out  this tool's channel (its own gain node into the master bus)
 *  @property {{suggestedBpm: number | null}} exercise */
/** @typedef {object} ToolInstance
 *  @property {() => boolean} sounding  true while it makes sound
 *  @property {() => void} stop
 *  @property {() => void} start  resumes after a session pause
 *  @property {() => void} destroy  stops, removes listeners and disconnects its nodes
 *  @property {() => object} settings  current settings, same shape as the defaults */
```

### Sound quality rules

- **One `AudioContext`** for the whole app, created lazily and resumed from a user gesture (iOS/Safari stays silent otherwise). Master bus: per-tool `GainNode` → master `GainNode` → `DynamicsCompressorNode` (gentle, as a limiter so tools together never clip) → destination.
- **Never change a gain abruptly.** Use `setTargetAtTime` or `linearRampToValueAtTime` over ≥ 10 ms for every start, stop, volume change and note change, or it clicks.
- **Rhythmic timing comes from `AudioContext.currentTime`**, never from `setTimeout`/`setInterval` callbacks playing sounds directly. Use the lookahead pattern: a timer ticks every ~25 ms and schedules all events in the next ~100–150 ms at exact audio times. Run the tick timer in a **Worker** (`tools/tick-worker.js`) so it keeps going in background tabs and on a throttled main thread.
- **Samples over raw oscillators** where it matters: chords need samples, and the metronome and drone should sound pleasant (details in their steps). Samples are static files vendored under `site/practice/vendor/sounds/`, like abcjs. Load nothing from third-party hosts at runtime.
  - Use only samples whose license allows this (CC0 or public domain preferred; CC-BY is fine with attribution). Record source and license in `vendor/sounds/LICENSE.md`.
  - Keep the total small: the metronome under 100 kB, the instrument for chords a few MB at most. Use compressed audio (`.ogg`/`.mp3`, or `.m4a` if needed for Safari) decoded with `decodeAudioData`.
  - If you can't get a suitable sample with a clear license, use a good synthesized fallback, note it under Decisions, and tell the user so they can drop in a file later.
- No audio libraries (no Tone.js). If a step really needs one (e.g. time-stretching), vendor it as a single file with its license, like abcjs, and record why.

---

## Step 1: restructure `js/` (no behaviour change)

**Read:** SPEC §1 only. This step needs the import graph (`grep -n "^import\|import(" js/*.js`), not the behaviour of each module.

Purely mechanical. **The app must behave exactly as before.**

- Move the modules into subfolders:

  ```
  js/
    script.js                  (stays; entry point and routing)
    views/    library, exercise, exercise-history, routines, routine, review, player, history
    dialogs/  modal, exercise-form, log-entry, import
    model/    storage, session, types, config, tags
    ui/       util, picker, snippet, filter
  ```

  `filter.js` mixes matching logic and the filter editor UI. Leave it whole in `ui/` (don't split it in this step). If, after looking at the import graph, a file clearly fits better elsewhere, move it there and record why under Decisions.
- Use `git mv` so the history follows the files.
- Fix every `import` path, including JSDoc `import('./types.js')` references, and the `<script type="module" src="js/script.js">` in `index.html` if it changes.
- Check for paths that aren't imports: `fetch`/`new URL(…, import.meta.url)`, a vendor path, a path in a comment, etc. `grep -rn "\.js'" js/` and `grep -rn "\.\./" js/`.
- Update the **Files** section of PROGRESS.md with the new paths.
- Create `js/tools/` only in step 2, not now.
- Create **TOOLS-PROGRESS.md** with the format above, with all steps listed in the status table.

**Testing:** load every view (library, an exercise, the form dialog, import dialog, routines, a routine, review, ad-hoc, player with a running session, summary, history, log entry editor) against the throwaway server. Check the browser console for module load errors (a single wrong path breaks the whole app). Compare with the behaviour before the move.

**Spec changes:** none (SPEC §1 only if it names file paths).

---

## Step 2: audio core, tools host and metronome

**Read:** SPEC §7 and §10. Code: `views/player.js` in full.

The foundation every later tool builds on. Take care with the interfaces: later steps depend on them.

**Audio core (`tools/audio.js`, `tools/scheduler.js`, `tools/tick-worker.js`)**

- Shared context and master bus as in "Sound quality rules". Export a way to get (and resume) the context, create a tool channel, and load and decode a sample (cached by URL).
- Scheduler: `start()`, `stop()`, `setTempo()` (or equivalent) with a callback `(time, beatIndex) => schedule sounds at time`. A tempo change takes effect from the next beat without a gap or a double beat. Ticks come from the Worker.

**Host (`tools/host.js`, `tools/registry.js`)**

- Renders the toggle row and the panel stack described in "Where the tools appear".
- API for the player: create it (`createToolHost(el, ...)`), `load(exerciseInfo, defaults)` for an item start (closes everything, opens the defaults), `pause()`, `resume()` (restarts exactly the tools that were sounding), `destroy()`. Record the exact API.
- **Persistent DOM:** `renderItem()` in the player replaces `$('plMain').innerHTML` on every item and that would destroy running tools. The host element must be created **once per player session** and survive re-renders. For example, `renderItem()` renders an empty placeholder (`<div id="plToolsSlot">`) and then moves the existing host element into it with `replaceWith`/`append`, which keeps the node and its state. Check that pause/resume (`updateClock`) doesn't touch it either.
- In this step, with no `exercise.tools` data yet, an item opens with **no tools open**. The user toggles them on.

**Metronome (`tools/metronome.js`)**

- Controls: play/stop, bpm (number input plus −/+ buttons, range 20–300), beats per bar (1–12, default 4) with an accented first beat, volume.
- Default bpm: the exercise's `suggestedBpm`, else 80.
- Sound: a short, pleasant click. Prefer a small woodblock or rim sample pair (accent, normal). Fallback: a synthesized click (e.g. a ~2 ms filtered noise burst or a short sine at ~1.5 kHz / ~1 kHz for the accent, with a fast exponential decay). It must sound clean, not like a raw beep.
- Changing the bpm while it plays applies smoothly from the next beat.
- Optional, only if it's easy: a small visual beat indicator (the current beat highlighted). It must come from the audio clock, not drift from it.

**Player integration (`views/player.js`)**

- Create the host when the player opens a session in progress. Call `load()` on each item start (including the first), `pause()`/`resume()` from `pause()`/`resume()`, `destroy()` from `teardown()`.
- Item change, pause, stop, complete and leaving the view behave as in "Behaviour within a session".

**Spec changes:** in §7, allow interacting with the tools during a session (§7 currently says the only interactions are pause/resume and stop). Add a new section "Practice tools" (general behaviour plus the metronome). Remove "Metronome" from §10. Leave drone and the other tools there until their steps.

**Testing:** the scheduled beat times against the expected grid at several tempos, including a tempo change mid-play. Pause/resume during play. Auto-advance with the metronome running (it must stop). Reload. Leaving the view and coming back via the banner. No console errors. Both themes, 375 px. Tell the user what to listen for (steady beat in a background tab, accent, no clicks when stopping).

---

## Step 3: tool defaults per exercise

**Read:** SPEC §4.1, §4.3, §5.1, §5.2, §12 and the "Practice tools" section from step 2. Code: `model/storage.js` (migrations), `model/types.js`, `dialogs/exercise-form.js`, `dialogs/import.js`, `views/exercise.js`, `tools/host.js`, `tools/registry.js`.

An exercise can say which tools open by default and with which settings.

- **Data:** `Exercise.tools: {[toolId: string]: object}`, e.g. `{metronome: {beatsPerBar: 3}, drone: {notes: ['D']}}`. A key present means "open at item start". Its value holds the tool's default settings (only the fields that differ from the tool's own defaults; `{}` is valid). The metronome's bpm is **not** stored here: it always comes from `suggestedBpm`.
- `schemaVersion` 5, with a migration in `model/storage.js` that adds `tools: {}` to every exercise. Update `types.js`, SPEC §4.3 and the comments in `config.js`, as previous migrations did.
- Each `ToolDef` gets what the form needs: a settings editor for the form (e.g. `formFields(settings) → html` and `readForm(el) → settings`, or similar; record it) and `validate(settings)`.
- **Exercise form:** a "tools" row with one checkbox per tool ("open by default"). When checked, it shows that tool's default settings fields. Metronome: beats per bar.
- **Detail view:** list the default tools in the facts line (e.g. "tools metronome · drone D").
- **Import (SPEC §12):** accept an optional `"tools"` object with the same shape. Validate it, show it in the preview, and treat unknown tool ids as errors.
- **Player:** `host.load()` opens the exercise's default tools.
- **Ask the user** the auto-start question from "Behaviour within a session" and record the answer.

**Spec changes:** §4.3 (field), §5.1/§5.2 (form and validation), §12 (import format), the "Practice tools" section.

**Testing:** migration from a version 4 document (other keys of `data.json` intact). Form create/edit, validation, detail view, import with valid/invalid `tools`, player opening defaults on each item.

---

## Step 4: drone

**Read:** SPEC "Practice tools" section and §10. Code: `tools/metronome.js` as the model for a tool, `tools/audio.js`, and the step 3 form/import hooks in `tools/registry.js`.

- Controls: play/stop, note(s) (pitch class C … B plus octave, default octave so that the root is around A2–A3), add/remove notes for intervals (e.g. root + fifth), volume. Optionally a tuning reference (A4 = 440 Hz default; a constant in `config.js` is enough).
- Default settings via `exercise.tools.drone`, e.g. `{notes: ['D3']}`. Add it to the form, import and detail view as in step 3.
- **Sound:** it must be warm, not a test tone. Either:
  - **synthesized:** per note a few slightly detuned sawtooth (or additive `PeriodicWave`) voices, through a lowpass filter (~1–2 kHz) with a slow, subtle movement (LFO on cutoff or amplitude, < 0.3 Hz), slow attack (~300 ms) and release (~500 ms); or
  - **sampled:** a looped sustained tone (cello, organ, tanpura) with seamless loop points, pitch-shifted with `playbackRate` from the nearest sample.
  
  Try the synthesized version first. Record which one you chose and why.
- Changing a note while it plays crossfades (no click, no gap).
- Several notes at once must not clip (scale the per-note gain).
- Remove "drone" from SPEC §10.

**Testing:** offline render: no samples above 1.0, no discontinuity at start/stop/note change. Pause/resume. Combined with the metronome. Both themes, 375 px.

---

## Step 5: playback for transcription

**Read:** SPEC §4.3, §5.3, §10, §12 and the "Practice tools" section; `CLAUDE.md` → Attachments. Code: `tools/drone.js` or `tools/metronome.js` as a model, `dialogs/exercise-form.js`, and the exercise delete code. For the old PDF implementation, use `git show 964565d^:site/practice/js/<file>` (the flat layout from before step 1) on the relevant files only.

Play a recording slowly and in loops to transcribe it.

- **Source:** an audio file attached to the exercise (`exercise.tools.playback = {file: 'practice-<n>.<ext>'}`), stored via `/api/attachments` (CLAUDE.md → Attachments; prefix `practice-`). Choose/replace/remove the file in the exercise form. Also allow **opening a local file just for now** in the tool itself (object URL, not uploaded, gone after the item).
- **Attachment lifecycle:** delete the file when it's removed or replaced in the form, and when the exercise is hard-deleted. Keep a counter for unique names in the exercise or the document, like the old PDF attachments did (see git history around the "ABC snippet instead of PDF attachments" commit for the earlier implementation and its rules). Archiving keeps the file.
- **Playback:** an `<audio>` element (or `MediaElementAudioSourceNode` into the tool's channel so the master bus and volume apply). Controls: play/pause, a seek bar with the current time, speed (0.5×–1.0× in steps of 0.05, plus 0.25×) with `preservesPitch = true`, A–B loop (set A, set B, loop on/off, clear), jump back 2 s / 5 s. A short gap (~0.3 s) before each loop restart is helpful. Make it a constant.
- Optional: remember A–B and speed in `exercise.tools.playback` defaults (the form can show them read-only, or the tool can offer "save as default"; if you add that, it's the one place where a tool writes data, and it must go through the player, not the tool importing `storage.js`).
- Transposition (pitch shift without speed change) is **out of scope** here. Note it as a possible later step.
- Remove "file attachments" and "audio tools" from SPEC §10 as far as they're now allowed (§10 also says "an exercise's only music is its snippet"; reword it).

**Testing:** upload, replace, remove, hard-delete (file is gone from `GET /api/attachments`), the hub offline during upload, speed changes, A–B loop boundaries, a reload with a file attached, both themes, 375 px.

---

## Step 6: chord progression player

**Read:** SPEC "Practice tools" section and §12. Code: `tools/metronome.js` (scheduler use), `tools/audio.js` (sample loading), `tools/registry.js`.

Plays a chord progression as a backing loop.

- **Input:** a text progression, one bar per `|`, chords separated by spaces and splitting the bar evenly, `%` repeats the previous bar, e.g. `| Dm7 | G7 | Cmaj7 | % |`. Support at least: major, minor, 7, maj7, m7, m7b5, dim7, sus4, 6, m6, 9, and a slash bass (`C/E`). Show parse errors inline.
- Settings: progression, bpm (default `suggestedBpm`, else 100), beats per bar (4), loop on/off, instrument volume, optional bass note (chord root or slash bass, an octave down), optional count-in of one bar. Default settings via `exercise.tools.chords` (form, import, detail view as in step 3).
- **Voicing:** mid-register (about C3–C5) close voicings with simple voice leading: each chord picks the inversion closest to the previous one. Keep the parser and the voicing in a pure module (`tools/harmony.js`) with no DOM or audio, so it can be tested on its own.
- **Sound:** sampled piano or electric piano (vendored, see sound rules). One sample every 3 semitones (or every minor third) is enough; pitch-shift the nearest with `playbackRate`. Release envelope at chord change. Scheduling with the step 2 scheduler, so timing is exact.
- Highlight the current chord in the progression while it plays.
- The metronome and the chord player each have their own tempo in this step. Running both at once is allowed but they aren't synced. Add an open question to the user whether they want a shared tempo/transport.

**Testing:** unit-test `harmony.js` in the browser console or with `node` (it must not touch the DOM): parsing, errors, voicings and voice leading for a ii–V–I and a few slash chords. Scheduled times against the grid. Offline render for clipping. Both themes, 375 px.

---

## Possible later steps (not planned yet)

Don't implement these unless the user asks. They're here so the earlier steps don't make them impossible.

- Tuner (microphone; needs `getUserMedia`, which only works on a secure context: Tailscale's `https://*.ts.net` qualifies).
- Transposing the playback (pitch shift via a vendored time-stretch library).
- A shared tempo/transport for metronome and chords.
- Tools on the exercise detail page outside a session.
- Speed trainer: the metronome increases bpm by n every m bars.
