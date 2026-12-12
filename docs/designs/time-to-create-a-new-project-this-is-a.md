# reglage: a tree-shakable panel for tweaking values live in the browser

*   **Author:** Jan K. Griffioen-Järfalk
*   **Status:** Proposed
*   **Date:** 2026-12-12

--------------------------------------------------------------------------------

## Overview

reglage is a new TypeScript library that puts a small panel on a web page so a
developer can change JavaScript values while the page runs: slide a number,
toggle a flag, pick a color, press a button that calls a function. It covers the
same ground as dat.gui, whose last release (0.7.9) dates from 2022, but it is
built from scratch and does not copy dat.gui's API.

Three properties set it apart from dat.gui and its alternatives (lil-gui,
Tweakpane):

1.  **Tree-shakable functional API.** Every control is a free function
    (`number(...)`, `color(...)`). A bundler drops every control the app does
    not import, and importing the package has no top-level side effects.
2.  **Isolation.** The panel lives inside a Shadow DOM root. Page CSS reaches it
    only through `--reglage-*` variables and the host element's placement. Key
    events from panel controls do not reach the page's bubble-phase listeners,
    except Tab, Escape and Ctrl or Meta combinations from non-text controls
    (see Key isolation).
3.  **Modern color.** The color control reads and writes CSS Color 4 notations
    (full list in G4) and writes values back in the notation they came in.

This document is the design for v1: the controls dat.gui had, including
`listen()`, without dat.gui's presets and save/load.

## Problem Statement

Creative coders, three.js users and game developers need a fast way to tune
values at runtime. The tools they use today all have at least one of these
gaps:

*   **No tree-shaking.** dat.gui, lil-gui and Tweakpane are class-based. A
    bundler cannot drop class methods the app does not call, so an app that
    uses one slider pays for every control.
*   **Leaky isolation.** lil-gui and dat.gui render into the page's DOM, so
    page CSS can restyle them. Key presses in their text fields bubble to the
    page, where a game's own key handlers react to them.
*   **sRGB-only color.** None of them reads or writes `oklch()`, `lab()` or
    Display-P3 colors. All three browser engines have supported these notations
    since 2023.
*   **No TypeScript types** ship in the dat.gui package.

reglage addresses these with free-function controls, one shadow root per panel,
a color control built on `culori/fn`, and an ESM package with `.d.ts` types.

## Goals

*   **G1. Primitives.** v1 ships `panel`, `folder`, `number` (slider or
    draggable box), `text`, `checkbox`, `button`, `select` and `color`. Each
    one binds to `obj[key]`, and TypeScript checks that the key holds the
    right value type.
*   **G2. Verified tree-shaking.** `"sideEffects": false`, no top-level side
    effects in any module, and an app that imports only `panel` and `number`
    gets no code from any other control, from `folder`, or from culori. Build
    fixtures check this in CI.
*   **G3. Size budgets.** `panel` + `folder` + the five basic controls is at
    most 6144 bytes, minified and gzipped. Color with every space adds at most
    12288 bytes, minified and gzipped, on top of `panel` (D9).
*   **G4. Color keeps its notation.** A color value is written back in the
    notation it came in: hex, `rgb()`, `hsl()`, `hwb()`, `lab()`, `lch()`,
    `oklab()`, `oklch()`, `color(display-p3 …)`, `0xRRGGBB` numbers and
    `{r,g,b,a?}` objects. The one exception: a named color (`red`) becomes hex
    after its first edit. A value the user has not edited is never written, so
    it stays byte for byte as the app set it.
*   **G5. Isolation.** Page CSS has no effect on the panel apart from
    `--reglage-*` variables and the host element's placement. Key events from
    focusable panel controls never reach page listeners in the bubble phase,
    except Tab, Escape, and Ctrl or Meta combinations from non-text controls.
    `isFromPanel(event)` lets capture-phase listeners filter the rest.
*   **G6. `listen()` and `refresh()`.** Controls can follow outside changes to
    the bound value, using one shared animation-frame loop that stops when
    nothing is listening.
*   **G7. Teardown.** `dispose()` on a panel, folder or control removes its DOM,
    listeners and `listen()` registrations. A second call does nothing.
*   **G8. Browsers.** Every primitive passes its browser tests in the Chromium,
    Firefox and WebKit engines run by Playwright 1.66.
*   **G9. Package ready to publish.** ESM only, `.d.ts` types, subpath export
    `reglage/color`, passes publint, and a packed tarball installs, imports and
    type-checks in a scratch consumer outside the repo.

## Non-Goals

*   **NG1.** dat.gui API compatibility, or being a drop-in replacement.
*   **NG2.** UMD, CommonJS, or loading from one `<script>` tag.
*   **NG3.** Presets, save and load, or localStorage, including reading dat.gui
    presets.
*   **NG4.** Themes beyond `--reglage-*` CSS variables. There are no `part`
    attributes.
*   **NG5.** Graphs, monitors, or read-only value displays.
*   **NG6.** Custom elements. Panels are plain `<div>` hosts.
*   **NG7.** Server-side rendering of the panel. Importing the package in Node
    must not throw, but creating a panel needs a DOM.
*   **NG8.** `currentColor`, relative color syntax (`oklch(from …)`),
    `color-mix()`, color spaces not listed in G4, and keeping `%`, `deg` or
    uppercase-hex spelling after an edit. Edited values are written in the
    normalized form given in the Serializers table.
*   **NG9.** Publishing to npm. The author's stack pins TypeScript 7.1.1-rc
    (the native Go compiler). A release built with a release-candidate
    compiler is not published, so publishing waits for TypeScript 7.1 stable
    (D15).
*   **NG10.** Touch gestures beyond default pointer-event behavior.
*   **NG11.** Layout logic for several fixed panels. They overlap (see Risks).

## Critical User Journeys (CUJs)

### CUJ 1: Tune an animation (G1)

*   **Given**: An app with `const params = { speed: 1, label: 'hi', on: true }`.
*   **When**: The developer calls `const p = panel()`,
    `number(p, params, 'speed', { min: 0, max: 5 })`, `text(p, params, 'label')`
    and `checkbox(p, params, 'on')`, then drags the slider to 2.5.
*   **Then**: `params.speed` is `2.5` during the drag. `onChange` callbacks fire
    for each `input` event, and `onFinishChange` fires once when the pointer is
    released.

### CUJ 2: Pick a wide-gamut color (G4)

*   **Given**: `const look = { tint: 'oklch(0.7 0.15 200)' }` and
    `import { color, oklch } from 'reglage/color'`.
*   **When**: The developer calls `color(p, look, 'tint', { spaces: [oklch] })`,
    opens the picker and moves the hue slider to 120.
*   **Then**: `look.tint` is `'oklch(0.7 0.15 120)'`, an `oklch()` string
    written with the precision in the Serializers table.

### CUJ 3: Type in a panel inside a game (G5)

*   **Given**: A page with `window.addEventListener('keydown', move)`, where
    `move` reacts to W, A, S, D and the arrow keys.
*   **When**: The user types "wasd" in a `text` control, then presses the Right
    arrow on a focused `number` slider.
*   **Then**: `move` is never called, the field holds "wasd", and the slider
    value went up by one step. Once focus leaves the panel, pressing W calls
    `move`.

### CUJ 4: Follow outside changes (G6, G7)

*   **Given**: `const obj = { t: 0 }` bound with `number(p, obj, 't').listen()`,
    and an app loop that sets `obj.t += 1` every frame.
