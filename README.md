**vippa** [ˈvɪpːa] *verb* (Swedish): to tip, rock or flip, as a seesaw or a switch does (*vippbrytare*: toggle switch).

<hr />

Tree-shakable panel for tweaking values live in the browser, isolated in Shadow DOM

[![CI](https://github.com/u840903/vippa/actions/workflows/ci.yml/badge.svg)](https://github.com/u840903/vippa/actions/workflows/ci.yml) [![npm](https://img.shields.io/npm/v/vippa)](https://www.npmjs.com/package/vippa)

[![The flow-field example with its vippa panel open](https://raw.githubusercontent.com/u840903/vippa/main/docs/screenshot.jpg)](https://github.com/u840903/vippa/tree/main/examples/flow-field)

```ts
import { panel, folder, number, text, checkbox, button } from 'vippa';
import { color, oklch } from 'vippa/color';

const params = { speed: 1, label: 'hi', visible: true, tint: 'oklch(0.7 0.15 200)', reset() { params.speed = 1; } };

const p = panel({ title: 'Scene' });
number(p, params, 'speed', { min: 0, max: 5 }).onChange((v) => console.log(v));
text(p, params, 'label');
checkbox(p, params, 'visible').listen();
button(p, params, 'reset');
color(folder(p, 'Style'), params, 'tint', { spaces: [oklch] });
```

A ground-up take on [dat.gui](https://github.com/dataarts/dat.gui) with a new API: every control is a free function bound to `obj[key]`, and TypeScript checks that the key holds the right type.

- **Only what you import ships.** A bundle with `panel` and `number` contains no code from the other controls or from culori, and the size budgets are checked on every run ([size check](https://github.com/u840903/vippa/blob/main/scripts/size.ts)).
- **The page can't restyle it or catch its keys.** Page CSS reaches the panel only through `--vippa-*` variables, and typing in a panel field doesn't trigger the page's key handlers ([isolation tests](https://github.com/u840903/vippa/blob/main/test/isolation.test.ts), [panel tests](https://github.com/u840903/vippa/blob/main/test/panel.test.ts)).
- **Colors keep their notation.** `oklch()`, `lab()`, `color(display-p3 …)`, hex, `rgb()` and more are written back in the notation they came in, and untouched values stay byte for byte ([format tests](https://github.com/u840903/vippa/blob/main/test/color-format.test.ts)).
- **Tested in Chromium, Firefox and WebKit** ([test config](https://github.com/u840903/vippa/blob/main/vitest.config.ts)).

## Install

```sh
pnpm add vippa
```

`vippa/color` is part of the same package; culori is installed with it.

## Usage

### Panels and folders

`panel(options?)` creates a panel fixed to the top right of the page, or inside `options.container`. Options: `title`, `icon` (see [Icons](#icons)), `container`, `width` (px, default 260), `labelWidth` (px or a CSS length such as `'50%'`, default `38%`), and `open`. Labels too long for their column end in "…" and show the full name on hover. A fixed panel taller than the window scrolls, with its scrollbar just outside its right edge, while the title row (and the search field, if any) stays at the top. `folder(parent, title, { open?, icon?, header? })` nests a collapsible group; with `header: false` it has no title bar and is always open, its controls in the same inset as an open folder's. Both have `open(flag?)`, `refresh()` and `dispose()`. Disposing a panel or folder removes everything inside it.

### Controls

| Function | Binds to | Notes |
| :--- | :--- | :--- |
| `number(parent, obj, key, { min?, max?, step?, label?, unit? })` | `number` | A slider plus a number box you type into when both `min` and `max` are given; otherwise a box you can drag sideways (Shift ×10, Alt ×0.1) or type into. `unit` is shown after the value, such as `'px'` or `'%'`; typing it is optional. `compact` shows 49000 as `49k` and 1200000 as `1.2M`, and reads `30000`, `30k` and `0.03M` alike |
| `text(parent, obj, key, { label?, multiline? })` | `string` | `multiline` gives a textarea |
| `checkbox(parent, obj, key, { label? })` | `boolean` | |
| `button(parent, obj, key, { label?, shortcut? })` | function | Called with `obj` as `this`; disabled while a returned promise is pending. `shortcut` is a key that clicks it from anywhere on the page, except while typing in a field, and is shown on the button |
| `select(parent, obj, key, { options, label? })` | any | `options` is an array, or a record of label to value |
| `note(parent, text)` | nothing | A line of muted text, such as a hint about keys; line breaks are kept |
| `color(parent, obj, key, { spaces?, label? })` | color | From `vippa/color`; see below |

`note` returns `{ element, set(text), dispose() }`. It holds no value, so `persist` and `changes` skip it, and `search` hides it while a search is typed.

Every control except `button` and `note` returns a handle:

- `get()` and `set(value)`: read and write `obj[key]`. `set` updates the panel and fires no callbacks.
- `onChange(cb)` fires on every input, and `onFinishChange(cb)` once when an edit is committed. Both return an unsubscribe function, and both fire only for user input.
- `listen()` follows outside changes to `obj[key]` every animation frame, except while the user is typing in or dragging that control. `refresh()` does it once.
- `disable(flag?)` and `dispose()`.

A callback that throws is reported with `console.error` and doesn't stop the other callbacks.

### Saving, resetting and copying

These free functions work on a panel or a folder, and address each control by its path: the folder titles and the property name, such as `Maze/width`.

```ts
import { actions, folder, number, onFinishChange, persist } from 'vippa';

const maze = folder(p, 'Maze');
number(maze, settings, 'width', { min: 4, max: 64, step: 1 });
number(maze, settings, 'height', { min: 4, max: 64, step: 1 });

persist(p, { key: 'my-app-tweaks' });   // restore saved values now, save after every edit
onFinishChange(maze, () => rebuildMaze());
actions(p);                             // copy and reset buttons in each header
```

- `actions(panel)` adds two small buttons to the header of the panel and of every section that holds values: **Copy** puts all of that section's values on the clipboard as JSON (the panel's keyed by full path, such as `Maze/width`; a section's by path within it), and **Reset** puts them back where they started, or to the chosen scene. Reset is disabled while nothing it covers has moved, and the panel's buttons are hidden while the panel is closed. Call it after `persist`, so the buttons start from the restored values, and call `refresh()` on it after changing values from code.
- `persist(container, { key, storage? })` restores saved values into the bound objects without firing callbacks, then saves after every committed edit, except while a [sequence](#sequences) is engaged. Call it after adding the controls. It saves only values that differ from the ones the controls were created with, so new defaults in your code apply to anything not tweaked. Stored values whose control is gone, whose type changed, or that the control can't show are skipped. `storage` defaults to `localStorage`. It returns a function that stops saving.
- `changes(container)` returns the values that differ from the ones the controls were created with, by path, for example `{ "Maze/width": 24 }`. `values(container)` returns every value by path.
- `reset(container)` puts every control back to the value it was created with, or to the value the chosen scene gave it, firing `onChange` and `onFinishChange` as a user edit would.
- `onFinishChange(container, cb)` calls `cb(value, path)` once per committed edit to any control inside, with the path relative to that container. It returns an unsubscribe function.

Two controls on the same path (the same key in one folder, or two folders with the same title) make these functions throw.

### Scenes

`scenes(panel, list, { label?, open?, icon? })` adds a section at the top of the panel with one clickable row per scene, showing its name and a short description. Each scene gives values by path, as `changes()` does:

```ts
scenes(p, {
  'Colour, high definition': {
    description: 'Saturated and detailed. Heavy on the GPU.',
    values: { 'Colour/saturation': 1, 'Light/bloom': 0.6, 'Engine/detail': 2 },
  },
  'Black and white, low definition': {
    description: 'Grey and simple. Light on the GPU.',
    values: { 'Engine/detail': 0.5 },
  },
});
```

Clicking one sets the controls it names to its values, and puts the controls that only other scenes name back to the value they were created with, as user edits, so `onFinishChange` and `persist` see them. Controls that no scene names, such as `listen()` readouts, are left alone and don't affect matching. A color without alpha keeps the control's alpha. The scene the current values match is marked with a check; changing something by hand clears the mark. The rows are a radio group: arrow keys move to the next or previous scene and apply it. Call it after `persist`, so it starts from the restored values. Picking a scene also makes it what `reset` and the Reset buttons return to. Pass `key` (and optionally `storage`) to remember the chosen scene across reloads, next to `persist`, which remembers the values. It returns `{ element, apply(name), refresh(), dispose() }`; call `refresh()` after changing values from code. A scene that names a path no control has, or gives a value its control rejects (such as a number outside a slider's range), throws. Clicking a scene while a [sequence](#sequences) is engaged stops the sequence first.

`presets()` is the old name of `scenes()`, and is deprecated: it still works for one more release, with the section titled "Presets" by default, as are the types `Preset`, `Presets`, `PresetsOptions` and `PresetsControl` (now `Scene`, `Scenes`, `ScenesOptions` and `ScenesControl`).

### Sequences

`vippa/sequence` moves settings between looks over time, for animated clips. A sequence has two tracks. The value track holds keyframes at times in seconds, each with a scene or custom values and its own fade. The effect track holds triggers, which run once, and effects, which change values while they last. The sequence is written in code:

```ts
import { fromPanel, sequence, transport } from 'vippa/sequence';

const player = sequence(fromPanel(p, settings), {
  seconds: 30,
  fade: 2, // seconds before each keyframe that its fade starts; 0 cuts
  cut: ['Engine/detail'], // keys that never fade, such as settings that rebuild
  scenes: list, // the scenes that keyframes name, as given to scenes()
  keyframes: [
    { at: 0, scene: 'Black and white, low definition', fade: 0 },
    { at: 10, values: { 'Colour/saturation': 1 } },
    { at: 20, values: { 'Colour/saturation': null }, fade: 'since' }, // null: back to its value before playing
  ],
  effects: [
    // An effect: while it lasts, the strongest one sets its values.
    { at: 12, length: 0.5, strength: 1, values: (get) => ({ 'Light/bloom': (get('bloom') as number) * 2 }) },
    // A trigger: runs once when playback passes it, with a seeded rng.
    { at: 15, run: ({ rng }) => burst(rng()) },
  ],
});
transport(p, player, { onFrame: (report) => report.changed.length && rebuild() });
```

- **Keyframes.** `at` is in seconds and snaps to frames (`fps`, default 60). `fade` is the seconds before `at` that the fade starts, `0` for a cut, or `'since'` to fade from the previous keyframe that names the same setting; the default is the sequence's `fade`, which defaults to 0. `ease` shapes a fade (default smoothstep). Strings, booleans and keys in `cut` switch at arrival. Colors held as numbers (`0xff0000`) must be listed in `cut`, or they fade as garbage; color objects switch at arrival.
- **Effects.** An effect is `{ at, length, strength, values(get, effect, t), level?(t) }`. Among the effects active at a time, the one with the highest `level(t)` (default `strength`) sets its values; `get(key)` reads the value track, or the value before playing. When it ends, keys only the effect set go back. A trigger is `{ at, run({ t, rng }) }`; its `rng` gives the same numbers on every pass. A generator, `{ generate({ seconds, seed, get, rng }) }`, returns effects and triggers when the sequence compiles, seeded by the sequence's `seed`.
- **Bindings.** Keys are panel paths such as `Look/saturation`, or just the property name when only one control has it. `fromPanel(panel, obj?)` writes through the panel's controls, without callbacks, and writes keys that no control has to `obj`; it binds the controls that exist when you call it. `fromObject(obj)` writes a plain object, with no panel, and resolves a path by its last part, so the same sequence runs headless.
- **The player.** `apply(t)` writes the values at `t` and fires the triggers and effects since the previous `t`; time only moves forward, so call `seek(t)` to jump (it fires nothing), or `apply(t, { wrap: true })` for a loop. The first `apply` fires what is at exactly `t`. `at(t)` returns the values without writing them, `mute()` turns the effects off, and `restore()` puts back the values from before the first `apply` or `seek`. Each of `apply`, `seek` and `restore` returns a report: `changed` (the cut keys that were written, so rebuild when it isn't empty), `started` (effects that started, for sound), `active`, and `seek`. `onRestore(cb)` hears every restore, including Reset.
- **The transport.** `transport(panel, player, { label?, open?, icon?, loop?, onFrame? })` adds a section with Play and Pause, a scrub bar, Loop, the time, and "Effects while paused". Play runs on the wall clock. Pausing mutes the effects unless that box is checked. Every report, including a restore's, goes to `onFrame(report, t)`. Its `dispose()` restores.
- **Engaged mode.** From the first `apply` or `seek` until `restore()`, the panel is engaged: `persist` saves nothing, Reset (and the free `reset()`) stops the sequence and puts back the values from before it, clicking a scene stops it first, and Copy copies the values on screen. To change something, pause and drag a slider: the picture follows, but the edit isn't saved, and `restore()` drops it. Only one sequence can be engaged in a panel at a time.

For a frame-exact export, read `player.effects` once (it compiles on each read until the sequence engages), then `apply(i / fps)` for each frame `i`, then `restore()`:

```ts
const effects = player.effects; // for the sound
player.apply(0);
for (let i = 0; i < warmup; i++) step(); // what is at 0 s has fired once
for (let i = 0; i <= 30 * 60; i++) record(player.apply(i / 60)); // apply(0) again fires nothing
player.restore();
```

### Music

`vippa/audio` plays music in a panel section and tells your piece what the music is doing, frame by frame:

```ts
import { audio, fileSource, playlist } from 'vippa/audio';

const music = audio(p, fileSource('track.mp3'), { label: 'Music' });
function frame() {
  const a = music.frame(); // null until the track loads
  if (a) draw(a.level, a.bass, a.mid, a.treble, a.onsets, a.state);
  requestAnimationFrame(frame);
}
```

- **What a frame holds.** `level` (loudness), `bass` (20–250 Hz), `mid` (250–2,000 Hz) and `treble` (2,000–16,000 Hz), each 0–1 against the music's own range (silence left out, so 0 is the quiet end of the music and 1 the loud end) and smoothed; `onsets`, the hits and note starts since the previous `frame()` call while playing (each `{ t, strength }`); `state`, the source's own state, if it has one; and `t`, the music's time.
- **Analysed once.** All of it is worked out when the track loads, from the whole track, not from what is playing. A paused, scrubbed or rendered frame gets the same numbers as a playing one at the same time.
- **`audio(panel, source, options?)`.** Play and Pause, a scrub bar, the time, volume, Load (or drop a file on the section), meters for bass, mid and treble, and the track's name. Pass `tracks` (a name-to-source record) for a drop-down of tracks to choose from: with no source given, the first loads; each loads when chosen; a loaded file joins the list. It loops unless `loop: false`. The audio starts on the first Play, since browsers need a click before sound.
- **`playlist(panel, tracks, options?)`.** A music app's player for `tracks`: the track's name and place, a scrub bar with elapsed and remaining time, Previous, Play/Pause and Next, and the tracks as a list. Picking a track (a row, Previous, Next) plays it; a track that ends stops there, without moving on (`loop: true` loops it instead). Previous goes back to the start of the track after 2 s, otherwise to the one before. Its styles ship only with `playlist`.
- **Scenes.** In either, a track can be a scene, `{ source, before, after }`: seconds before and after its audio on the player's timeline, for what an app shows around it. The scrub bar, the times and Play cover the whole scene; `time` is then below 0 in the before and past the duration in the after (`before` and `after` give the margins), and `frame()` reads silence there.
- **Options for both.** `label` (default "Music"), `open`, `icon`, `volume` (0–1), and `header: false` for a player with no title bar, open in the same inset as a section's, to stand on its own at the top of a panel.
- **Events.** `music.on(event, listener)` returns a function that stops listening. `'load'` gives the track that just loaded, `'play'` and `'pause'` give nothing, `'seek'` gives the time jumped to (by `seek()`, scrubbing, Previous, a track loading, picked or skipped, which starts at its timeline's start, or Play from the end, which starts over; a loop wrapping isn't a seek), and `'end'` says the timeline reached its end and stopped (in place of `'pause'`; never while looping). A listener that throws is reported to the console.
- **Microphone.** `audio()` only: pass `mic: true` for a Mic button, or call `listen()` (or `listen(stream)` for any MediaStream): the section then analyses live input in place of the track, and `frame()` gives its loudness, bands and onsets as they arrive, with no `state`. Live input has no known range, so 0–1 follows the input's own loud end and reads 0 below −70 dB. The input is analysed, not played. Play, or Mic again, stops listening.
- **Sources.** `fileSource(url | Blob | ArrayBuffer)` decodes anything the browser decodes (mp3, wav, ogg, …). A source is any `{ load(context) }` that resolves to `{ buffer, state?, name? }`, so a sound-chip emulator can render a whole tune and record the chip's registers for `state(t)`. Use `fromFile` to pick a source for files that are loaded or dropped, such as `.sid` files.
- **Renders.** `loadAudio(source)` loads and analyses a track without a panel: step `track.at(i / fps)` and `track.state(i / fps)` per frame, take the onsets in each frame's span from `track.onsets`, and write `track.buffer` as the video's audio track.
- **With a sequence.** The player doesn't drive a sequence itself; follow it from the events and `time`:

```ts
const music = playlist(p, tracks);
music.on('seek', (t) => player.seek(Math.max(0, t))); // scrubbing, picking a track
music.on('end', () => player.restore()); // back to the values at rest
function frame() {
  if (music.playing) player.apply(Math.max(0, music.time));
  requestAnimationFrame(frame);
}
```

To play several sequences from one section, pass them by name: `transport(p, { Intro: intro, Loop: loop })` shows a drop-down that picks which one plays, and switching stops and restores the one before. `select(name)` switches from code, and `name` says which is chosen.

#### States

`states()` holds named sequences, one per state, and switches between them by name, for a look that changes with what an app is doing (an AI agent idling, thinking, speaking):

```ts
import { fromObject, stateButtons, states } from 'vippa/sequence';

const agent = states(fromObject(look), {
  idle:     { seconds: 6,   loop: true,  keyframes: [{ at: 0, values: { glow: 0.4 } }] },
  wake:     { seconds: 1.2, next: 'idle', keyframes: [{ at: 0.4, fade: 0.4, values: { glow: 1 } }] },
  thinking: { seconds: 2.5, loop: true,  keyframes: [{ at: 0, values: { spin: 1 } }] },
}, { fade: 0.6 });
stateButtons(p, agent); // a section with a button per state
agent.go('thinking');
function frame(now) { agent.update(now / 1000); /* draw with look */ }
```

- **A state** is a sequence definition plus `loop` (repeat while the state lasts) or `next` (the state to go to when it ends; without either, the last frame holds), and optionally `enter`, the seconds a switch into it fades over (a sharp state, such as an error, wants a short one).
- **`update(now)`** writes the values for the wall-clock time in seconds, from the app's frame loop. **`go(name)`** switches: from the values shown at the next `update`, numbers fade into the new state over `fade` seconds (default 0.6), and other values switch halfway, so a switch mid-fade never snaps. Keys a state doesn't name go back to their rest values. `go(name, { at })` starts the state `at` seconds into its own time, without firing what comes before that point: for scrubbing a timeline that drives the states.
- **One engagement** covers all the states: Reset stops them, `restore()` puts the rest values back. Bound to a panel, running states keep `persist` from saving; bind them to an object of their own (`fromObject`) and combine it with the panel's settings to keep the panel free.
- **`stateButtons(panel, states)`** adds a section with a button per state, the current one pressed. `onChange(cb)` reports every switch, including a `next`.

### Search

`search(panel)` adds a search field under the panel title, for panels with many controls. It filters rows by label, property name and the titles of the folders around them; every word must match, so "physics drag" finds `drag` in the Physics folder. Folders with matches open while you search and go back to how they were when you clear it. Escape clears the field.

### Icons

`panel` and `folder` take an `icon`: any element, shown before the title. `icon(node)` from `vippa/icon` draws a 14px one, in the muted text color, from the format of [Lucide](https://lucide.dev), so any of its icons works as it is, and your bundle holds only the icons you import:

```ts
import { folder } from 'vippa';
import { icon } from 'vippa/icon';
import { Sun, Waves } from 'lucide';

folder(p, 'Motion', { icon: icon(Waves) });
folder(p, 'Light', { icon: icon(Sun) });
```

An icon there is a list of `[tag, attributes]` pairs in a 24×24 box, drawn with a 2px stroke in the muted text color, so you can also write your own. Install `lucide` yourself; vippa doesn't depend on it. `icon()` returns one element, so passing the same one to two folders moves it to the second: call `icon()` once per folder.

### Frame rate

`fps(parent, { label?, open?, icon?, gl? })` adds its own collapsible section (titled "Performance" by default). It shows a graph against the display's frame budget (dashed; 8.33 ms at 120 Hz), drawn in the warning color where it goes above, over an FPS bar: the current rate, where a full bar is the display's rate, with lines at the lowest, average and highest rate of the last 30 seconds (the bar's tooltip gives them). The rate turns the warning color while frames are being dropped. In Chromium-based browsers a MEM bar shows the JavaScript heap: used, against what the browser has reserved, so it drops at each garbage collection (its tooltip gives the limit). Other browsers don't report it, and GPU memory (textures, buffers) isn't readable from WebGL. Until your app reports timings, the graph shows the slowest gap between frames, which sits on the budget line while frames come on time. It counts the browser's animation frames. If your app renders only some frames, call `tick()` on the returned monitor once per rendered frame, and it counts those instead.

To see where a frame's time goes, report it to the monitor. The graph then shows the work per frame, the slower of CPU and GPU time, since the two run side by side; how far it stays below the budget line is your headroom. Bars show the CPU and GPU time per frame as a share of the budget, and the GPU bar's tooltip splits it into compute and render.

```js
const monitor = fps(p, { gl }); // gl: your WebGL2 context, for GPU timing
function frame() {
  monitor.begin(); // CPU time, until end()
  monitor.gpu('compute', () => simulate()); // GPU time, split into compute…
  monitor.gpu('render', () => draw()); // …and render
  monitor.end();
  requestAnimationFrame(frame);
}
```

GPU timing needs the `EXT_disjoint_timer_query_webgl2` extension; without it, or without `gl`, `gpu()` only runs the work. Results arrive a few frames late and are dropped when the GPU reports a disjoint event. A GPU timer gives elapsed time, not cost: a GPU that slows its clock when lightly loaded reports longer times, and one that overlaps a frame with the next (Apple's do) can report more time than a frame lasts. So what the monitor shows is capped by the time between frames, and the GPU bar's tooltip gives the timer's own values. CPU time covers only the work between `begin()` and `end()`, not the browser's own compositing.

### Colors

`color` accepts hex, named colors, `rgb()`, `hsl()`, `hwb()`, `0xRRGGBB` numbers and `{ r, g, b, a? }` objects. Pass more spaces to accept more notations: `lab`, `lch`, `oklab`, `oklch` and `displayP3`, or `allSpaces`. A value in a notation you didn't enable throws an error that names the space to pass.

Edits are written back in the value's own notation, mapped into sRGB or P3 when that notation can't hold the color. Objects are changed in place with linear-sRGB channels, so a three.js `material.color` works as it is. The picker has a square of saturation by brightness at the current hue (OKHSV, so it covers sRGB; P3 colors can be typed and are kept), plus one slider per OKLCH channel: lightness, chroma, hue and, for colors with alpha, alpha.

### Keyboard and styling

Key events from panel controls don't reach the page's bubble-phase listeners, except Tab, Escape, and Ctrl or Meta combinations from controls that aren't text fields. For capture-phase listeners, check `isFromPanel(event)`.

The panel is dark by default; set `--vippa-scheme: light`, or `light dark` to follow the system setting. Theme it with CSS variables on `:root` or on the host element: `--vippa-scheme`, `--vippa-bg`, `--vippa-fg`, `--vippa-muted`, `--vippa-accent`, `--vippa-input-bg`, `--vippa-border`, `--vippa-header-bg`, `--vippa-inset` (the background of an open folder's contents), `--vippa-radius`, `--vippa-font`, `--vippa-row-height`, `--vippa-width` and `--vippa-label-width`.

## Examples

[`examples/flow-field`](https://github.com/u840903/vippa/tree/main/examples/flow-field) is a full-screen WebGL2 flow field with up to 250,000 particles, driven by a panel that uses every control type, `search`, `actions`, `fps`, `persist` and button shortcuts. Run `pnpm examples` and open the printed address.

## Development

Requires Node 22.18 or later and pnpm.

```sh
pnpm install
pnpm exec playwright install chromium firefox webkit
pnpm lint
pnpm typecheck
pnpm test              # browser tests in Chromium, Firefox and WebKit
pnpm build
pnpm size              # size budgets and tree-shaking fixtures
pnpm check:boundaries
pnpm check:pack        # installs the packed tarball into a scratch project
pnpm e2e               # example page test
pnpm examples          # examples on a local dev server
pnpm screenshot        # retakes docs/screenshot.jpg, the README image
```

CI runs the same checks on every push and pull request ([workflow](https://github.com/u840903/vippa/blob/main/.github/workflows/ci.yml)). To release, bump `version` in package.json, then push a matching tag (`git tag v0.1.0 && git push origin v0.1.0`); the [release workflow](https://github.com/u840903/vippa/blob/main/.github/workflows/release.yml) runs the checks and publishes to npm with provenance. After a change to `src/` or `examples/` lands on main, the [screenshot workflow](https://github.com/u840903/vippa/blob/main/.github/workflows/screenshot.yml) retakes the README image and commits it if it changed.

The design (written while the project was called reglage) is in [docs/designs](https://github.com/u840903/vippa/blob/main/docs/designs/time-to-create-a-new-project-this-is-a.md). Report issues on [GitHub](https://github.com/u840903/vippa/issues).

## Credits

Based on the idea of [dat.gui](https://github.com/dataarts/dat.gui) by Google Data Arts Team; no code is copied. Color conversion uses [culori](https://culorijs.org). The scenes' check icon is from [Lucide](https://lucide.dev) (ISC license). The flow-field example is inspired by Tyler Hobbs's essay [Flow Fields](https://www.tylerxhobbs.com/words/flow-fields).

## License

MIT. See [LICENSE](https://github.com/u840903/vippa/blob/main/LICENSE).
