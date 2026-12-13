# vippa/sequence: keyframes, effects and a transport for vippa

*   **Author:** Jan K. Griffioen-Järfalk
*   **Status:** Proposed
*   **Date:** 2026-12-13

--------------------------------------------------------------------------------

## Overview

`vippa/sequence` moves a project's settings between looks over time, borrowing ideas from DJ and VJ software. A sequence has two tracks:

*   **The value track** holds keyframes at times in seconds. Each keyframe holds a named scene or custom values, and has its own fade length (0 is a hard cut).
*   **The effect track** holds instant triggers, plus effects that last a while and change values while they do. A seeded generator can fill it from code.

A pure evaluator gives the values at any time `t`. A thin writer puts them into the project's own object through a binding table, with or without a panel. An optional transport section in the panel plays, pauses, scrubs and loops the sequence.

This change also renames `presets()` to `scenes()`, keeping `presets` as an alias for one release, and adds "engaged mode": from a sequence's first frame until it is restored, persist saves nothing, and Reset stops the sequence.

v1 is code-only: the sequence is written in code. The timeline editor (Add keyframe, Copy sequence) comes later, designed from what porting the maze shows is missing. The source brief is `/Users/u/briefs/vippa-sequence.md`.

## Background

vippa (this repo, published to npm as `vippa`) is a small tweak panel for creative-coding projects. A project builds a panel in a Shadow DOM and binds controls (sliders, checkboxes, colours) to properties of its own settings object. A control holds no value of its own: it reads and writes the object (`read = () => target[key]` in `src/core/control.ts`). Optional sections add features: `persist` saves the values to storage, `actions` adds Copy and Reset buttons, `presets` offers named sets of values, and `fps()` shows a frame-rate meter. Callbacks such as `onFinishChange` fire only on user input (D3 in `DECISIONS.md`). Projects rebuild their picture when a "rebuild" setting changes.

Terms used below:

*   **Rest values:** the values of every bound setting at the moment a sequence engages. They are what `restore()` puts back.
*   **Engaged:** the state from a player's first `apply` or `seek` until `restore()`, whether playing or paused. While engaged, the object holds sequence values, not the user's.
*   **Cut:** a setting that jumps to its new value at the keyframe instead of fading.
*   **Binding:** the table that maps a sequence's keys to the project's object, through a panel (`fromPanel`) or without one (`fromObject`).

## The Problem

The author's creative projects (the first is the maze) each need short animated clips for social media. In those clips, settings change over time: colour drains, motion builds up, glitches flicker. Today each project writes this by hand. The maze's `story.js` is 124 lines: per-setting tracks, a smoothstep easer, a glitch generator, "started since last frame" bookkeeping, and a restore function. None of it can be reused, and none of it shows in vippa's panel.

Three problems block a shared library:

1.  **Playback must reach the picture and a headless export.** Controls hold no value, so playback has to write the project's object, and then everything that reads controls sees playback values: `persist` would save mid-fade values on the next edit, and Reset would compare against them.
2.  **Exports must be frame-exact and repeatable.** The maze's export (`src/export.js` in the maze) makes two passes. The sound pass renders audio from the full glitch list. The video pass sets the story to 0 s, steps the simulation there to warm it up, and then records frame `i` at `i / 60` s. Triggers must not fire twice, and a seek must not fire anything.
3.  **The result must reproduce story.js** to within floating-point noise, or porting the maze will change its clips.

## Goals

*   **G1. Pure evaluation.** The values at `t` depend only on the compiled data, the rest values and `t`. *Test:* evaluating 10 s and then 3 s gives the same values as a fresh evaluation at 3 s.
*   **G2. With or without a panel.** The same definition through `fromPanel` and through `fromObject` gives identical values. Effects may write keys that have no control. *Test:* the same definition, with path keys, a `null` value and an effect that reads and writes a key with no control, gives equal objects at sampled frames through both bindings.
*   **G3. Playback never leaks into saved state.** While engaged:
    *   `persist` saves nothing;
    *   `restore()` and Reset put back the rest values, with colour objects restored in place;
    *   Copy copies what is on screen.

    *Tests:*
    *   the persist key is byte-for-byte unchanged after play, pause, a paused slider edit, scrub and stop;
    *   an `onFinishChange` spy sees no calls during `apply`;
    *   while paused at `t`, `values(panel)` equals `at(t).values` laid over the rest values, for every control path.
*   **G4. A report each frame.** `apply`, `seek` and `restore` return `{ changed, started, active, seek }`. Cut settings that changed are listed in `changed`. The full effect list is readable before playback (`player.effects`). *Test:* item 15 ("G4" and "Fades") checks each field, and that `effects` is readable before the first `apply`.
*   **G5. Explicit trigger rules.** Triggers and effect starts fire for times in `(t0, t1]`. The first `apply` after engaging fires what is at exactly `t`, once. A loop wrap is declared, not guessed. Triggers get a seeded `rng`, so two exports of the same sequence see the same numbers. *Test:* item 15 ("G5").
*   **G6. The maze's story is reproduced.** A frozen copy of `story.js` (with its `params.js` and `config.js`) is a reference in vippa's tests. The same story is written for `vippa/sequence` in fewer lines than story.js's 124. *Test:* the values agree within 1e-9 at every frame for clips of 15, 30, 45 and 60 s, for several seeds and for `GLITCHES` of 0, 1 and 2, and the started glitches match frame for frame (item 20). The `story-shorter` check counts lines.
*   **G7. Size.**
    *   Guidelines, printed by `pnpm size` but not failing it: the sequence core at most 2048 B gzip, the transport section at most 1536 B.
    *   The existing hard budgets (`basic` 7168, extras 2048, colour 13824) stay hard.
    *   The tree-shake checks stay hard: a panel without the sequence contains none of it, and the sequence contains no culori code.

    *Test:* the `size` and `size-guidelines` checks.
*   **G8. A transport section** (play and pause, scrub, loop, current time), optional like `fps()`. Live play runs on the wall clock; only exports are frame-exact. *Test:* item 17.
*   **G9. Rename `presets()` to `scenes()`**, with `presets` kept as an alias for one release. *Test:* item 14, and the `pack` check imports both names from the packed package.

## Non-Goals