*   **When**: Frames run.
*   **Then**: The field shows the current value on each frame, except while the
    user is typing in it or dragging it. After `p.dispose()`, the shared loop
    stops when no other listened control is left.

### CUJ 5: Pay only for what is used (G2)

*   **Given**: An app that imports only `panel` and `number` from `reglage`.
*   **When**: It is bundled in production mode.
*   **Then**: The bundle contains no code from `text`, `checkbox`, `button`,
    `select`, `folder`, `color` or culori.

### CUJ 6: Tune a three.js material color (G4)

*   **Given**: `const mat = new MeshStandardMaterial({ color: 0xff8800 })` and
    three.js's default color management, where `mat.color.r/g/b` are
    linear-sRGB.
*   **When**: The developer calls `color(p, mat, 'color')` and drags lightness.
*   **Then**: The swatch shows the same orange three.js renders. `mat.color`
    remains the same `Color` object, with its `r`, `g`, `b` changed in place.

## Proposed Architecture

### Module layout and dependency direction

```text
src/index.ts ──► core/*  ◄── controls/{number,text,checkbox,button,select}.ts
src/color.ts ──► color/* ──► core/*        color/* ──► culori/fn
core/* imports nothing from controls/ or color/ (checked by scripts/boundaries.ts)
```

*   `core/` holds the host and shadow root, the style registry, key isolation,
    the control factory, the `listen()` loop, the container contract and
    `panel`.
*   `controls/` holds `folder` and one module per basic control. `folder` lives
    here, not in `core/`, so CUJ 5 can drop it.
*   `color/` holds the color control, format detection and serialization, the
    space descriptors and the picker.
*   `src/index.ts` and `src/color.ts` contain only `export … from` statements.

### Public API

```ts
// reglage
export type KeysOf<T, V> = { [K in keyof T]-?: T[K] extends V ? K : never }[keyof T];
export type Container = Panel | Folder;

export interface PanelOptions {
  title?: string;           // default 'Controls'
  container?: HTMLElement;  // default document.body, fixed top-right
  width?: number;           // px; sets --reglage-width on the host; default 260
  open?: boolean;           // default true
}
export declare function panel(options?: PanelOptions): Panel;
export interface Panel {
  readonly host: HTMLDivElement;
  readonly root: ShadowRoot;          // mode 'open'
  open(flag?: boolean): void;         // flag defaults to true
  refresh(): void;                    // refresh every control inside, recursively
  dispose(): void;
}

export declare function folder(parent: Container, title: string,
  options?: { open?: boolean }): Folder;
export interface Folder {
  readonly element: HTMLDetailsElement;
  open(flag?: boolean): void;
  refresh(): void;
  dispose(): void;
}

export interface Control<V> {
  readonly element: HTMLElement;                       // the row
  get(): V;                                            // returns obj[key]
  set(value: V): void;                                 // writes obj[key], updates display, no callbacks
  onChange(cb: (value: V) => void): () => void;        // returns unsubscribe
  onFinishChange(cb: (value: V) => void): () => void;
  listen(flag?: boolean): Control<V>;                  // flag defaults to true
  refresh(): void;
  disable(flag?: boolean): void;                       // flag defaults to true
  dispose(): void;
}
export interface ButtonControl {
  readonly element: HTMLElement;
  disable(flag?: boolean): void;
  dispose(): void;
}

export declare function number<T extends object, K extends KeysOf<T, number>>(
  parent: Container, obj: T, key: K,
  options?: { min?: number; max?: number; step?: number; label?: string }): Control<number>;
export declare function text<T extends object, K extends KeysOf<T, string>>(
  parent: Container, obj: T, key: K,
  options?: { label?: string; multiline?: boolean }): Control<string>;
export declare function checkbox<T extends object, K extends KeysOf<T, boolean>>(
  parent: Container, obj: T, key: K, options?: { label?: string }): Control<boolean>;
export declare function button<T extends object, K extends KeysOf<T, () => unknown>>(
  parent: Container, obj: T, key: K, options?: { label?: string }): ButtonControl;
export declare function select<T extends object, K extends keyof T>(
  parent: Container, obj: T, key: K,
  options: { options: readonly T[K][] | Record<string, T[K]>; label?: string }): Control<T[K]>;
export declare function isFromPanel(event: Event): boolean;

// reglage/color
export type ColorValue = string | number | { r: number; g: number; b: number; a?: number };
export interface ColorSpace { readonly id: 'lab' | 'lch' | 'oklab' | 'oklch' | 'p3'; }
export declare function color<T extends object, K extends KeysOf<T, ColorValue>>(
  parent: Container, obj: T, key: K,
  options?: { spaces?: readonly ColorSpace[]; label?: string }): Control<T[K]>;
export declare const lab: ColorSpace, lch: ColorSpace, oklab: ColorSpace,
  oklch: ColorSpace, displayP3: ColorSpace;
export declare const allSpaces: readonly ColorSpace[];
```

Handles are plain objects whose functions close over state; there are no
classes. `label` defaults to `String(key)`. Public types never mention culori
types. Keys that are read-only or getter-only make writes throw; see Risks.

### Host, shadow root and placement

`panel()` creates `<div data-reglage>` (the host) and calls
`attachShadow({ mode: 'open' })`. Placement is set through `host.style` (CSSOM,
never a `style` attribute string). Without a container it is
`position: fixed; top: 8px; right: 16px; z-index: 2147483000`; with a container
nothing is set. The host is appended to `options.container ?? document.body`.
Several panels can exist at once; each has its own host and root.

Inside the root, the panel body uses the same element as folders:

```html
<details class="rg-panel" open>
  <summary class="rg-title">Controls</summary>
  <div class="rg-children"> rows and folders </div>
</details>
```

A folder is `<details class="rg-folder" open><summary>title</summary><div class="rg-children"></div></details>`
inside its parent's `rg-children`. A control row is:

```html
<div class="rg-row" data-control="number">
  <label for="rg-3">speed</label>
  <div class="rg-widget">…</div>
</div>
```

IDs come from a per-root counter (`rg-1`, `rg-2`, …), so `<label for>` works
inside the root. `open(flag = true)` sets the `<details>` element's `open`
property. A `button` row has no separate label.

Every container has internal state, reached through `internals(container)`
(see item 12): `root`, `signal`, `mount(row)` (appends to `rg-children`) and
`children` (a `Set` of child handles, used by `refresh()` and `dispose()`).

### Styles

*   CSS lives in template-string constants in the module that uses it.
*   `adopt(root, id, cssText)` creates a `CSSStyleSheet` the first time an `id`
    is used, caches it, and appends it to `root.adoptedStyleSheets` once per
    root. No sheet is created at import time.
*   `panel()` adopts the base sheet first. Every control and `folder` adopts its
    own sheet when created.
*   **Isolation rule.** Page rules that match the host win over `:host` rules.
    So `:host` holds only `all: initial; display: block;`. Every inherited or
    sizing property is set on `.rg-panel`, the first element inside the root:
    `all: initial; display: block; box-sizing: border-box; width: var(--reglage-width, 260px); font: 12px/1.4 var(--reglage-font, system-ui, sans-serif); color: var(--reglage-fg, #e6e6e6); background: var(--reglage-bg, #1e1e1e); border-radius: var(--reglage-radius, 4px);`.
    A fixed panel also gets `max-height: calc(100vh - 16px); overflow: auto`.
    Rows set `box-sizing: border-box` themselves.
