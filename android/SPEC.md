# Practice for Android: port guide

This guide specifies a native Android version of the practice applet (`site/practice/`) as a standalone app, published on Google Play for anyone to use. It is written for implementing agents and uses the same **MUST**/**SHOULD** conventions as the web spec.

**`site/practice/SPEC.md` stays the source of truth for behaviour.** That covers the data model (§4), library (§5), routines and session generation (§6), the player (§7), the log (§8), the tag scheme (§11) and the exercise import (§12). This guide covers only what changes on Android. Wherever it says nothing, do what the web spec says. Where the two disagree, this guide wins on Android.

---

## 1. Scope

- **Same features as the web app:** the exercise library, routines, session generation with review, the player, the log and history, and the exercise import.
- **Standalone.** The app has no server, no account, no network access and no `INTERNET` permission. All data stays on the device.
- **One user per install.** There is no sync between devices.
- **Out of scope:** everything in web §10, plus iOS, tablet-specific layouts (phone layouts that stretch are fine) and translations. The UI is English only, but strings MUST live in `strings.xml` so translations can be added later.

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

Keep dependencies to AndroidX, Compose and `kotlinx.serialization`. The app needs no DI framework, no database library and no analytics or crash-reporting SDK.

### Project layout

The Android project lives in `android/` in this repo, next to `site/`. Package names are under `<applicationId>` (open question §9):

- `data/`: models, JSON storage, migrations and the import
- `domain/`: session generation, tag matching, durations and statistics. This is pure Kotlin with no Android imports, so it can be unit-tested.
- `ui/<screen>/`: one package per screen
- `ui/theme/`: colours, type and shapes

---

## 3. Storage

The web app's storage model carries over almost unchanged: **one JSON document**, the `DataDocument` of web §4.1, holding `schemaVersion`, `exercises`, `routines`, `sessions` and `log`.

- **The file.** The document is stored as `filesDir/practice.json` and written atomically with `androidx.core.util.AtomicFile`. Its JSON is the same as `data.practice` on the web, so either side can read the other's data.
- **Repository.** It loads the document once, keeps it in memory as a `StateFlow<DataDocument>` and serialises writes on one coroutine. This replaces `store()` and the load → change → save rule: there is only one owner now, so nothing can be wiped by accident.
- **Write errors.** Instead of the "hub offline" notice, a failed write shows a snackbar ("Couldn't save"), keeps the in-memory state and retries on the next change.
- **Migrations.** These are the same as web §4.1: versions 1 to 3 are migrated to 4 on load. They're needed because the import of §6.2 can bring in old documents.
- **IDs and timestamps.** IDs are `UUID.randomUUID().toString()`, and timestamps are ISO 8601 UTC strings made with `Instant.now().toString()`. Durations stay integers in seconds.
- **Tags** stay constants (web §11) in `config/TagScheme.kt`, with the same ids.
- **Backup.** Android Auto Backup is on (`allowBackup`). Its rules include `practice.json` and exclude caches.

---

## 4. Design

The design is native Material 3. The web app's look (pastel cards and `theme.css`) is not copied.

- **Theme.** The app uses a light and a dark `ColorScheme` that follows the system setting. On Android 12 and later it uses dynamic colour, with a soft pastel seed scheme as the fallback. The app has no theme toggle of its own.
- **Tag chips.** The four dimensions keep one colour each: skill area sage, material lavender, level peach and instrument sky (web §11). These are defined as extra colours on top of the theme, with variants for light and dark.
- **Navigation.** A bottom `NavigationBar` has three destinations: Library, Routines and History. Detail screens, the review and the player are pushed on top. The player is full screen, without the bottom bar.
- **Web patterns become native ones:**
  - modal dialogs become full-screen dialogs, or bottom sheets for short forms
  - inline ✓/✎/× buttons become icons, overflow menus and swipe-to-dismiss with an Undo snackbar
  - `confirm()` becomes an `AlertDialog`
  - drag-to-reorder of slots uses a Compose reorderable list. If that would need a library, use move up/down actions instead.
- **Durations** are entered with minute and second fields, not a free-text field.
- **Accessibility.** The app MUST support font scaling and TalkBack labels on icon buttons, with touch targets of at least 48 dp. Its layouts MUST work at 360 dp width.
- **Edge to edge.** The app draws edge to edge and respects the system insets.

---

## 5. Sheet music (abcjs)

Native Kotlin has no ABC renderer, so snippets are drawn by abcjs in a `WebView`.

- **Bundled files.** `assets/abcjs/` holds `abcjs-basic-min.js`, copied unchanged from `site/practice/vendor/`, and a small `snippet.html`. Nothing is loaded from the network. The abcjs licence (MIT) is included in the app's open-source licences screen.
- **One composable.** `Snippet(abc: String, showWarnings: Boolean)` wraps the `WebView`. It passes the ABC text in through `evaluateJavascript`, with the text JSON-encoded and never concatenated into the script. JavaScript is enabled, and file access is limited to the asset loader (`WebViewAssetLoader`).
- **Colour and size.** The music is drawn in the theme's text colour (`onSurface`), passed in as CSS, on a transparent background. It scales down to the width of the card. A small JS bridge reports the drawn height so the composable can size itself without scrolling inside.
- **Warnings and failure.** abcjs warnings are returned as plain text and shown under the snippet in the detail view only (web §5.1). If abcjs fails, the ABC text is shown in a monospaced font with the hint "couldn't draw this snippet".
- **Performance.** WebViews are expensive, so list rows only show a "has snippet" icon. A snippet is drawn only in the detail view and the player.

---

## 6. Android-specific behaviour

### 6.1 Player

- **Keeping the screen on.** The player sets `FLAG_KEEP_SCREEN_ON` (or `Modifier.keepScreenOn()`) while a session runs, instead of using the Wake Lock API.
- **Timing.** Elapsed time is measured with `SystemClock.elapsedRealtime()`, not by counting ticks, so the countdown stays correct when frames are dropped.
- **Saving progress.** Progress is checkpointed to the document every 15 s, and also at item ends, pause and stop (web §7.5).
- **Leaving the app.** When the app goes to the background (`ON_STOP`), the session **pauses automatically** and is saved. Returning shows it paused. With this rule the app needs no foreground service, notification or extra permission.
- **Resuming after a restart.** If the process is killed, the next launch offers to resume the in-progress session from its last checkpoint (web §7.4).
- **Back.** The system back gesture in the player acts like Stop, which asks for confirmation first. It never leaves the player silently.
- **Signal at item end.** When an item ends, the app gives a short haptic tick and plays a system notification sound. This is a small addition to the web spec, since a phone is often out of sight. It SHOULD be a constant in config, on by default.

### 6.2 Import and export

All file access goes through the Storage Access Framework (`OpenDocument`/`CreateDocument`), so the app needs no storage permission.

- **Exercise import.** This is the import of web §12 unchanged, with the file chosen through `OpenDocument`.
- **Full import** (new). The app reads either a complete hub `data.json`, taking its `practice` key, or a bare `DataDocument`. The file is migrated, a summary is shown (counts of exercises, routines, sessions and log entries) and, once confirmed, it **replaces** all app data. This is how existing web users move their data over.
- **Full export** (new). The app writes the whole document to a JSON file the user chooses. This is the manual backup, since there is no sync. Because the format equals `data.practice`, it can also be pasted back into the hub.

These two items amend web §10 for Android.

### 6.3 Settings

The web app has no settings UI. The Android app has one small screen, reached from an overflow menu, which holds:
- the end-of-item signal (on or off)
- full import and export
- the open-source licences
- the privacy policy link
- the app version

---

## 7. Publishing on Google Play

- **Developer account.** A Play developer account costs a one-time $25 fee and requires identity verification. A new personal account must run a **closed test with at least 12 testers for 14 days** before it can publish to production, so this has to be planned into the schedule.
- **Policy forms.** The Play Console needs:
  - a privacy policy URL; the policy can be a short page saying no data is collected or shared
  - the Data safety form ("no data collected")
  - the content rating questionnaire
  - the target audience. This is adults or general and not "designed for children", which avoids the Families policy.
- **Release.** The app is published as an Android App Bundle (`.aab`) with Play App Signing. The upload key is kept outside the repo, and **never committed** (CLAUDE.md: no secrets).
- **Store listing.** The listing needs an icon (adaptive, plus a monochrome layer), a feature graphic and phone screenshots in light and dark theme.
- **Versions.** `versionCode` increases with every upload, and `versionName` is semantic, e.g. `1.0.0`.
- **Optional F-Droid release.** The app has no network access and no proprietary SDKs, so it also qualifies for F-Droid at no cost. This is optional.

---

## 8. Implementation order

1. Set up the Gradle project in `android/`, with the theme, the bottom navigation and empty screens.
2. Build the data layer: models, JSON storage, migrations, full import and export, and unit tests against a copy of a real `data.practice`. After this step, existing web data can already be loaded.
3. Exercise library: list, search and tag filter, detail view, form, and the `Snippet` composable.
4. Routines with fixed slots and the player. At this point the app is usable.
5. Log and history views, including the BPM chart drawn with a Compose `Canvas`.
6. Filter slots, session generation with review (re-roll and swap), ad-hoc sessions and the exercise import.
7. Polish (accessibility, edge-to-edge, the item-end signal), the store listing, then the closed test and the release.

Domain logic (§2) MUST have unit tests ported from the rules in web §6.2, §8.2 and §12.3 before the screens that use it.

---

## 9. Open questions

- The app name and `applicationId` (e.g. `com.<you>.practice`). These are permanent once published.
- Should the tag scheme stay fixed (web §11)? Instruments chosen by the user, or custom tags, may matter more for a public audience.
- Should a sample set of exercises ship with the app, so a first-time user isn't faced with an empty library?
- Is the app free, and is the code open source? The second decides whether an F-Droid release is possible.
- Should the timer keep running in the background (a foreground service with a notification) instead of pausing automatically (§6.1)?