*   The timeline editor: Add keyframe, the draft layer, Copy sequence, drawn tracks.
*   Keeping slider edits made while engaged. `restore()` drops them.
*   Live slider edits during playback. The author's rule is to pause, then edit.
*   Panel buttons as triggers. Triggers are functions.
*   Editing individual generated effects.
*   Fading settings that rebuild, or other discrete settings. They cut.
*   Rendering an export from the in-memory sequence.
*   Undoing triggers on seek.
*   OKLab colour blending. Colours cut at arrival until a project needs blending.
*   Time units other than seconds from the start.
*   Live VJ controls: manual Go, an A/B crossfader, tap tempo or BPM.
*   Moving the maze into `examples/`, checking a real export, and the "only code could express it" list. All three wait for the maze's performance work.
*   A held copy of the rest values in core, and the scene check mark, `changes()` and Reset's enabled state reading it. That waits for the editor.
*   More than one engaged sequence per panel. A second one throws.

## Open Questions

*   **When is the `presets` alias removed?** The plan is "after one release". The README marks it deprecated, but this change sets no date.
*   **Real sizes.** The guidelines (2048 B and 1536 B) are estimates. If they are blown, the feature stays and is optimized later (brief).

## Critical User Journeys (CUJs)

### CUJ 1: Preview a sequence in the panel

*   **Given:** a project with a panel bound to its settings object `P`, plus `persist`, `actions` and `scenes`, a sequence built with `sequence(fromPanel(p, P), def)`, and `transport(p, player, { onFrame })`, where `onFrame` rebuilds when `report.changed` is not empty.
*   **When:** the author presses Play, watches, presses Pause at 12 s, drags a slider, presses Copy, then presses Reset.
*   **Then:**
    *   while playing, the sliders follow the sequence and the picture changes;
    *   while paused, effects are muted and the values hold the value track at 12 s;
    *   the slider edit fires `onFinishChange`, so the project rebuilds, but persist saves nothing;
    *   Copy puts the on-screen values on the clipboard;
    *   Reset is enabled. It puts back the values from before Play and drops the slider edit, and persist's stored JSON is unchanged. The restore report reaches `onFrame`, so the project rebuilds any cut setting that changed back.

### CUJ 2: Export a clip headless

*   **Given:** a page with `?render` and no panel, a sequence built with `sequence(fromObject(P), def)`.
*   **When:** the export reads `player.effects` to render the audio. For the video, it calls `apply(0)`, steps the simulation a number of times without calling the player, then calls `apply(i / 60)` for each frame `i` from 0, and finally `restore()`.
*   **Then:**
    *   the effects and triggers at 0 s fire once, on the first `apply(0)`; the later `apply(0)` for frame 0 fires nothing, because its window `(0, 0]` is empty;
    *   the effects that start in each frame are reported once, and match the audio's list;
    *   `restore()` puts `P` back, and a second export of the same sequence gives the same frames and the same trigger numbers.

### CUJ 3: Port the maze's story

*   **Given:** the frozen `story.js` and the port `story-sequence.ts`.
*   **When:** both run over clips of 15 to 60 s with the same seed.
*   **Then:** every setting agrees within 1e-9 at every frame, and the port has fewer lines.

## Technical Plan (Architecture)

### Modules

```text
src/sequence.ts            entry for 'vippa/sequence': export lines only
src/sequence/types.ts      data types only (Keyframe, Effect, Trigger, Generator, Report, Binding, ...)
src/sequence/compile.ts    pure evaluator: compile(def, rest, binding) -> Compiled. No DOM.
src/sequence/bind.ts       fromObject(obj), fromPanel(panel, obj?): binding tables
src/sequence/player.ts     sequence(binding, def) -> Player: engage, apply, seek, restore, report
src/sequence/transport.ts  transport(panel, player, options): the panel section
src/controls/state.ts      + engaged map; persist and reset honour it
src/controls/actions.ts    Reset is enabled while engaged
src/controls/scenes.ts     renamed from presets.ts; scenes() + presets alias; honours engaged
```

Integration files: `src/index.ts` (exports), `package.json` (the `./sequence` export), `vite.config.ts` (the entry), `scripts/size.ts` (fixtures and guidelines), `scripts/boundaries.ts` (checks the new entry), `scripts/pack-check.ts` (imports `vippa/sequence` and `scenes` from the packed package), and `README.md`.

Dependencies:
*   `compile.ts` imports only `types.ts`. It calls the `binding` it is given, but imports nothing from it.
*   `bind.ts` imports `controls/state.ts` (`walk`, `load`, `accepts`, `copy`, `engaged`) and `core/types.ts` (`internals`).
*   `player.ts` imports `compile.ts`, `types.ts` and `report()` from `core/control.ts`.
*   `transport.ts` imports `controls/folder.ts`, `core/styles.ts`, `core/types.ts` and `report()`.
*   Nothing in `src/core/` changes. `scripts/boundaries.ts` gains `sequence.ts` in its list of entry files, so the export-lines-only rule is enforced for it.

### Data flow

```text
rest values (binding.snapshot() at engage)
        │
        ▼
compile(def, rest, binding) ── keys resolved, keyframes snapped, per-key segments, generators run
        │
        ├── track(t)        value track only
        ├── at(t, fx)       { values: effects over track(t), active }
        └── between(t0,t1)  { effects, triggers } starting in (t0, t1]
        │
player.apply(t) ──► binding.write(key, value) for every key whose value differs ──► P / controls
        │                     (no callbacks, colour objects in place)
        └──► Report { changed, started, active, seek }  (project: rebuild, sound)
```

### Public API (`vippa/sequence`)