*   Public CSS variables, each with a fallback: `--reglage-bg`, `--reglage-fg`,
    `--reglage-muted`, `--reglage-accent`, `--reglage-input-bg`,
    `--reglage-border`, `--reglage-radius`, `--reglage-font`,
    `--reglage-row-height`, `--reglage-width`. Custom properties inherit
    through the host, so page CSS can set them on `:root` or on the host.
*   Each control module's CSS contains the marker `/*rg:<kind>*/` inside the
    CSS string, where `<kind>` is `number`, `text`, `checkbox`, `button`,
    `select`, `folder` or `color`. The size check looks for these markers.

### Key isolation

`panel()` adds `keydown`, `keyup`, `keypress` and `beforeinput` listeners on
its shadow root, passing `{ signal }`. Each listener reads
`event.composedPath()[0]`. If that is a focusable element inside the root
(`input`, `textarea`, `select`, `button`, `summary`, or anything with
`tabindex`), it calls `event.stopPropagation()`, except in two cases:

*   The key is `Tab` or `Escape`.
*   `ctrlKey` or `metaKey` is set and the target is not a text-entry element.
    Text-entry elements are `textarea` and `input` of type text, search, url,
    email, password, number or tel.

The listener runs on the shadow root, before the event leaves it, so page
listeners on `document` and `window` in the bubble phase never see the event.
Capture-phase listeners on `window` run first. For those,
`isFromPanel(event)` returns true when `event.composedPath()` contains an
element with the `data-reglage` attribute. Because it uses the attribute and
keeps no module state, it also works for panels from a second copy of the
library.

Pointer events are not stopped. Drags use `setPointerCapture`, so the pointer
stays with the panel element during a drag.

### The control factory

`createControl<V>(parent, obj, key, kind, label, render)` builds the row,
mounts it, and returns the `Control<V>` handle. `render(widget, ctx)` comes from
the control module. Its context is
`ctx = { id, root, signal, commit(value, final) }`. It returns a **renderer**:
`{ update(value), disable(flag), isEditing(): boolean }`.

*   `commit(value, final)` writes `obj[key] = value`, records it as
    `lastWritten`, and calls the `onChange` callbacks. When `final` is true,
    it calls the `onFinishChange` callbacks only if `!Object.is(value, lastFinal)`,
    and then sets `lastFinal = value`. So Enter followed by blur fires
    `onFinishChange` once.
*   `lastFinal` starts as the initial value. `set()` and outside changes seen by
    `refresh()` also update `lastFinal`.
*   Each callback runs in `try/catch`. A thrown error goes to
    `console.error('[reglage]', error)`, and the next callback still runs. A
    write that throws (a frozen object, or a getter-only key) is caught and
    reported the same way.
*   `set(value)` writes `obj[key]`, updates `lastWritten`, calls
    `renderer.update(value)`, and fires no callbacks.
*   `refresh()` reads `obj[key]`. If `!Object.is(value, shown)`, it calls
    `renderer.update(value)`.
*   Callbacks fire only for user input. `set`, `refresh` and `listen` never
    fire them.
*   Each control has an `AbortController`. All of the control's DOM listeners
    use its `signal`.
*   **Dispose cascade.** `dispose()` calls `dispose()` on every child in
    `children`, removes the handle from `listen()`, aborts the controller,
    removes the element, and removes itself from the parent's `children`. It
    is idempotent. Disposing a panel or folder disposes everything inside.

### `listen()`

`core/listen.ts` keeps a module-level `Set` of listened controls and one
`requestAnimationFrame` id. `listen(true)` adds the control and starts the loop
if it is not running. `listen(false)` and `dispose()` remove it, and the loop
is cancelled when the set is empty. Each frame runs two passes. The read pass
checks each control and keeps it only if:

*   its row is connected;
*   `row.checkVisibility()` is true;
*   `renderer.isEditing()` is false;
*   the value differs from what is shown.

The write pass then updates only the controls that were kept.

`isEditing()` is true only while a drag is active, or while a text-entry
element in the row has focus. A focused checkbox, select or slider keeps
updating.

A row that is disconnected without `dispose()` is removed from the set after
60 frames in a row disconnected, so the loop can stop.

### Basic controls

| Control | DOM | Behavior |
| :--- | :--- | :--- |
| `number` with `min` and `max` | `<input type=range>` + `<input type=text inputmode=decimal>` | The range's `input` event → `commit(v, false)`; its `change` → `commit(v, true)`. Default step `(max-min)/100`. The text box accepts typing and Arrow Up/Down; it is not draggable. |
| `number` otherwise | `<input type=text inputmode=decimal>`, draggable | Drag threshold: on `pointerdown`, capture the pointer and wait. If it moves more than 3 px horizontally before `pointerup`, it is a drag: `preventDefault()`, then the value changes by `step` per 2 px (×10 with Shift, ×0.1 with Alt), committed with `commit(v, false)`, and `commit(v, true)` on release. If `pointerup` comes first, it is a click: focus the input and select its text. Default step: 1 if the initial value is an integer, else 0.01. |
| `number` (both) | | Arrow Up/Down: ±step (×10 with Shift), committed as final. Typed text is parsed on Enter or blur and committed as final. NaN restores the last value without a commit. A typed value is rounded to `step` only when the caller passed `step` (`base + Math.round((v - base) / step) * step`, `base = min ?? 0`). It is then clamped to whichever bounds are given. Drag, arrow and slider values are always rounded to the step in use. Display: `v.toFixed(d)` without trailing zeros, where `d` is the number of decimals of `step` (from `String(step)`, with exponent form such as `1e-7` expanded), capped at 10. Values from outside (initial value, `set`, `refresh`) are displayed rounded and clamped, but never written back (D20). |
| `text` | `<input type=text>`, or `<textarea>` when `multiline` | `input` → `commit(v, false)`. `change` → `commit(v, true)`. Enter outside `multiline` blurs the field, which fires `change`. |
| `checkbox` | `<input type=checkbox>` | `change` → `commit(v, true)`. |
| `button` | `<button type=button>` with the label | A click calls `obj[key].call(obj)`. If the result is a thenable, the button is disabled until it settles. A thrown error or a rejection goes to `console.error('[reglage]', …)`. No callbacks. |
| `select` | `<select>` | Options come from an array (label `String(v)`) or a record (label = key). The selected index is found with `Object.is`, and is −1 when the value is not in the list. `change` → `commit(v, true)`. |

### Color

#### Format model

`detectFormat(value)` returns a descriptor:

```ts
type Notation = 'hex' | 'named' | 'rgb' | 'hsl' | 'hwb' | 'lab' | 'lch' | 'oklab'
              | 'oklch' | 'p3' | 'number' | 'object';
interface Format { notation: Notation; legacy: boolean; hexDigits?: 3 | 4 | 6 | 8; alpha: boolean; }
```

Detection works on the trimmed, lower-cased string:

*   A leading `#` means hex.
*   Otherwise the function name before `(` gives the notation: `rgba` →
    `rgb`, `hsla` → `hsl`, and `color(display-p3 …)` → `p3`.
*   Any other identifier is a named color, if culori's named-color table has
    it. `transparent` is rejected.
*   A comma inside the parentheses sets `legacy`.
*   `alpha` is true for 4- or 8-digit hex, a `/` in a modern function, a fourth
    argument in a legacy one, and an object with an `a` key.

Numbers and objects have their own notations.

The color control keeps no copy of the original value. `get()` returns
`obj[key]`. The control writes `obj[key]` only on a user edit, so an untouched
value stays byte for byte as the app set it.

