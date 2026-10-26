# praktiz: Android port guide

This guide specifies **praktiz**, a native Android version of the practice applet in `konradroesler/my-hub` (`site/practice/`). praktiz is a standalone app, published free and open source on Google Play and F-Droid. The guide is written for implementing agents and uses the same **MUST**/**SHOULD** conventions as the web spec.

**The web spec stays the source of truth for behaviour.** That covers the data model (§4), library (§5), routines and session generation (§6), the player (§7), the log (§8), the tag scheme (§11) and the exercise import (§12). This guide covers only what changes on Android. Wherever it says nothing, do what the web spec says. Where the two disagree, this guide wins.

praktiz lives in its own repository, `konradroesler/praktiz`. That repository holds copies of the files below, taken from `my-hub` at a fixed commit. It MUST NOT depend on `my-hub` at build time, so later changes to the web app reach praktiz only when someone copies them deliberately.

| File in `praktiz` | Copied from `my-hub` |
|---|---|
| `docs/SPEC.md` | this guide |
| `docs/WEB-SPEC.md` | `site/practice/SPEC.md` |
| `app/src/main/assets/abcjs/abcjs-basic-min.js` and its licence | `site/practice/vendor/` |

---

## 1. Scope

- **Same features as the web app:** the exercise library, routines, session generation with review, the player, the log and history, and the exercise import.
- **New on Android:**
  - custom tags (§3.1)
  - a bundled sample set of exercises (§3.2)
  - a timer that keeps running in the background (§6.1)
  - full import and export (§6.2)
  - a small settings screen (§6.3)
- **Standalone.** praktiz has no server, no account, no network access and no `INTERNET` permission. All data stays on the device.
- **One user per install.** There is no sync between devices.
- **Free and open source.** praktiz has no ads, no in-app purchases, no analytics or tracking, and no proprietary libraries, which keeps it eligible for F-Droid.
- **Out of scope:**
  - everything in web §10, except what this guide adds
  - iOS
  - tablet-specific layouts; phone layouts that stretch are fine
  - translations. The UI is English only, but strings MUST live in `strings.xml` so translations can be added later.

---

## 2. Tech stack

| | Choice |
|---|---|
| Language | Kotlin |
| UI | Jetpack Compose with Material 3 |
| Navigation | Navigation Compose |
| State | One `ViewModel` per screen, exposing `StateFlow`s and backed by a single repository |
| JSON | `kotlinx.serialization` |
| Sheet music | abcjs inside a `WebView`, bundled in `assets/` (§5) |
| Build | Gradle with the Kotlin DSL and a version catalog. `minSdk` 26; `targetSdk` the level Play currently requires |
| Tests | JUnit for the domain logic. Compose UI tests for the main flows SHOULD follow |

- **Dependencies.** Use only AndroidX, Compose and `kotlinx.serialization`. praktiz has no DI framework, no database library and no Google Play Services.
- **`applicationId`.** It is `io.github.konradroesler.praktiz`. It is permanent once published.

### Repository layout

- `app/src/main/java/io/github/konradroesler/praktiz/`:
  - `data/`: models, JSON storage, migrations and the import
  - `domain/`: session generation, tag matching, durations and statistics. This is pure Kotlin with no Android imports, so it can be unit-tested.
  - `player/`: the foreground service and timer (§6.1)
  - `ui/<screen>/`: one package per screen
  - `ui/theme/`: colours, type and shapes
- `docs/`: the specs and the design drafts
- `fastlane/metadata/android/`: store texts and screenshots, read by F-Droid and usable for Play
- `LICENSE`

---

## 3. Storage

The web app's storage model carries over: **one JSON document**, the `DataDocument` of web §4.1, holding `schemaVersion`, `exercises`, `routines`, `sessions` and `log`.

- **The file.** The document is stored as `filesDir/praktiz.json` and written atomically with `androidx.core.util.AtomicFile`.
- **Repository.** It loads the document once, keeps it in memory as a `StateFlow<DataDocument>` and serialises writes on one coroutine. This replaces `store()` and the load → change → save rule: there is only one owner now, so nothing can be wiped by accident.
- **Write errors.** Instead of the "hub offline" notice, a failed write shows a snackbar ("Couldn't save"), keeps the in-memory state and retries on the next change.
- **Migrations.** Web §4.1 migrates versions 1 to 3 up to version 4. praktiz adds version 5 (§3.1). Every older document is migrated on load, one version at a time, and saved. Old documents arrive through the full import (§6.2).
- **IDs and timestamps.** IDs are `UUID.randomUUID().toString()`, and timestamps are ISO 8601 UTC strings made with `Instant.now().toString()`. Durations stay integers in seconds.
- **Backup.** Android Auto Backup is on (`allowBackup`). Its rules include `praktiz.json` and exclude caches.

### 3.1 Tags (schema version 5)

The four dimensions (skill area, material, level, instrument) and their values in web §11 are the **built-in tags**. They are constants in `config/TagScheme.kt`, with the same ids as on the web. Users can **add their own values to any of the four dimensions**. They cannot add, rename or remove dimensions, and they cannot rename or remove built-in values.

```ts
type DataDocument = {
  schemaVersion: 5;
  exercises: Exercise[];
  routines: Routine[];
  sessions: Session[];
  log: LogEntry[];
  customTags: Tag[];             // new in version 5; [] after migrating from version 4
};

type Tag = {
  id: string;                    // "<dimension>:<slug>" (web §4.2); see below
  name: string;
  dimension: "skill" | "material" | "level" | "instrument";
};
```

- **Id.** A custom tag's id is made once, when the tag is created: `"<dimension>:<slug of its name>"`. If that id is already taken, by a built-in tag or another custom tag, a suffix `-2`, `-3` and so on is added. The id never changes and is never reused.
- **Names.** A name is trimmed and MUST be non-empty. It MUST be unique within its dimension, ignoring case, among built-in and custom tags together.
- **Rename.** Renaming changes only `name`. The id stays the same, so exercises and filters keep the tag.
- **Delete.** The confirmation says how many exercises and routine slots use the tag. Deleting removes the id from every exercise and filter in the same save. A filter slot left without an `allOf`/`anyOf` tag can't be played until it is edited, as in web §4.1.
- **Order.** Within a dimension, custom tags are listed after the built-in values, alphabetically, and get the dimension's chip colour.
- **Everywhere tags appear.** Custom tags count as part of the scheme in matching, filters, the time per skill area statistic (web §8.2) and the exercise import (web §12): an import tag matches a custom tag by name or id. An unknown tag in an import is still a warning. The import never creates tags.
- **Where to manage them.** Custom tags are managed on the Tags screen (§6.3). When a tag search in the form or a filter editor finds no exact match, it also offers "Add “<text>” as a new <dimension>". This amends web §5.4.
- **Compatibility with the web app.** The web app (version 4) doesn't know custom tags. Data exported from praktiz is a backup for praktiz, not a format the hub can read back.

### 3.2 Sample set

praktiz ships a curated sample set of exercises in `app/src/main/assets/samples.json`, written in the exercise import format of web §12.1. The maintainer provides the file. Until then, a placeholder with two or three exercises is used.

- **First run.** When no document exists yet, praktiz creates the empty document and imports the sample set into it, without a preview.
- **Later.** Settings has "Add sample exercises". This runs the normal import flow on the bundled file (web §12.3), so samples that already exist are flagged as duplicates and skipped by default.
- **Validity.** The bundled file MUST import with no errors and no warnings. A unit test checks this.

---

## 4. Design

The design is native Material 3. The web app's look (pastel cards and `theme.css`) is not copied. Design drafts of every screen are in `docs/design/` (§8), and the implementation follows them.

- **Theme.** praktiz uses a light and a dark `ColorScheme` that follows the system setting. On Android 12 and later it uses dynamic colour, with a soft pastel seed scheme as the fallback. It has no theme toggle of its own.
- **Tag chips.** The four dimensions keep one colour each: skill area sage, material lavender, level peach and instrument sky (web §11). These are defined as extra colours on top of the theme, with variants for light and dark.
- **Navigation.** A bottom `NavigationBar` has three destinations: Library, Routines and History. Detail screens, the review, the player and settings are pushed on top. The player is full screen, without the bottom bar.
- **Web patterns become native ones:**
  - modal dialogs become full-screen dialogs, or bottom sheets for short forms
  - inline ✓/✎/× buttons become icons, overflow menus and swipe-to-dismiss with an Undo snackbar
  - `confirm()` becomes an `AlertDialog`
  - drag-to-reorder of slots uses a Compose reorderable list. If that would need a library, use move up/down actions instead.
- **Durations** are entered with minute and second fields, not a free-text field.
- **Accessibility.** praktiz MUST support font scaling and TalkBack labels on icon buttons, with touch targets of at least 48 dp. Its layouts MUST work at 360 dp width.
- **Edge to edge.** praktiz draws edge to edge and respects the system insets.

---

## 5. Sheet music (abcjs)

Native Kotlin has no ABC renderer, so snippets are drawn by abcjs in a `WebView`.

- **Bundled files.** `assets/abcjs/` holds `abcjs-basic-min.js`, copied unchanged from the web app, and a small `snippet.html`. Nothing is loaded from the network. The abcjs licence (MIT) is shown on the licences screen.
- **One composable.** `Snippet(abc: String, showWarnings: Boolean)` wraps the `WebView`. It passes the ABC text in through `evaluateJavascript`, with the text JSON-encoded and never concatenated into the script. JavaScript is enabled, and file access is limited to the asset loader (`WebViewAssetLoader`).
- **Colour and size.** The music is drawn in the theme's text colour (`onSurface`), passed in as CSS, on a transparent background. It scales down to the width of the card. A small JS bridge reports the drawn height so the composable can size itself without scrolling inside.
- **Warnings and failure.** abcjs warnings are returned as plain text and shown under the snippet in the detail view only (web §5.1). If abcjs fails, the ABC text is shown in a monospaced font with the hint "couldn't draw this snippet".
- **Performance.** WebViews are expensive, so list rows only show a "has snippet" icon. A snippet is drawn only in the detail view and the player.

---

## 6. Android-specific behaviour

### 6.1 Player and background timer

A running session **keeps running when praktiz is in the background or the screen is off**. Items still end and advance on time.

- **The service.** A foreground service owns the running session, so the timer is not tied to the UI. It is declared with `foregroundServiceType="specialUse"` and a `PROPERTY_SPECIAL_USE_FGS_SUBTYPE` that describes a practice session timer. The same use is explained in the Play Console declaration. Required permissions:
  - `FOREGROUND_SERVICE`
  - `FOREGROUND_SERVICE_SPECIAL_USE`
  - `POST_NOTIFICATIONS`, requested at runtime when the first session starts
  - `WAKE_LOCK`
  - `VIBRATE`
- **Lifetime.** The service starts when a session starts and stops when the session completes or is stopped. While it is paused, the session stays in the service and its notification.
- **Notification.** It is ongoing and shows the exercise name, "3 / 6" and a countdown made with `setUsesChronometer` and `setChronometerCountDown`. It has a Pause/Resume action. Tapping it opens the player. Stop is not an action on the notification, because Stop needs a confirmation (web §7.2); it is done from the player.
- **If notifications are denied.** The timer still runs, and the player shows a one-line hint that progress isn't visible outside the app.
- **Timing.** Elapsed time comes from `SystemClock.elapsedRealtime()`, not from counting ticks. While a session is running, not paused, the service holds a partial wake lock, so item ends fire on time with the screen off. The lock is released on pause, stop and completion.
- **Keeping the screen on.** While the player is visible it sets `FLAG_KEEP_SCREEN_ON` (or `Modifier.keepScreenOn()`). Turning the screen off by hand doesn't stop the session.
- **Item-end signal.** When an item ends, praktiz gives a short vibration and plays the default notification sound, in the foreground and in the background. This can be switched off in settings (§6.3).
- **Saving progress.** Progress is checkpointed to the document every 15 s, and also at item ends, pause and stop (web §7.5).
- **Resuming after a restart.** If the process is killed anyway, the next launch offers to resume the in-progress session from its last checkpoint (web §7.4). The resumed session starts paused.
- **Back.** The system back gesture leaves the player, and the session keeps running in the background. Back in the app, a "session running" bar above the bottom navigation leads back to the player.

### 6.2 Import and export

All file access goes through the Storage Access Framework (`OpenDocument`/`CreateDocument`), so praktiz needs no storage permission.

- **Exercise import.** This is the import of web §12 unchanged, apart from custom tags (§3.1).
- **Full import.** praktiz reads one of these:
  - a praktiz export
  - a bare `DataDocument` of any version
  - a complete hub `data.json`, taking its `practice` key

  The document is migrated to version 5 and a summary is shown (counts of exercises, routines, sessions, log entries and custom tags). Once confirmed, it **replaces** all app data. This is how users of the web app move their data over.
- **Full export.** praktiz writes the whole document to a JSON file the user chooses, named `praktiz-<date>.json`. This is the manual backup, since there is no sync.

Full import and export amend web §10 for Android.

### 6.3 Settings

The web app has no settings UI. praktiz has a settings screen, reached from an overflow menu. It holds:
- **Tags:** a screen listing the four dimensions with their built-in and custom values. Custom values can be added, renamed and deleted there (§3.1).
- the item-end signal (on or off)
- "Add sample exercises" (§3.2)
- full import and export (§6.2)
- about: the version, the licence, a link to the source code, the privacy policy and the open-source licences

---

## 7. Publishing

- **Licence.** The code is free and open source under a licence still to be chosen (§10). abcjs (MIT) is compatible with any of the options.
- **Never commit secrets.** The repository is public. The signing keystore, its passwords and `local.properties` are git-ignored and never committed.
- **Google Play:**
  - A developer account costs a one-time $25 fee and requires identity verification.
  - A new personal account must run a **closed test with at least 12 testers for 14 days** before it can publish to production, so this has to be planned into the schedule.
  - The Play Console needs:
    - a privacy policy URL; the policy can be a short page saying no data is collected or shared, e.g. `docs/PRIVACY.md` published through GitHub Pages
    - the Data safety form ("no data collected")
    - the content rating questionnaire
    - the target audience. This is general and not "designed for children", which avoids the Families policy.
    - the declaration for the `specialUse` foreground service
  - The app is published as an Android App Bundle (`.aab`) with Play App Signing.
- **F-Droid:**
  - The repository is submitted to F-Droid, which builds praktiz from source.
  - The build MUST work with only open-source dependencies, and store texts live in `fastlane/metadata/android/`.
  - Reproducible builds SHOULD be set up, so F-Droid can ship the same signature as Play.
- **Store listing.** It needs an icon (adaptive, plus a monochrome layer), a feature graphic and phone screenshots in light and dark theme.
- **Versions.** `versionCode` increases with every release, and `versionName` is semantic, e.g. `1.0.0`.

---

## 8. Design drafts

Before implementation starts, every screen has a design draft in `docs/design/`: an image for light and for dark theme at 360 dp width. Each screen also has a short note on states that are hard to see in a picture (empty, error, long text). The drafts cover these screens:
- Library: the list, search and the tag filter
- Exercise: detail, and the form
- Routines: the list and the editor, with slot editing, the filter editor and Fix slot
- Session review
- Player: running and paused, the notification, and the summary
- History: sessions, per-exercise history, time per skill area and neglected exercises
- Log entry editing
- Exercise import preview and full import summary
- Settings and the Tags screen
- First run, and the "session running" bar

The implementation follows the drafts for layout and components. Where a draft and this guide disagree on behaviour, this guide wins.

---

## 9. Implementation order

1. Set up the Gradle project, with the theme, the bottom navigation and empty screens. Add `LICENSE` and the git-ignore rules for signing files.
2. Build the data layer: models, JSON storage, migrations up to version 5, custom tags, full import and export, the sample set, and unit tests against a copy of a real `data.practice`.
3. Exercise library: list, search and tag filter, detail view, form, and the `Snippet` composable.
4. Routines with fixed slots, and the player with the foreground service. At this point the app is usable.
5. Log and history views, including the BPM chart drawn with a Compose `Canvas`.
6. Filter slots, session generation with review (re-roll and swap), ad-hoc sessions and the exercise import.
7. Settings and the Tags screen.
8. Polish (accessibility, edge-to-edge, the item-end signal), the store listing and the privacy policy. Then the closed test, the release on Play and the F-Droid submission.

Domain logic (§2) MUST have unit tests ported from the rules in web §6.2, §8.2 and §12.3, plus the custom tag rules of §3.1, before the screens that use it.

---

## 10. Open questions

- **Licence.** GPL-3.0-or-later keeps forks open. Apache-2.0 or MIT is more permissive.
- **Sample routine.** Should the sample set also include a routine? The import format of web §12 carries exercises only.
- **Play policy.** Will Play accept the `specialUse` foreground service for a timer? If it doesn't, the fallback is exact alarms (`SCHEDULE_EXACT_ALARM`) for item ends, with the timer computed from timestamps.