```ts
type Values = Record<string, unknown>;
type Fade = number | 'since';
type Get = (key: string) => unknown;

interface Keyframe {
  at: number;                 // seconds; snapped to frames when compiling
  scene?: string;             // a name in def.scenes; its values only
  values?: Values;            // custom values; laid over the scene's. null = back to the rest value
  fade?: Fade;                // seconds before `at` that the fade starts; 0 = cut; 'since' = from
                              // the previous keyframe that names the key. Default def.fade
  ease?: (x: number) => number; // default smoothstep x*x*(3-2x)
}

interface Effect {
  at: number; length: number; strength: number;
  level?(t: number): number;  // strength at t, for choosing among overlaps; default strength
  values(get: Get, effect: Effect, t: number): Values; // the values it sets at t (partial)
  [extra: string]: unknown;   // generator data, such as seed
}
interface Trigger { at: number; run(ctx: { t: number; rng: () => number }): void }
interface Generator {
  generate(ctx: { seconds: number; seed: number; get: Get; rng: () => number }):
    (Effect | Trigger)[];
}

interface SequenceDef {
  seconds: number;            // clip length
  seed?: number;              // default 0
  fps?: number;               // frame rate for snapping keyframes; default 60
  fade?: Fade;                // default fade; default 0
  cut?: string[];             // keys that never fade (rebuild settings, stepped numbers, and
                              // colours held as numbers such as 0xff0000, which would fade as garbage)
  scenes?: Scenes;            // scenes that keyframes name, as given to scenes()
  keyframes?: Keyframe[];
  effects?: (Effect | Trigger | Generator)[];
}

interface Report {
  changed: string[];          // cut keys (cut list, or a non-number value) that were written
  started: Effect[];          // effects that started in this call's window
  active: Effect[];           // effects active at t (empty while muted)
  seek: boolean;              // true for seek() and restore()
}

interface Player {
  readonly seconds: number;
  readonly fps: number;
  readonly engaged: boolean;
  readonly effects: readonly Effect[];   // the full list, compiled with the current values
  at(t: number): { values: Values; active: Effect[] }; // pure; writes nothing
  apply(t: number, options?: { wrap?: boolean }): Report;
  seek(t: number): Report;
  mute(flag?: boolean): void;            // effects off (true, the default) or on (false)
  restore(): Report;
  onRestore(cb: (report: Report) => void): () => void;
}

interface TransportOptions {
  label?: string;             // default 'Sequence'
  open?: boolean;             // default true
  icon?: Icon;                // as for folder()
  loop?: boolean;             // default true
  onFrame?(report: Report, t: number): void;
}
interface Transport {
  readonly element: HTMLDetailsElement;  // the folder, as fps() returns
  readonly playing: boolean;
  readonly time: number;
  play(): void;
  pause(): void;
  seek(t: number): void;
  dispose(): void;
}

function sequence(binding: Binding, def: SequenceDef): Player;
function fromObject(obj: object): Binding;
function fromPanel(panel: Panel, obj?: object): Binding;
function transport(panel: Panel, player: Player, options?: TransportOptions): Transport;
```

`get(key)` returns the value-track value at `t` for a key the track names, and the rest value for any other key. A generator's `get` returns rest values. Keys are resolved through the binding (below), so `get('REVEAL')` and `get('Story/REVEAL')` find the same setting.

### The evaluator (`compile.ts`)

`compile(def, rest, binding)` validates the definition, resolves its keys, and builds per-key segments. Every key is turned into the binding's canonical key with `binding.key(name)`, so the evaluator, `rest` and the writer all use one key space.

**Classifying the effect track.** Each item of `def.effects` is, checking in this order:
1.  a generator, if `typeof item.generate === 'function'`;
2.  a trigger, if `typeof item.run === 'function'`;
3.  an effect, if `typeof item.values === 'function'` and `at`, `length` and `strength` are numbers.

Anything else throws `vippa: effect track item <index> is not an effect, a trigger or a generator`. A generator's output is classified the same way, except that a generator inside it throws.

**Validation.** It throws `vippa: ...` errors when:
*   `seconds` is not a positive number;
*   a keyframe names an unknown scene;
*   `binding.key(key)` is undefined: `vippa: keyframe at <at> s names <key>, which nothing has`;
*   a value other than `null` fails `binding.accepts(key, value)`. `null` only needs the key to exist.

**Keyframes.**
*   Each keyframe's time is snapped: `Math.round(at * fps) / fps`. story.js's keyframes are at shares of 15, 30, 45 and 60 s (0.2, 0.38, 0.62, 0.78, 0.9) and at named times built from multiples of 0.05 s, so all of them fall on 1/60 s frames, and snapping changes them only by floating-point rounding.
*   Keyframes are stably sorted by snapped time, so the definition's order breaks ties.
*   A keyframe's values are its scene's `values` with its own `values` laid over them. `null` stands for the key's rest value, `rest[key]`.

**Segments.** For each key `k`, take the keyframes that name `k`, in order: `(T_j, v_j, L_j, ease_j)`.
*   The fade start is `s_j = T_j − L_j` for a number fade. For `'since'`, it is the time of the previous keyframe that names `k`, or 0 if there is none.
*   A key that cuts (in `cut`, or whose value is not a number) has `s_j = T_j`.
*   The start value `from_j` is the value of `k` at `s_j`, worked out from the keyframes before `j` only, or `rest[k]` if there are none.

**`track(t)`.** For each key, let `j` be the last keyframe (in sorted order) whose fade has started: `s_j < t`, or `t >= T_j`.
*   If there is none, the value is `rest[k]`.
*   If `t >= T_j`, the value is `v_j`.
*   Otherwise it is `from_j + (v_j − from_j) × ease_j((t − s_j) / (T_j − s_j))`.

With `'since'`, each key eases from its previous keyframe's value to the next, as story.js does (lines 8 to 10 and its `apply`). A keyframe at 0 cuts at 0, and the first keyframe of a key at `T > 0` eases from the rest value over `[0, T]`.

**Random numbers.** `rngOf(state)` is story.js's LCG (line 36): `state = (state × 1664525 + 1013904223) >>> 0; return state / 4294967296`.
*   Each generator gets its own `rngOf(seed × 7919 + 17)`, as story.js's `glitchesFor` does.
*   Trigger `i` (its index among the triggers, in sorted order) gets a fresh `rngOf((seed × 7919 + 17 + (i + 1) × 2654435761) >>> 0)` each time it fires, so every pass sees the same numbers.

**Effects and triggers.**
*   Generators run with `{ seconds, seed, get, rng }`, where `get` reads `rest`. The results are merged with the literal items and stably sorted by `at`. Effect and trigger times are not snapped, because story.js glitch times aren't on frames.