**Outside changes (D19).** On `refresh` or `listen`, the control compares
`obj[key]` with `lastWritten`. For objects, it compares against a stored copy of
`{r,g,b,a}`. If the value differs, it parses it again and detects its format
again. A value that does not parse, or whose space is not enabled, is reported
once with `console.error('[reglage]', …)`, and the display keeps the last valid
color. `set(value)` goes through the same path, then writes.

#### Serializers and precision

On an edit, the new color is converted to the bound notation's space and
written with this precision. Trailing zeros are removed, and numbers are never
written in exponent form.

| Notation | Output | Precision |
| :--- | :--- | :--- |
| hex | Lower-case `#rrggbb` or `#rrggbbaa`. If the source had 3 or 4 digits and every channel pair repeats (`ff`, `bb`), the short form is written instead. | 8-bit |
| named | `#rrggbb` after the first edit (named colors have no alpha) | 8-bit |
| rgb | `rgb(r g b)`, or with alpha `rgb(r g b / a)`. Legacy sources are written as `rgb(r, g, b)` or `rgba(r, g, b, a)`. | r, g, b: integers 0–255 |
| hsl | `hsl(h s% l%)`, or legacy `hsl(h, s%, l%)` / `hsla(…)` | h: 1 decimal; s, l: 1 decimal |
| hwb | `hwb(h w% b%)` | h: 1 decimal; w, b: 1 decimal |
| lab | `lab(L a b)` | 2 decimals |
| lch | `lch(L C H)` | 2 decimals |
| oklab | `oklab(L a b)` | 4 decimals |
| oklch | `oklch(L C H)` | L, C: 4 decimals; H: 2 decimals |
| p3 | `color(display-p3 r g b)` | 4 decimals |
| number | `0xRRGGBB` as a number, in sRGB; no alpha | 8-bit |
| object | Changes `r`, `g`, `b` (and `a` if present) in place, as **linear-sRGB** 0–1 (D18) | 4 decimals |

*   **Alpha.** Alpha is written only when `format.alpha` is true, always as a
    number with 3 decimals (`/ 0.5`, never `50%`). Typed input with alpha into
    a format without alpha drops the alpha.
*   **Missing channels.** `none` parses as 0. An achromatic hue (culori gives
    `undefined`) is written as 0, but the picker keeps its own hue (see Picker
    UI).

**Gamut.** These rules decide what is written and what is shown.

*   **Written values.**
    *   hex, named, rgb, hsl, hwb, number and object are sRGB-bounded. An edit
        is mapped with `toGamut('rgb')` before it is written.
    *   `p3` is mapped with `toGamut('p3')`.
    *   lab, lch, oklab and oklch are written without mapping.
*   **Shown values.** The swatch always shows a gamut-mapped copy. It is
    mapped to P3 when `matchMedia('(color-gamut: p3)').matches`, otherwise to
    sRGB. `toDisplayCss` returns `color(display-p3 r g b / a)` or
    `rgb(r g b / a)` respectively.

**Typed input.** The text field accepts any notation that is enabled. On Enter
or blur, the text is parsed, converted to the bound notation with the rules
above, and committed as final. Text that does not parse, or uses a notation
that is not enabled, is rejected. The field gets `aria-invalid="true"`, and
goes back to the last value on blur.

#### Spaces and tree-shaking

The `spaces` option sets which notations a control **accepts**. That is a
product rule (D16), separate from bundle size.

| Export | `id` | Notations it enables | culori modes it registers |
| :--- | :--- | :--- | :--- |
| (always on) | — | hex, named, rgb, hsl, hwb, number, object | base set, below |
| `lab` | `'lab'` | lab | `modeLab` |
| `lch` | `'lch'` | lch | `modeLab`, `modeLch` |
| `oklab` | `'oklab'` | oklab | none (in base set) |
| `oklch` | `'oklch'` | oklch | none (in base set) |
| `displayP3` | `'p3'` | p3 | none (in base set) |
| `allSpaces` | — | all of the above | all of the above |

`spaces` adds to the always-on set; it never replaces it. The base set is
every mode that parsing, display and `toGamut` need: `modeRgb`, `modeLrgb`,
`modeHsl`, `modeHwb`, `modeOklab`, `modeOklch`, `modeP3` and `modeXyz65`. The
implementer adds any other mode that culori's `toGamut` or `converter` needs
for these. `ensureBaseModes()` registers them on the first `color()` call,
behind a module-level boolean. Descriptors register their modes inside
`color()`, never at import.

`color()` throws these errors. `<value>` is the string itself, a number as
`0x` hex, and an object as `JSON.stringify(value)`:

*   `Error('reglage: color <value> needs the <id> space; pass it in { spaces }')`
    when the notation's space is not enabled.
*   `Error('reglage: unsupported color <value>')` when the value cannot be
    parsed.

#### Picker UI

The row shows a swatch `<button>`, whose background is the display color, and
a text `<input>` with the current value. Clicking the swatch toggles a section
below the row, inside the same shadow root.

The picker keeps its own **OKLCH state**, unclamped and unrounded. During an
interaction, that state is the source of truth. Each change is converted and
written with the serializer rules above, but the picker does not re-read the
quantized result. So dragging chroma to 0 and back keeps the hue, and dragging
past the sRGB edge on a hex value keeps the handle where the pointer is. The
state is reset from `obj[key]` only when an outside change is detected (D19).

*   **Area.** A `<canvas>` sized 160 × 100 CSS pixels and drawn at that size,
    with no devicePixelRatio scaling. It is scaled by CSS.
    *   x is OKLCH chroma from 0 to 0.4, and y is lightness from 1 at the top
        to 0, at the current hue.
    *   Each pixel is converted once and tested with `inGamut`. A pixel outside
        the bound notation's gamut (sRGB for sRGB-bounded notations, P3 for
        `p3`) is drawn at 25% opacity. lab, lch, oklab and oklch have no gamut
        limit for dimming.
    *   It uses a `display-p3` context when
        `ctx.getContextAttributes().colorSpace === 'display-p3'`, otherwise
        sRGB. Pixels are written with the display mapping above.
    *   It redraws only when the hue changes, at most once per animation frame.
    *   Pointer drags use pointer capture. The area has `tabindex=0`
        and `aria-label="lightness and chroma"`. Arrow Left/Right change chroma
        by 0.005, Up/Down change lightness by 0.01, and Shift multiplies by 10.
*   **Sliders.** One native `<input type=range>` per OKLCH channel: L (0–1,
    step 0.001), C (0–0.4, step 0.001), H (0–360, step 0.1). An alpha slider
    (0–1, step 0.001) appears only when `format.alpha` is true. Each track's
    background is `linear-gradient(in oklch to right, …)`, set through
    `style.setProperty`. Each slider has an `aria-label`. The sliders are the
    accessible way to edit a color.
*   During drags and slider `input`, the picker calls `commit(v, false)`.
    Pointer release and slider `change` call `commit(v, true)`.

### Build and package

*   Vite 8 library mode builds `src/index.ts` and `src/color.ts` to
    `dist/index.js` and `dist/color.js`, ES format, unminified, with culori
    external.
*   TypeScript 7.1.1-rc (`tsc -p tsconfig.build.json`) writes `.d.ts` files to
    `dist/`, with `emitDeclarationOnly` and `isolatedDeclarations`. Inside
    `src`, relative imports use `.js` specifiers (D22).
*   `package.json` sets `"type": "module"`, `"sideEffects": false`, and an
    exports map for `"."` and `"./color"` with `types` and `default` each.
*   `demo/` is a Vite app that imports from `../src/index.ts` and uses every
    control.

## Alternatives Considered