**`at(t, effectsOn)`.**
*   The output starts as `track(t)` for every track key.
*   If effects are on, collect the effects with `at <= t < at + length`. Then pick the winner: the effect with the highest `level ? level(t) : strength`, iterating in sorted order and replacing only on a strictly higher level (story.js's rule).
*   If the winner's level is above 0, lay `winner.values(get, winner, t)` over the output, after resolving each key it returns with `binding.key`. A key that doesn't resolve throws `vippa: effect at <at> s writes <key>, which nothing has`.
*   `active` lists every active effect.

**`between(t0, t1, inclusiveStart)`.** Returns the effects and triggers whose `at` is in `(t0, t1]`, or in `[t0, t1]` when `inclusiveStart` is set, in sorted order.

### The writer (`player.ts`)

`sequence(binding, def)` compiles once with `binding.snapshot()`, so a bad definition throws at creation.

**Engaging.** The first `apply` or `seek` while not engaged:
*   sets `rest = binding.snapshot()`;
*   compiles again with `rest`, so each play starts from the current settings;
*   calls `binding.engage(() => this.restore())`, which throws if another player is engaged on the same panel;
*   forgets the previous `t`.

**Writing.** For each key in the output of `at(t, !muted)`, plus each key the previous frame's effect wrote that isn't in the output (which gets `rest[key]`), the writer calls `binding.write(key, value)` only if the value differs from `binding.read(key)`. Values are compared with `Object.is`, or channel by channel (`r`, `g`, `b`, `a`) for objects. Comparing against the object itself means a paused slider edit is overwritten by the next `seek` or `apply`. `changed` lists every written key that is in `cut` or holds a non-number.

**`apply(t, { wrap })`:**
1.  If `t` is before the previous `t` without `wrap`, throw `vippa: apply(t) went back in time; call seek(t), or apply(t, { wrap: true }) for a loop`.
2.  Write the values at `t`.
3.  Work out the window:
    *   the first call after engaging: `[t, t]`;
    *   `wrap`: `(prev, seconds]` followed by `[0, t]`;
    *   otherwise: `(prev, t]`.
4.  Run the triggers due in the window, in order. A throwing trigger is reported with `report()` (`console.error('[vippa]', ...)`), and the rest still run.
5.  Return the started effects (none while muted) and the active effects.

**`seek(t)`.** Writes the values at `t`, sets the previous `t`, fires nothing, and returns `seek: true` with `started: []`.

**`restore()`.** If not engaged, it returns an empty report. Otherwise it calls `binding.restore(rest)`, which writes every rest value back (colour objects in place), and reports in `changed` the cut keys that differed. It then calls `binding.release()` and the `onRestore` listeners (a throwing listener is reported), and returns the report with `seek: true`.

**`effects`.** While engaged, the compiled effects. While not, it compiles with `binding.snapshot()` on each read, so callers read it once.

### Binding tables (`bind.ts`)

```ts
interface Binding {
  key(name: string): string | undefined;      // canonical key, or undefined if nothing has it
  accepts(key: string, value: unknown): boolean;
  read(key: string): unknown;
  write(key: string, value: unknown): void;   // silent; colour objects in place
  snapshot(): Values;                          // every bound key, canonical, objects copied
  restore(values: Values): void;
  engage(stop: () => void): void;
  release(): void;
}
```

Keys are panel paths such as `Look/SATURATION`. A binding resolves a name by its last segment where it has no folders.

**`fromObject(obj)`.**
*   `key(name)`: the last segment of `name` (`SATURATION`), if it is an own property of `obj`.
*   `accepts`: same `typeof`, not null; for object values, numeric `r`, `g` and `b` channels.
*   `write`: `Object.assign` into an existing object, otherwise plain assignment.
*   `snapshot`: every own enumerable key.
*   `engage` and `release` do nothing.

**`fromPanel(panel, obj?)`.**
*   Controls come from `walk(internals(panel))`, walked once per `fromPanel` call. A control added later is not bound.
*   `key(name)`, in order:
    1.  `name`, if it is a control path;
    2.  the one control path whose last segment is `name`'s last segment (two or more throw `vippa: <name> matches several controls; use its path`);
    3.  the last segment, if it is an own property of `obj`.
*   `accepts` uses `accepts()` from `state.ts`, as scenes do.
*   `write` uses `load(entry, value, false)`, which writes and shows without callbacks and changes colour objects in place. Keys without a control are written to `obj` as in `fromObject`.
*   `snapshot` covers every control path, plus each own key of `obj` that no control's last segment names, so no setting appears twice.
*   `engage(stop)` sets `engaged.set(root, stop)`, or throws `vippa: another sequence is engaged in this panel` if the root already has one. `release()` deletes it.

### Engaged mode (`state.ts`, `actions.ts`, `scenes.ts`)

*   `export const engaged: WeakMap<ShadowRoot, () => void> = new WeakMap()` in `src/controls/state.ts`. A panel and its folders share one shadow root, so a folder's `persist` and Reset see it too. A folder's Reset stops the whole sequence, not only that folder's keys, because the sequence's rest values cover the whole panel.
*   **`persist`:** its queued save returns without saving while `engaged.has(root)`.
*   **`reset(container)`:** if `engaged.get(root)` exists, calls it (which restores) and returns.
*   **`actions`:** Reset is enabled while `engaged.has(root)`, even if nothing differs from `base`.
*   **`scenes`:** `apply(name)` first calls `engaged.get(root)?.()`, then applies the scene as usual.
*   **Copy** needs no change: `values()` reads the object, which holds the frame on screen.
*   **Paused edits:** a slider edit while engaged writes the object and fires `onFinishChange` as usual, but persist doesn't save it. The next `seek` or `apply` writes the sequence's values over it for every key the sequence holds, and `restore()` drops it.
*   The scene check mark and `changes()` keep reading the live values. The transport calls `panel.refresh()` on pause and after a restore.

### The transport (`transport.ts`)

`transport(panel, player, options)` builds a folder in the panel, like `fps()`. Its CSS starts with `/*rg:transport*/` and is attached with `adopt()`. The folder holds one row, `.rg-transport`:
*   a Play/Pause button (text "Play" or "Pause", `aria-pressed`);
*   a range input from 0 to `seconds`, step `1 / player.fps`;
*   an `<output>` showing `12.3 / 45.0 s`, updated through its text node's `data`, as `fps()` does, so no mutation observer wakes each frame;
*   a "Loop" checkbox;
*   an "Effects while paused" checkbox, unchecked by default.

Behaviour, with `t` the transport's time:
*   **Play:**
    1.  If `t >= seconds`, set `t = 0` and call `apply(0, { wrap: true })` if engaged, or `apply(0)` if not, so what is at 0 s fires again. Otherwise, if the player isn't engaged, call `apply(t)`, which fires what is at `t`.
    2.  Unmute, set `last = performance.now()`, and start a `requestAnimationFrame` loop.
    3.  On each frame, add `(now − last) / 1000` to `t`, then:
        *   if `t >= seconds` with loop on: `t = t % seconds`, then `apply(t, { wrap: true })`;
        *   if `t >= seconds` with loop off: `t = seconds`, `apply(seconds)`, then pause;
        *   otherwise: `apply(t)`.
*   **Pause:** stop the loop, `mute(!showEffects)`, `seek(t)`, then `panel.refresh()`.
*   **Scrub** (the `input` event), and the handle's `seek(t)`: pause if playing, clamp `t` to `[0, seconds]`, and `seek(t)`.
*   **Effects while paused:** re-mute and `seek(t)`.
*   **`player.onRestore`:** pause without seeking, keep `t`, refresh the readout, and call `panel.refresh()`.
*   Every report, including a restore's, is passed to `onFrame(report, t)`.
*   **`dispose()`:** stops the loop, calls `player.restore()` (so engaged mode never outlives the transport), unsubscribes, and removes the folder.

### Rename (`scenes.ts`)

`src/controls/presets.ts` becomes `src/controls/scenes.ts` (`git mv`):
*   The types are renamed: `Scene`, `Scenes`, `ScenesControl`, `ScenesOptions`.
*   The default label is "Scenes".
*   The CSS marker and class become `/*rg:scenes*/` and `.rg-scene`.
*   The error messages become `vippa: scene ${name} names ${path}, which no control has`, `vippa: scene ${name} gives ${path} a value its control rejects` and `vippa: no scene named ${name}`.
*   `presets(panel, list, options)` stays as a deprecated alias that calls `scenes(panel, list, { label: 'Presets', ...options })`, and the old type names stay as deprecated aliases.

### Size

`scripts/size.ts` gains three fixtures:
*   `sequence`: `sequence` and `fromObject` only, headless;
*   `sequence-panel`: panel, number, `sequence` and `fromPanel`;
*   `transport`: `sequence-panel` plus `transport`.

It prints `sequence core: <gzip of sequence − gzip of empty> B gzip (guideline 2048)` and `transport: <transport − sequence-panel> B gzip (guideline 1536)`, and neither fails the run. `MARKERS` replaces `presets` with `scenes` and gains `transport`, so the existing marker loop fails if `panel-number` contains the transport. Two hard checks are added:
*   `panel-number` must not contain the sequence's error string `which nothing has`;
*   the `sequence` fixture must contain neither `oklab` nor `lrgb`.

## Alternatives Considered

### A display-only layer that playback writes to

*   **Pros:** saved state could never see playback values.
*   **Cons:** controls read the project's own object, so this can't reach the picture or a headless render.
*   **Reason for Rejection:** controls hold no value (`read = () => target[key]` in `src/core/control.ts`), so the layer would show values the picture never uses.

### A held copy of the rest values in core, now

*   **Pros:** persist, Copy, Reset, `changes()` and the check mark could all read the rest values while engaged.
*   **Cons:** it changes core's data model, and only the timeline editor needs it.
*   **Reason for Rejection:** engaged mode covers v1 without touching `src/core/` (brief, "held copy waits for the editor").

### Engaged mode with Copy frozen too

*   **Pros:** Copy could never copy playback values by mistake.
*   **Cons:** it needs the held rest copy above, and it stops the author grabbing a paused frame's values, which is how a look found in playback is kept.
*   **Reason for Rejection:** the cost outweighs the benefit for v1 (brief).

### Panel authoring in v1

*   **Pros:** sequences could be made without code.
*   **Cons:** the editor's needs (draft layer, Add keyframe) aren't known until a real project is ported.
*   **Reason for Rejection:** start code-only, port the maze, then design the editor from what was missing (brief).

### Live slider edits that win until the next keyframe, or every paused drag making a keyframe

*   **Pros:** quick exploration during playback.
*   **Cons:** playback and edits fight over the same object, and stray drags would change the sequence.
*   **Reason for Rejection:** pause, change the sliders, then (later) press Add keyframe (brief).

### Per-setting keyframes as a separate concept

*   **Pros:** a track per setting, as story.js has.
*   **Cons:** two kinds of keyframe to learn and to draw later.
*   **Reason for Rejection:** a keyframe with a single value does the same job.

### Several time units (shares of the clip, beats), or one fade style for the whole sequence

*   **Pros:** a story could be stretched to any clip length.
*   **Cons:** mixing units made story.js hard to read; one fade style can't express a cut next to a slow drain.
*   **Reason for Rejection:** seconds only, and a fade length per keyframe. A project that wants shares computes seconds in code, as the port does.

### A stripped-down maze stand-in inside vippa

*   **Pros:** a reference that vippa owns.
*   **Cons:** it would drift from the real story and prove nothing about it.
*   **Reason for Rejection:** the frozen `story.js` is the reference until the maze moves into `examples/` after its performance work.

### Keys by the object's own names only

*   **Pros:** headless for free.
*   **Cons:** names are not unique across folders, and scenes are keyed by path.
*   **Reason for Rejection:** keys are panel paths, and each binding resolves a name to its canonical key (see Binding tables), so both bindings take the same definition. Recorded as D4 in `build-what-users-u-briefs-vippa-sequence.decisions.md`.

### Effects as declarative data instead of functions

*   **Pros:** they could be copied out and drawn on the track.
*   **Cons:** they need a built-in flicker or an escape hatch to express the maze's glitches.
*   **Reason for Rejection:** functions express the maze's glitches today; data can come with the editor (brief).

### Guessing playback direction from the previous `t`

*   **Pros:** callers wouldn't need `seek` or `wrap`.
*   **Cons:** the export's second pass and a loop look like backward seeks.
*   **Reason for Rejection:** the caller declares a seek or a wrap (brief, contradiction 5).

### Recompiling only when a generator's declared inputs change

*   **Pros:** saves one compile per play.
*   **Cons:** the segments also hold rest values, so a slider changed between plays would fade from a stale value; generators need an `inputs` list.
*   **Reason for Rejection:** a compile takes microseconds for the maze's size, so the player compiles on every engage.

## Risks & Mitigations

*   **Engaged mode outliving its player**, which would leave persist off. *Mitigation:* `restore()` is the only way out, and every exit path calls it: Reset (enabled while engaged), a scene click, the transport's `dispose()`. A second player on the same panel throws instead of overwriting the first's stop.
*   **Paused edits are lost on restore.** This is intended (Non-Goals), and the README says so.
*   **Parity depends on an external file.** The frozen copy in `test/reference/maze/` pins it; a later change to the maze doesn't affect vippa's tests.
*   **Per-frame cost.** `apply` scans each key's segments and the active effects. For the maze (about 15 keys, a few hundred glitches) that is far below a frame. Writes are skipped when a value equals the object's, so the DOM isn't touched for unchanged controls. `effects` compiles on each read while not engaged, which the README notes.
*   **User code that throws.** A throwing trigger or `onRestore` listener is reported, and the rest still run, because they have side effects. A throwing effect `values` or `level` is the project's bug in a frame loop and propagates to the caller.
*   **Colours held as numbers** would fade as garbage. They must be listed in `cut` (D21 in the decisions file).

## Non-Functional Requirements

*   **Performance:** `apply` runs once per frame; see Risks & Mitigations.
*   **Size:** guidelines as in G7. The state functions grow by a few bytes, within the existing extras budget of 2048 (1686 today).
*   **Compatibility:**
    *   `presets` and its types keep working for one release.
    *   The scenes section and its rows change class names (`.rg-preset` becomes `.rg-scene`). These are internal to the shadow root.
    *   `examples/flow-field` keeps calling `presets()`.
*   **Errors:** misuse throws `vippa: ...`. A throwing trigger or `onRestore` listener is reported with `console.error('[vippa]', ...)`, as callbacks are (D3 in `DECISIONS.md`).

## Additional Resources

*   Brief: `/Users/u/briefs/vippa-sequence.md`.
*   Reference: the maze's `creations/001-maze/src/story.js` in the `u840903` repo, copied on 2026-12-13 to `.verk/reference/maze/`.
*   `DECISIONS.md` D3 (callbacks fire only on user input), D22 (`.js` specifiers in `src`), D25 (don't edit `DECISIONS.md`), D40 (the `basic` budget).

## Future Improvements

*   The timeline editor, with a held copy of the rest values and a draft layer.
*   Colour blending through an optional `mix` on the colour control.
*   Effect markers on the scrub bar.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Follow the repo's patterns:
*   files in `src` use `.js` import specifiers; tests and fixtures use `.ts` (D22);
*   errors start with `vippa:`;
*   reported errors go through `report()` from `src/core/control.ts`;
*   class names start with `rg-`;
*   with `isolatedDeclarations`, every exported function has an explicit return type;
*   Biome formatting (2 spaces, width 100, single quotes);
*   no edits to `DECISIONS.md`, `examples/` or any file outside the scope.

### Phases

Each phase ends with the named checks passing.

1.  **Rename and engaged mode:** items 7, 8, 9, 14, the `MARKERS` change in 12, item 16's engaged tests that need no sequence (persist and Reset with `engaged` set by hand), and the README rename in 21. Checks: lint, typecheck, boundaries, build, size, tests, e2e, pack.
2.  **Sequence core:** items 1 to 4, 6, 10, 11, the boundaries change in 12a, the `sequence` fixture in 13, item 15, and the rest of item 16. Checks: the above, plus node-import, publint and tests-sequence for the files that exist.
3.  **Transport:** items 5 and 17, the other two fixtures, and the size lines in 12.
4.  **Maze reference and port:** items 18 to 20. Check: story-shorter.
5.  **README "Sequences" section** (item 21), and the pack check in 12b.

### Target Files to Create/Modify

#### 1. `src/sequence/types.ts` (Create)

*   **Type / Scope:** TypeScript types only.
*   **Proposed Changes:** `Values`, `Fade`, `Get`, `Keyframe`, `Effect`, `Trigger`, `Generator`, `SequenceDef`, `Report`, `Binding`, `Player`, `Transport` and `TransportOptions`, as in the Technical Plan, each with a doc comment. Imports: `import type { Panel } from '../core/types.js'`, the icon type from wherever `folder()` takes it, and `import type { Scenes } from '../controls/scenes.js'`.

#### 2. `src/sequence/compile.ts` (Create)

*   **Type / Scope:** the pure evaluator. No DOM, no imports outside `./types.js`.
*   **Proposed Changes:**
    *   `smoothstep`;
    *   `rngOf(state)` (story.js's LCG);
    *   `compile(def, rest, binding)`, returning `{ seconds, fps, effects, triggers, keys, track(t), at(t, effectsOn), between(t0, t1, inclusiveStart) }`.

    Follow the Technical Plan for: classifying the effect track (in the stated order), key resolution, validation (`null` skips `accepts`), snapping, segments, the rng formulas for generators and triggers, the winner rule, unresolved effect keys, and windows. Values are compared by `Object.is`, or by `r`, `g`, `b` and `a` channels for objects.

#### 3. `src/sequence/bind.ts` (Create)

*   **Type / Scope:** binding tables.
*   **Proposed Changes:** `fromObject(obj)` and `fromPanel(panel, obj?)`, as in the Technical Plan, including `key()` resolution in its stated order and the de-duplicated `snapshot`. `fromPanel` imports `walk`, `load`, `accepts`, `copy` and `engaged` from `../controls/state.js`, and `internals` from `../core/types.js`.

#### 4. `src/sequence/player.ts` (Create)

*   **Type / Scope:** the writer.
*   **Proposed Changes:** `sequence(binding, def): Player`, with engage, `apply`, `seek`, `mute`, `restore`, `onRestore`, `effects`, `at`, `engaged`, `seconds` and `fps`, as in the Technical Plan.
    *   It compiles at creation, so a bad definition throws there, and compiles again at every engage.
    *   It compares against `binding.read(key)` before writing; it keeps no cache of written values.
    *   It remembers the keys the last frame's effect wrote, so they go back to their rest values when the effect ends.

#### 5. `src/sequence/transport.ts` (Create)

*   **Type / Scope:** the panel section.
*   **Proposed Changes:** `transport(panel, player, options): Transport`, as in the Technical Plan.
    *   CSS constant starting `/*rg:transport*/`, using the theme variables the other sections use (`--f`, `--a`, `--mu`, `--fg`).
    *   Built on `folder()`, like `src/controls/fps.ts`, and registered as a child, so disposing the panel disposes it.
    *   Listeners use the folder's `signal`.
    *   The readout updates a text node's `data`, as `fps.ts` does.

#### 6. `src/sequence.ts` (Create)

*   **Type / Scope:** entry, export lines only.
*   **Proposed Changes:** `export { sequence } from './sequence/player.js'`, `export { fromObject, fromPanel } from './sequence/bind.js'`, `export { transport } from './sequence/transport.js'`, plus `export type { ... } from './sequence/types.js'`.

#### 7. `src/controls/state.ts` and `src/controls/actions.ts` (Modify)

*   **Type / Scope:** engaged mode.
*   **Proposed Changes:**
    *   `state.ts`: add `engaged`. `persist` skips the save while `engaged.has(section.root)`. `reset` calls `engaged.get(root)` and returns when it exists. Update the doc comments.
    *   `actions.ts`: in `update()`, Reset is enabled when `engaged.has(root)` or something has moved.

#### 8. `src/controls/presets.ts` → `src/controls/scenes.ts` (Rename and Modify)

*   **Type / Scope:** the rename, plus engaged mode.
*   **Proposed Changes:**
    *   Rename as in the Technical Plan, with the three new error strings.
    *   `apply` calls `engaged.get(section.root)?.()` first.
    *   Add a deprecated `presets` wrapper and the deprecated type aliases `Preset`, `Presets`, `PresetsControl` and `PresetsOptions`.

#### 9. `src/index.ts` (Modify)

*   **Type / Scope:** exports.
*   **Proposed Changes:** export `scenes`, `presets` and both sets of types from `./controls/scenes.js`.

#### 10. `package.json` (Modify)

*   **Proposed Changes:** add `"./sequence": { "types": "./dist/sequence.d.ts", "default": "./dist/sequence.js" }`, and add `"timeline"`, `"keyframes"` and `"animation"` to `keywords`. The version is not bumped.

#### 11. `vite.config.ts` (Modify)

*   **Proposed Changes:** add `sequence: 'src/sequence.ts'` to `lib.entry`.

#### 12. `scripts/size.ts` (Modify)

*   **Proposed Changes:** as in the Technical Plan's Size section.
    *   Add the fixtures `sequence`, `sequence-panel` and `transport` to `names`.
    *   Print the two guideline lines.
    *   Add the two hard checks.
    *   Change `MARKERS` (`presets` becomes `scenes`, plus `transport`).

#### 12a. `scripts/boundaries.ts` (Modify)

*   **Proposed Changes:** add `'sequence.ts'` to the entry list (`['index.ts', 'color.ts', 'icon.ts']`).

#### 12b. `scripts/pack-check.ts` (Modify)

*   **Proposed Changes:** add `'scenes'` to the list of core exports checked. Import `vippa/sequence` in the smoke script and check that `sequence`, `fromObject`, `fromPanel` and `transport` are functions. Add an `import { sequence } from 'vippa/sequence'` line to the generated `check.ts`, so its types are checked too.

#### 13. `test/fixtures/sequence.ts`, `test/fixtures/sequence-panel.ts`, `test/fixtures/transport.ts` (Create)

*   **Proposed Changes:** small `run()` functions in the style of `test/fixtures/extras.ts`, each with one keyframe, one effect and one trigger. `sequence.ts` imports only from `../../src/sequence.ts`. The other two also import `panel` and `number` from `../../src/index.ts`.

#### 14. `test/presets.test.ts` → `test/scenes.test.ts` (Rename and Modify)

*   **Proposed Changes:**
    *   Use `scenes`, `.rg-scene`, the summary "Scenes" and the new error strings.
    *   Add tests that `presets` still works, with the summary "Presets".
    *   Add a test that clicking a scene while engaged restores first and then applies the scene.

#### 15. `test/sequence.test.ts` (Create)

*   **Type / Scope:** compile and player, headless and with a panel.
*   **Proposed Changes:**
    *   **G1:** `at(10)` then `at(3)` equals a fresh `at(3)`. Also `track` vs `at` with effects muted.
    *   **Fades:**
        *   a number fade reaches its value at `at`;
        *   a fade of 0 cuts;
        *   `'since'` eases from the previous keyframe;
        *   overlapping fades start from the value at their start;
        *   `null` returns to the rest value, and compiles through both bindings;
        *   strings, booleans and `cut` keys switch at arrival and appear in `changed`;
        *   the first `apply(0)` with no keyframe at 0 reports `changed: []`;
        *   snapping moves 1.004 s to 1 s at 60 fps.
    *   **Scenes:** after `apply` to a keyframe naming a scene, the values are that scene's literal values. `entry.base` and the stored scene key are unchanged, even after `panel.refresh()`.
    *   **Effects:** the strongest wins, using `level(t)`; ties go to the earlier effect; effect-only keys go back to their rest value when the effect ends; muting removes the effects; an effect that writes an unknown key throws.
    *   **Classification:** an item with `generate`, `run` or `values` is a generator, trigger or effect in that order; anything else throws.
    *   **G5:**
        *   the first `apply(0)` fires the t=0 trigger once, and repeated `apply(0)` fires nothing;
        *   `seek` fires nothing;
        *   `apply` backwards throws;
        *   `wrap` fires `(prev, seconds]` and `[0, t]`;
        *   after `restore()`, a second pass fires the same triggers with the same `rng` numbers.
    *   **Engaging:** a value changed between two plays is the new fade start; a generator sees the new rest values; a second player engaged on the same panel throws.
    *   **Paused edits:** pause, edit a held key, `seek(t)`: the object equals `at(t).values` again.
    *   **G2:** the same definition (path keys, a `null` value, an effect that reads and writes a key with no control) through `fromPanel(p, obj)` (controls in folders) and through `fromObject(clone)` gives equal values at sampled frames. `clone` is a deep copy of `obj` (colour objects copied), so the two never share objects.
    *   **G4:** `player.effects` is readable before the first `apply`.
    *   **Errors:** unknown keys, ambiguous names and rejected values throw.

#### 16. `test/engaged.test.ts` (Create)

*   **Type / Scope:** G3.
*   **Proposed Changes:** a panel with folders, a colour control (from `../src/color.ts`), `persist` with in-memory storage (copy the local `memory()` function from `test/state.test.ts`), and `actions`.
    *   Play several frames, then make a paused slider edit with `setAndFire`. The stored JSON is byte-for-byte unchanged, and the `onFinishChange` spy saw only the user edit.
    *   The Reset button is enabled while engaged. Reset (the button and the free `reset()`) restores the rest values. The colour object is the same object with its old channels.
    *   While paused (muted) at `t`, `values(p)` equals `at(t).values` laid over the rest values, compared for control paths only.
    *   After `restore()`, a slider edit saves again.

#### 17. `test/transport.test.ts` (Create)

*   **Type / Scope:** G8, in the browser.
*   **Proposed Changes:**
    *   The section and its row render, with the `/*rg:transport*/` style adopted.
    *   Play advances time over a few frames (`nextFrame()` from `test/helpers.ts`, in a loop), and the bound value follows.
    *   Pause stops it and mutes the effects; the "Effects while paused" toggle shows them.
    *   Scrubbing and the handle's `seek` pause and seek.
    *   With loop on, `t` wraps below `seconds` and `wrap` is used; with loop off, playback stops at the end. Play at the end fires the t=0 trigger again.
    *   `onFrame` receives the reports, including the restore report after Reset.
    *   Reset while playing pauses the transport.
    *   `dispose()` stops the loop and restores.

#### 18. `test/reference/maze/story.ts`, `test/reference/maze/params.ts`, `test/reference/maze/config.ts` (Create)

*   **Type / Scope:** frozen reference, copied from `/Users/u/p/reglage/.verk/reference/maze/` (`story.js`, `params.js`, `config.js`, taken 2026-12-13).
*   **Proposed Changes:** copy byte for byte, then make only these edits, and list them in a header comment on each file:
    1.  add `// @ts-nocheck` and `// biome-ignore-all lint: frozen copy of the maze's story.js` to all three files;
    2.  in `story.ts`, change `'./flow/params.js'` to `'./params.ts'`; in `params.ts`, change `'./config.js'` to `'./config.ts'`;
    3.  run `biome format --write` on the three files.

    No logic changes. `story.ts`'s header notes that the original is 124 lines.

#### 19. `test/reference/maze/story-sequence.ts` (Create)

*   **Type / Scope:** the port, typed and linted.
*   **Proposed Changes:** `storyDef(seconds, seed): SequenceDef`, reproducing story.js on `vippa/sequence`:
    *   keyframes at `seconds × share` (and the named ones) with `fade: 'since'`;
    *   one `Generator` that ports `glitchesFor`, using `ctx.rng` and `ctx.get('GLITCHES')`;
    *   glitch effects with `level(t) = k × flicker(t, seed)`, and `values` setting `GLITCH`, `GLITCH_SEED`, `REVEAL` and `EXPOSURE` from `get`.

    It must have fewer than 124 lines, the length of the original story.js.

#### 20. `test/story.test.ts` (Create)

*   **Type / Scope:** G6.
*   **Proposed Changes:** for `seconds` in [15, 30, 45, 60], `seed` in [0, 1, 7, 42] and `GLITCHES` in [1], plus `GLITCHES` 0 and 2 for 30 s with seed 1:
    *   Reset the reference `P` from `DEFAULTS` (both from `./reference/maze/params.ts`), set `GLITCHES`, and call `createStory(seconds, seed)` from `./reference/maze/story.ts`, which returns `{ apply(t), restore() }`.
    *   Make `obj = { ...DEFAULTS, GLITCHES }` and call `sequence(fromObject(obj), storyDef(seconds, seed))`.
    *   For each frame `i` from 0 to `seconds × 60` inclusive, call `apply(i / 60)` on both. Every key story.js touches must agree within 1e-9, and the started glitches must match (`t`, `d`, `k` and `seed` against `at`, `length`, `strength` and `seed`).
    *   On the vippa player only: `seek(0)`, then a second pass from frame 1 gives the same values as its first pass, and the frame-0 window fires nothing.
    *   Finally `restore()` on both leaves `P` and `obj` equal to their start.

#### 21. `README.md` (Modify)

*   **Type / Scope:** docs. Use the `bruk:readme` skill in edit mode (user convention for this repo).
*   **Proposed Changes:**
    *   Rename presets to scenes in the API section, noting that `presets` is a deprecated alias.
    *   Add a "Sequences" section: a short example with keyframes, a scene keyframe, an effect and a trigger; `fromPanel` and `fromObject`; the transport and `onFrame`; the report; engaged mode (persist frozen, Reset stops, Copy copies the frame, paused edits are dropped on restore); colours held as numbers belong in `cut`; and an export loop (`effects` read once, `apply`, `restore`).

### Verification Plan

The checks below run from the repo root. Baseline checks are the commands the scan's probe ran on `main`, plus `e2e` and `pack` from CI. The new checks prove the feature as a user would use it.

```json
{"scope": ["src/sequence.ts", "src/sequence/", "src/controls/state.ts", "src/controls/actions.ts", "src/controls/presets.ts", "src/controls/scenes.ts", "src/index.ts", "test/fixtures/sequence.ts", "test/fixtures/sequence-panel.ts", "test/fixtures/transport.ts", "test/presets.test.ts", "test/scenes.test.ts", "test/sequence.test.ts", "test/engaged.test.ts", "test/transport.test.ts", "test/story.test.ts", "test/reference/maze/", "scripts/size.ts", "scripts/boundaries.ts", "scripts/pack-check.ts", "package.json", "vite.config.ts", "README.md"],
 "checks": [
  {"id": "install", "command": "pnpm install --frozen-lockfile && pnpm exec playwright install chromium firefox webkit", "timeout_s": 900, "baseline": true},
  {"id": "lint", "command": "pnpm lint", "timeout_s": 300, "baseline": true},
  {"id": "typecheck", "command": "pnpm typecheck", "timeout_s": 300, "baseline": true},
  {"id": "boundaries", "command": "pnpm check:boundaries", "timeout_s": 120, "baseline": true},
  {"id": "build", "command": "pnpm build", "timeout_s": 600, "baseline": true},
  {"id": "size", "command": "pnpm size", "timeout_s": 600, "baseline": true},
  {"id": "tests", "command": "pnpm test", "timeout_s": 1800, "baseline": true,
   "fail_regex": "^\\s*(?:FAIL|×)\\s+(.+?)(?:\\s+\\d+ms)?\\s*$",
   "count_regex": "Tests\\s+(?:\\d+ \\w+ \\| )*(\\d+) passed"},
  {"id": "e2e", "command": "pnpm e2e", "timeout_s": 900, "baseline": true},
  {"id": "pack", "command": "pnpm check:pack", "timeout_s": 900, "baseline": true},
  {"id": "publint", "command": "pnpm build && pnpm exec publint --strict", "timeout_s": 600},
  {"id": "tests-sequence", "command": "pnpm vitest run test/sequence.test.ts test/engaged.test.ts test/transport.test.ts test/story.test.ts test/scenes.test.ts", "timeout_s": 1200},
  {"id": "node-import", "command": "pnpm build && node --input-type=module -e \"const m = await import('./dist/sequence.js'); const P = {a: 0, b: 'x'}; const p = m.sequence(m.fromObject(P), {seconds: 2, keyframes: [{at: 1, fade: 1, values: {a: 1}}, {at: 1.5, values: {b: 'y'}}]}); p.apply(0.5); if (Math.abs(P.a - 0.5) > 1e-9) throw new Error('fade ' + P.a); const r = p.apply(1.5); if (P.b !== 'y' || !r.changed.includes('b')) throw new Error('cut'); p.restore(); if (P.a !== 0 || P.b !== 'x') throw new Error('restore'); console.log('sequence: ok');\"", "timeout_s": 600},
  {"id": "story-shorter", "command": "test \"$(wc -l < test/reference/maze/story-sequence.ts)\" -lt 124", "timeout_s": 30},
  {"id": "size-guidelines", "command": "out=$(pnpm size) && echo \"$out\" && echo \"$out\" | grep -Eq 'sequence core: [0-9]+ B gzip \\(guideline 2048\\)' && echo \"$out\" | grep -Eq 'transport: [0-9]+ B gzip \\(guideline 1536\\)'", "timeout_s": 600},
  {"id": "manual-preview", "manual": "In a page with a panel bound to an object, with persist, actions and scenes, add sequence(fromPanel(p, obj), def) and transport(p, player). Press Play: the sliders follow. Pause: values hold and effects stop. Drag a slider, then press Copy: the clipboard has the paused frame. Press Reset: the values from before Play come back. Reload: the saved values are those from before Play."}
 ]}
```

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