### Alternative A: Use lil-gui or Tweakpane

*   **Pros**: Both exist today. three.js ships lil-gui in its examples.
*   **Cons**: Both are class-based, so a bundler cannot drop unused controls.
    lil-gui renders into the page DOM. Neither reads or writes CSS Color 4
    notations. Their last releases are lil-gui 0.21.0 (October 2025) and
    Tweakpane 4.0.5 (November 2024).
*   **Reason for Rejection**: Tree-shaking and shadow-root isolation would
    need changes to each library's core classes and DOM model. That is a
    rewrite, not a feature.

### Alternative B: Keep dat.gui's API

*   **Pros**: Existing code would port with few changes.
*   **Cons**: The API chains methods on class instances
    (`gui.add(obj, 'x').min(0)`).
*   **Reason for Rejection**: Method chaining on classes cannot be
    tree-shaken, which conflicts with G2.

### Alternative C: Contribute upstream

*   **Pros**: No new package.
*   **Cons**: dat.gui has had no release since 2022. In lil-gui and Tweakpane,
    the change would break every existing caller's API.
*   **Reason for Rejection**: The result would be a breaking rewrite of
    another project's public API.

### Alternative D: Custom elements for the host and controls

*   **Pros**: Declarative HTML use.
*   **Cons**: `customElements.define` is a global side effect. A lazy define
    still collides when two copies of the library load on one page.
*   **Reason for Rejection**: It conflicts with G2. Avoiding registry
    collisions would need scoped custom element registries, which are not
    available in all three target engines.

### Alternative E: Handwritten color math, or the browser's own conversion

*   **Pros**: No dependency. The browser route (relative color syntax plus
    `getComputedStyle`) adds no bytes.
*   **Cons**: Handwritten math means maintaining conversion matrices for 8
    spaces plus gamut mapping. The browser route gives no control over gamut
    mapping or output precision.
*   **Reason for Rejection**: `culori/fn` already provides tree-shakable
    conversion and gamut mapping.

### Alternative F: Proxy or `defineProperty` for `listen()`

*   **Pros**: Updates only on change, without polling.
*   **Cons**: It modifies the user's objects, and breaks with frozen objects,
    class private fields and getter-based types such as three.js `Vector3`.
*   **Reason for Rejection**: Modifying the user's objects is not acceptable for
    a debugging tool.

### Alternative G: An iframe instead of Shadow DOM

*   **Pros**: Complete CSS and event isolation.
*   **Cons**: A separate document per panel, asynchronous setup, and no shared
    stylesheet objects.
*   **Reason for Rejection**: It is too heavy for a small panel. Shadow DOM
    plus the rules in Styles and Key isolation meet G5.

### Alternative H: `vite-plugin-dts` for declarations

*   **Pros**: One build command.
*   **Cons**: It needs the TypeScript JavaScript compiler API, which the
    native TypeScript 7 compiler does not ship.
*   **Reason for Rejection**: It does not work with TypeScript 7.1.

## Risks & Mitigations

*   **Release-candidate compiler.** TypeScript 7.1.1-rc may have bugs that
    affect declaration emit. *Mitigation:* `isolatedDeclarations` keeps emit
    simple. The pack check type-checks a consumer against the emitted `.d.ts`
    files, and publishing waits for 7.1 stable (NG9).
*   **culori is the only runtime dependency.** A breaking change in culori
    would affect color. *Mitigation:* `culori` is pinned to `^4.0.2`, all
    culori calls are in `src/color/`, and public types never mention culori
    types.
*   **Bound keys that cannot be written.** A frozen object or a getter-only key
    makes `obj[key] = v` throw. *Mitigation:* the write is caught and reported
    with `console.error('[reglage]', …)`, and the panel keeps working.
*   **Engine gaps.** `checkVisibility()`, `linear-gradient(in oklch …)` and
    `display-p3` canvas contexts differ between engines. *Mitigation:* tests
    run in all three engines (G8). The canvas falls back to sRGB when the
    context does not report `display-p3`.
*   **Size budgets.** The culori base set with `modeP3` and `modeXyz65` may
    approach the 12288-byte color budget. *Mitigation:* `scripts/size.ts`
    measures it on every run.
*   **Overlapping fixed panels.** Several panels without a container sit in the
    same corner (NG11). *Mitigation:* pass a `container` for every panel after
    the first.

## Non-Functional Requirements

*   **Size**: G3, checked by `scripts/size.ts`.
*   **Performance**: Each frame, `listen()` reads one property per listened,
    visible, idle control, then writes the DOM only for changed ones. A picker
    redraw does 16,000 conversions and `inGamut` checks, at most once per
    frame, and only when the hue changes.
*   **Security**: No `innerHTML`. Labels and option labels are set with
    `textContent`. Inline styles are set only through CSSOM
    (`element.style.setProperty`), from serialized colors and library-made
    values. No user string is written as CSS text. This keeps the panel
    working under a strict `style-src` CSP.
*   **Browser baseline**: The Chromium, Firefox and WebKit builds shipped with
    Playwright 1.66. Safari support is inferred from WebKit; it is not tested.

## Additional Resources

*   [dat.gui](https://github.com/dataarts/dat.gui)
*   [culori tree-shaking guide](https://culorijs.org/guides/tree-shaking/)
*   [Vitest Browser Mode with Playwright](https://vitest.dev/guide/browser/playwright)
*   [DECISIONS.md](../../DECISIONS.md): choices made while designing this,
    numbered D1 to D24.

## Future Improvements

*   A 2D plane in other spaces, an eyedropper (`EyeDropper`, Chromium only),
    presets, monitors and graphs.
*   Using the native `<input type=color colorspace alpha>` where it exists.
*   Publishing to npm once TypeScript 7.1 stable ships.

--------------------------------------------------------------------------------

## Detailed Implementation Plan

### Phases

Each phase ends with the named checks passing (ids from the Verification Plan).

1.  **Toolchain**: items 1–9 and 11–12 with empty exports. Checks: `install`,
    `lint`, `typecheck`.
2.  **Core and basic controls**: items 10, 13–19, and the tests for panel,
    folder, number, text, checkbox, button, select, callbacks, listen and
    isolation. Checks: phase 1, plus `boundaries`, `tests`, `build`.
3.  **Size**: items 30–31. Check: `size`.
4.  **Color**: items 20–24, and the color-format, color and picker tests.
    Checks: all of the above.
5.  **Package and demo**: items 32–35. Checks: `pack`, `e2e`, and everything
    else.

### Target Files to Create/Modify

#### 1. `package.json` (Create)

*   **Type / Scope**: Package manifest.
*   **Proposed Changes**:
    *   Fields: `name: "reglage"`, `version: "0.1.0"`, `description: ""`,
        `license: "MIT"`, `type: "module"`, `sideEffects: false`,
        `files: ["dist"]`, `packageManager: "pnpm@12.29.0"`,
        `engines: { "node": ">=22.18" }`.
    *   `exports`:
        `{ ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" }, "./color": { "types": "./dist/color.d.ts", "default": "./dist/color.js" }, "./package.json": "./package.json" }`.
    *   `dependencies`: `{ "culori": "^4.0.2" }`.
    *   `devDependencies`, every one pinned exactly: `typescript@7.1.1-rc`,
        `vite@8.4.2`, `vitest@5.1.2`, `@vitest/browser-playwright@5.1.2`,
        `playwright@1.66.0`, `@playwright/test@1.66.0`,
        `@biomejs/biome@2.6.10`, `publint@0.3.25`, `@types/culori@4.0.1`,
        `@types/node@24.19.5`.
    *   Scripts:
        *   `build`: `vite build && tsc -p tsconfig.build.json`
        *   `typecheck`: `tsc -p tsconfig.json`
        *   `lint`: `biome check .`
        *   `test`: `vitest run`
        *   `size`: `node scripts/size.ts`
        *   `e2e`: `playwright test`
        *   `demo`: `vite --config demo/vite.config.ts`
        *   `check:pack`: `node scripts/pack-check.ts`
        *   `check:boundaries`: `node scripts/boundaries.ts`

#### 2. `pnpm-lock.yaml` (Create)

*   **Type / Scope**: Lockfile, generated by `pnpm install`.

#### 3. `pnpm-workspace.yaml` (Create only if needed)

*   **Type / Scope**: pnpm settings.
*   **Proposed Changes**: Create it only if `pnpm install --frozen-lockfile`
    fails because a dependency's build script is blocked. If so, allow exactly
    the packages pnpm names, using the setting pnpm 12 reports.

#### 4. `tsconfig.json` (Create)

*   **Type / Scope**: TypeScript configuration for type-checking.
*   **Proposed Changes**: `target: "es2024"`,
    `lib: ["es2024", "DOM", "DOM.Iterable"]`, `module: "preserve"`,
    `moduleResolution: "bundler"`, `strict`, `noUncheckedIndexedAccess`,
    `verbatimModuleSyntax`, `erasableSyntaxOnly`, `allowImportingTsExtensions`,
    `noEmit`, `skipLibCheck: true`, `types: ["node", "@vitest/browser-playwright"]`.
    `include: ["src", "test", "scripts", "demo", "e2e", "*.config.ts"]`.

#### 5. `tsconfig.build.json` (Create)

*   **Type / Scope**: Declaration emit.
*   **Proposed Changes**: Extends `tsconfig.json`, with `noEmit: false`,
    `declaration: true`, `emitDeclarationOnly: true`,
    `isolatedDeclarations: true`, `allowImportingTsExtensions: false`,
    `outDir: "dist"`, `rootDir: "src"`, `types: []`, and `include: ["src"]`.

#### 6. `vite.config.ts` (Create)

*   **Type / Scope**: Library build.
*   **Proposed Changes**:
    *   `build.lib`:
        `{ entry: { index: 'src/index.ts', color: 'src/color.ts' }, formats: ['es'], fileName: (_format, name) => \`${name}.js\` }`.
    *   `build.rolldownOptions.external`: `[/^culori(\/|$)/]`.
    *   `build.minify: false`, `build.emptyOutDir: true`.

#### 7. `vitest.config.ts` (Create)

*   **Type / Scope**: Test configuration.
*   **Proposed Changes**: Imports `defineConfig` from `vitest/config` and
    `playwright` from `@vitest/browser-playwright`. Sets
    `test.include: ['test/**/*.test.ts']` and
    `test.browser: { enabled: true, provider: playwright(), headless: true, instances: [{ browser: 'chromium' }, { browser: 'firefox' }, { browser: 'webkit' }] }`.

#### 8. `playwright.config.ts` (Create)

*   **Type / Scope**: Demo end-to-end test.
*   **Proposed Changes**: `testDir: 'e2e'`, one Chromium project, and
    `webServer: { command: 'pnpm demo --port 5179 --strictPort', url: 'http://localhost:5179', reuseExistingServer: false }`.

#### 9. `biome.json`, `.gitignore`, `LICENSE` (Create)

*   **Type / Scope**: Lint and format configuration, ignore list, license.
*   **Proposed Changes**:
    *   **`biome.json`** (Biome 2 schema):
        *   `files.includes`: `["**", "!**/dist", "!**/node_modules", "!**/test-results", "!**/playwright-report", "!**/.tmp", "!**/test/__screenshots__", "!**/.verk"]`.
        *   `formatter`: `{ indentStyle: "space", indentWidth: 2, lineWidth: 100 }`.
        *   `javascript.formatter.quoteStyle`: `"single"`.
        *   `linter.rules.recommended`: `true`.
    *   **`.gitignore`**: `node_modules`, `dist`, `test-results`,
        `playwright-report`, `test/__screenshots__`, `.vitest-attachments`,
        `*.tgz`, `.tmp`.
    *   **`LICENSE`**: MIT, `Copyright (c) 2026 Jan K. Griffioen-Järfalk`.

#### 10. `README.md`

*   **Type / Scope**: Out of scope for this plan (D14). Do not create it.

#### 11. `src/index.ts` (Create)

*   **Type / Scope**: Public entry.
*   **Proposed Changes**: Contains only `export … from './….js'` statements.
    Exports `panel`, `folder`, `number`, `text`, `checkbox`, `button`,
    `select` and `isFromPanel`, and the types `Panel`, `Folder`, `Container`,
    `Control`, `ButtonControl`, `PanelOptions` and `KeysOf`.

#### 12. `src/color.ts` (Create)

*   **Type / Scope**: Public color entry.
*   **Proposed Changes**: Contains only `export … from` statements. Exports
    `color`, `lab`, `lch`, `oklab`, `oklch`, `displayP3` and `allSpaces`, and
    the types `ColorSpace` and `ColorValue`.

#### 13. `src/core/types.ts` (Create)

*   **Type / Scope**: Shared types and container internals.
*   **Proposed Changes**: The public types listed in Public API, plus
    `ContainerInternals` (`root`, `signal`, `mount`, `children`). Also a
    non-exported `WeakMap<Container, ContainerInternals>`, with exported
    `internals(container)` and `setInternals(container, value)` functions.
    These functions are internal: `src/index.ts` and `src/color.ts` do not
    re-export them, and `scripts/boundaries.ts` checks that.

#### 14. `src/core/styles.ts` (Create)

*   **Type / Scope**: Stylesheet registry.
*   **Proposed Changes**: `adopt(root, id, cssText)` and `BASE_CSS`, as in
    Styles. Top-level code is limited to string constants and
    `new Map()` / `new WeakMap()` calls.

#### 15. `src/core/isolation.ts` (Create)

*   **Type / Scope**: Key isolation.
*   **Proposed Changes**: `installKeyIsolation(root, signal)` and
    `isFromPanel(event)`, as in Key isolation.

#### 16. `src/core/panel.ts` (Create)

*   **Type / Scope**: Panel container.
*   **Proposed Changes**: `panel(options)` as specified: host, root, base sheet,
    the `<details class="rg-panel">` body, placement, key isolation,
    internals, `open`, `refresh` and `dispose`.

#### 17. `src/core/control.ts` (Create)

*   **Type / Scope**: Control factory.
*   **Proposed Changes**: `createControl` as in The control factory, with the
    renderer and context types. Also the per-root ID counter.

#### 18. `src/core/listen.ts` (Create)

*   **Type / Scope**: Shared animation-frame loop.
*   **Proposed Changes**: `watch(control)` and `unwatch(control)`, where
    `control` is the internal record that `createControl` keeps for each
    control. Also the two-pass loop from `listen()`, and `isLoopRunning()` for
    tests.

#### 19. `src/controls/folder.ts`, `src/controls/number.ts`, `src/controls/text.ts`, `src/controls/checkbox.ts`, `src/controls/button.ts`, `src/controls/select.ts` (Create)

*   **Type / Scope**: Folder and basic controls.
*   **Proposed Changes**: Each module implements one item from the Basic
    controls table, or `folder` as in Host. Each CSS constant contains its
    `/*rg:<kind>*/` marker.

#### 20. `src/color/format.ts` (Create)

*   **Type / Scope**: Color format detection and serialization.
*   **Proposed Changes**: `detectFormat(value): Format`,
    `parseValue(value): Color` (culori color), `serialize(color, format,
    target?): ColorValue` (changes `target` in place for objects),
    `toDisplayCss(color): string` and `describe(value): string` (for error
    messages). Follows the Serializers table and the Gamut rules.

#### 21. `src/color/spaces.ts` (Create)

*   **Type / Scope**: Color space descriptors.
*   **Proposed Changes**: The descriptors and `allSpaces` from the space table,
    each with an internal `notations` list and `register()` function, plus
    `ensureBaseModes()`.

#### 22. `src/color/picker.ts` (Create)

*   **Type / Scope**: Color picker UI.
*   **Proposed Changes**: `createPicker(section, ctx)`, where
    `ctx = { root, signal, hasAlpha: boolean, gamut: 'rgb' | 'p3' | null, onInput(c: { l: number; c: number; h: number; alpha: number }, final: boolean): void }`.
    It returns `{ setColor(c), isDragging(): boolean }`. It owns the OKLCH
    state, draws the area and sliders, and calls `onInput`. `color.ts`
    converts, maps and serializes the result.

#### 23. `src/color/color.ts` (Create)

*   **Type / Scope**: Color control.
*   **Proposed Changes**: `color(parent, obj, key, options)`. It enables the
    spaces, detects the format, throws the errors in Spaces and tree-shaking,
    builds the swatch, text field and picker, and uses `createControl`. It
    handles outside changes (D19). Its CSS contains `/*rg:color*/`.

#### 24. `src/color/types.ts` (Create)

*   **Type / Scope**: Color types.
*   **Proposed Changes**: `ColorValue`, `ColorSpace` (public), and `Notation`,
    `Format` (internal).

#### 25. Browser tests for panel and folder (Create)

*   **Type / Scope**: Vitest Browser Mode tests, run in Chromium, Firefox and
    WebKit. Key input in every test uses `userEvent` from `vitest/browser`;
    no synthetic `KeyboardEvent`.
*   **Proposed Changes**:
    *   `test/panel.test.ts`:
        *   the host is created with an open shadow root and the base sheet
            adopted;
        *   placement is fixed by default and static when a container is
            given;
        *   two panels coexist;
        *   `dispose()` removes the host, and a second call does nothing;
        *   with the page rules `div { color: rgb(255, 0, 0) !important; font-size: 40px !important; width: 10px !important }`
            and `* { font-family: serif !important }`, a row label's computed
            `font-size` is `12px`, its `color` is not `rgb(255, 0, 0)`, and the
            panel is 260px wide;
        *   setting `--reglage-fg: rgb(0, 128, 0)` on the host makes the
            label's color `rgb(0, 128, 0)`.
    *   `test/folder.test.ts`:
        *   folders nest;
        *   folders are open by default;
        *   `open(false)` collapses the folder;
        *   `dispose()` on a folder disposes its controls and removes them
            from `listen()`.

#### 26. Browser tests for the basic controls (Create)

*   **Type / Scope**: Vitest Browser Mode tests, three engines.
*   **Proposed Changes**:
    *   `test/number.test.ts`:
        *   slider when both bounds are given, box otherwise;
        *   default steps;
        *   with `step: 0.1`, typing `0.30000000000000004` commits `0.3`;
        *   with no step, typing `1.5` into `{ v: 1 }` commits `1.5`;
        *   clamping with a single bound;
        *   an initial value of 7 with `max: 5` shows `5`, and `obj.v` stays
            7;
        *   typed NaN restores the last value;
        *   Arrow keys, and Shift with Arrow keys;
        *   a drag of more than 3 px changes the value and fires
            `onFinishChange` once;
        *   a click without movement focuses the box, and the typed text
            commits on Enter;
        *   callbacks do not fire on `set`.
    *   `test/text.test.ts`:
        *   `input` fires `onChange`;
        *   Enter then blur fires `onFinishChange` exactly once;
        *   `multiline` renders a `textarea`.
    *   `test/checkbox.test.ts`: a click commits as final.
    *   `test/button.test.ts`:
        *   the function is called with `this === obj`;
        *   an async function disables the button until it settles;
        *   a throw is reported with `console.error`, and the next click still
            works.
    *   `test/select.test.ts`:
        *   array and record options;
        *   matching uses `Object.is` (NaN matches NaN);
        *   an unknown value gives `selectedIndex` −1.
    *   `test/callbacks.test.ts`:
        *   a throwing `onChange` does not block a second callback;
        *   unsubscribe works;
        *   a control on a frozen object reports the failed write and does
            not throw;
        *   `dispose()` on a control removes its row, and a second call does
            nothing.

#### 27. Browser tests for listen and isolation (Create)

*   **Type / Scope**: Vitest Browser Mode tests, three engines.
*   **Proposed Changes**:
    *   `test/listen.test.ts`:
        *   a value changed outside the panel appears in the control after one
            animation frame;
        *   a focused text field with typed text is not overwritten;
        *   a focused checkbox still updates;
        *   a control in a collapsed folder is not updated;
        *   `isLoopRunning()` is false after the last listened control is
            disposed, and also after it is unlistened.
    *   `test/isolation.test.ts`, with a `window` bubble-phase `keydown`
        listener that records keys:
        *   it records nothing while `userEvent.keyboard('wasd')` types into a
            `text` control;
        *   it records nothing for ArrowRight on a focused slider;
        *   it records Escape;
        *   it records W after focus moves to a page `<input>` outside the
            panel;
        *   `isFromPanel` returns true for a panel input event in a
            capture-phase listener, and false for a page input.

#### 28. Browser tests for color (Create)

*   **Type / Scope**: Vitest Browser Mode tests, three engines.
*   **Proposed Changes**:
    *   `test/color-format.test.ts`: a round-trip table.
        *   Untouched values: for each of `#abc`, `#aabbccdd`, `red`,
            `rgb(255, 0, 0)`, `rgba(255,0,0,0.5)`, `rgb(255 0 0 / 50%)`,
            `hsl(120 50% 50%)`, `hwb(0 0% 0%)`, `lab(50 20 -30)`,
            `lch(50 30 200)`, `oklab(0.6 0.1 -0.1)`, `oklch(0.7 0.15 200)`,
            `color(display-p3 1 0 0)`, `0xff8800` and
            `{ r: 1, g: 0.5, b: 0, a: 1 }`, after control creation and a
            `refresh()`, `obj[key]` is identical (`Object.is`).
        *   Edits made by typing into the text field:
            *   `#abc` with `#ffbbcc` typed gives `'#fbc'`;
            *   `#abc` with `#ff8800` typed gives `'#ff8800'`;
            *   `rgb(255 0 0 / 50%)` with `#00ff0080` typed gives
                `'rgb(0 255 0 / 0.502)'`;
            *   `red` with `#00ff00` typed gives `'#00ff00'`;
            *   a hex value with `oklch(0.9 0.4 150)` typed (outside sRGB)
                gives a valid 6-digit hex.
        *   Edits made with the picker's hue slider: `oklch(0.7 0.15 200)`
            set to 120 gives `'oklch(0.7 0.15 120)'`.
        *   Edge rows:
            *   `oklch(0.7 none 200)` parses with C = 0;
            *   alpha 0 is written as `/ 0`;
            *   malformed input throws `unsupported color`;
            *   `transparent` throws `unsupported color`.
    *   `test/color.test.ts`:
        *   a missing space throws `needs the oklch space`;
        *   typed input in another notation is converted to the bound
            notation;
        *   an invalid typed value sets `aria-invalid`;
        *   the object value is changed in place (same identity), with
            linear-sRGB channels (`#ff8800` typed into `{r,g,b}` gives
            r = 1, g ≈ 0.2462, b = 0);
        *   the alpha slider appears only for formats with alpha;
        *   an outside change to another notation is picked up on `refresh()`;
        *   an outside unparseable value logs once and keeps the display.
    *   `test/picker.test.ts`:
        *   setting C to 0 and back keeps H;
        *   an area drag commits non-final values and then one final value;
        *   arrow keys on the area change L and C;
        *   moving the hue slider triggers one redraw per animation frame
            (spy on the draw function);
        *   changing L does not redraw the area.

#### 29. `test/fixtures/empty.ts`, `test/fixtures/panel-only.ts`, `test/fixtures/panel-number.ts`, `test/fixtures/basic.ts`, `test/fixtures/color-all.ts` (Create)

*   **Type / Scope**: Size and tree-shake fixtures.
*   **Proposed Changes**:
    *   `empty.ts` is `import '../../src/index.ts'`.
    *   The others import `panel`, then `panel` + `number`, then `panel` +
        `folder` + the 5 basic controls, then `panel` + `color` + `allSpaces`.
        Each calls what it imports inside `export function run(): void`.

#### 30. `scripts/size.ts` (Create)

*   **Type / Scope**: Size and tree-shake check. Runs with Node's built-in
    type stripping (Node >= 22.18).
*   **Proposed Changes**:
    *   **Build each fixture separately.** For each fixture, call Vite's
        `build()` once with:
        *   `configFile: false`, `logLevel: 'silent'`;
        *   `build: { write: false, minify: true, modulePreload: false, rolldownOptions: { input: <fixture path>, preserveEntrySignatures: 'exports-only' } }`.
        This is not library mode, so whitespace is minified. culori is bundled.
    *   **Measure.** The fixture's size is the sum of all JS chunks, each
        gzipped with `zlib.gzipSync(buf, { level: 9 })`. The script prints a
        table.
    *   **Fail (exit 1) if any of these does not hold:**
        *   `empty` is under 100 bytes before gzip;
        *   `panel-number` contains `/*rg:number*/`, none of the other six
            markers, and neither the string `oklab` nor `lrgb` (both are
            stand-ins for culori code);
        *   `basic` is at most 6144 bytes;
        *   `color-all` minus `panel-only` is at most 12288 bytes.

#### 31. `scripts/boundaries.ts` (Create)

*   **Type / Scope**: Dependency-direction check. Runs with Node type
    stripping.
*   **Proposed Changes**: The script scans files with a regex over
    `import … from '…'`, `export … from '…'` and `import('…')` specifiers. It
    exits 1 if any of these holds:
    *   a file in `src/core/` imports from `src/controls/` or `src/color/`;
    *   a non-blank, non-comment line of `src/index.ts` or `src/color.ts`
        does not start with `export`;
    *   either entry file re-exports `internals` or `setInternals`.

#### 32. `scripts/pack-check.ts` (Create)

*   **Type / Scope**: Package check. Runs with Node type stripping.
*   **Proposed Changes**: The script runs these steps in order and exits 1 on
    any failure:
    1.  Run `pnpm build`.
    2.  Create a directory with `fs.mkdtemp(path.join(os.tmpdir(), 'reglage-pack-'))`.
    3.  Run `pnpm pack --pack-destination <dir> --json` and read the tarball
        path from its output.
    4.  In `<dir>/consumer`, write a `package.json` with
        `{ "type": "module", "dependencies": { "reglage": "file:<tarball>" } }`.
        Run `pnpm install --ignore-workspace` there.
    5.  In `<dir>/consumer`, run `node --input-type=module -e` with a script
        that imports `reglage` and `reglage/color` and asserts:
        *   `panel`, `folder`, `number`, `text`, `checkbox`, `button`,
            `select`, `isFromPanel` and `color` are functions;
        *   `oklch` is a non-null object;
        *   `allSpaces` is an array of length 5;
        *   `typeof document === 'undefined'`.
    6.  Write `<dir>/consumer/check.ts`, which imports both entries and calls
        `number(panel(), { a: 1 }, 'a')` and
        `color(panel(), { c: '#fff' }, 'c', { spaces: [oklch] })`. Also write
        a `tsconfig.json` with `module: "nodenext"`, `strict`,
        `lib: ["es2024", "DOM"]`, `skipLibCheck: false` and `noEmit`. Run the
        repo's own `node_modules/.bin/tsc -p <dir>/consumer`, by absolute
        path.
    7.  Remove `<dir>`.

#### 33. `demo/index.html`, `demo/main.ts` (Create)

*   **Type / Scope**: Demo page.
*   **Proposed Changes**:
    *   `params = { speed: 1, size: 40, label: 'reglage', visible: true, shape: 'circle', tint: 'oklch(0.7 0.15 200)', reset() {…} }`.
    *   A canvas animates a shape using `params`.
    *   A panel with:
        *   `number` speed (min 0, max 5);
        *   `number` size;
        *   `text` label;
        *   `checkbox` visible;
        *   `select` shape (`['circle', 'square']`);
        *   a folder "Style" holding `color` tint (`spaces: [oklch]`);
        *   `button` reset, which sets speed to 1 and calls `refresh()`.
    *   `<p id="readout">` shows `JSON.stringify(params)` each frame.
    *   A page `keydown` listener writes the last key to `<p id="lastkey">`,
        starting as `none`.

#### 34. `demo/vite.config.ts` (Create)

*   **Type / Scope**: Demo dev server.
*   **Proposed Changes**: `root: fileURLToPath(new URL('.', import.meta.url))`.

#### 35. `e2e/demo.spec.ts` (Create)

*   **Type / Scope**: Playwright test, Chromium.
*   **Proposed Changes**: The test loads the demo. Playwright locators pierce
    open shadow roots. In order, it:
    1.  Focuses the speed range input and presses ArrowRight 10 times, then
        checks that `#readout` contains `"speed":1.5`.
    2.  Checks that `#lastkey` still reads `none`.
    3.  Calls `locator.pressSequentially('wasd')` on the label field, then
        checks that `#lastkey` still reads `none` and that `#readout` contains
        `"label":"reglagewasd"`.
    4.  Clicks the reset button and checks that `#readout` contains
        `"speed":1`.

### Verification Plan

```json
{"checks": [
  {"id": "install", "command": "pnpm install --frozen-lockfile && pnpm exec playwright install chromium firefox webkit", "timeout_s": 900},
  {"id": "lint", "command": "pnpm lint", "timeout_s": 120},
  {"id": "typecheck", "command": "pnpm typecheck", "timeout_s": 300},
  {"id": "boundaries", "command": "pnpm check:boundaries", "timeout_s": 60},
  {"id": "tests", "command": "pnpm test", "timeout_s": 1200, "count_regex": "Tests +(\\d+) passed"},
  {"id": "build", "command": "pnpm build && test -f dist/index.js && test -f dist/color.js && test -f dist/index.d.ts && test -f dist/color.d.ts && pnpm exec publint --strict", "timeout_s": 300},
  {"id": "size", "command": "pnpm size", "timeout_s": 300},
  {"id": "pack", "command": "pnpm check:pack", "timeout_s": 600},
  {"id": "e2e", "command": "pnpm e2e", "timeout_s": 600}
]}
```

--------------------------------------------------------------------------------

*Drafted with EGM*
