# Decisions made by verk

Choices made without the user while designing and building
[docs/designs/time-to-create-a-new-project-this-is-a.md](docs/designs/time-to-create-a-new-project-this-is-a.md). Review the `judgment`
entries first.

## D1: What are the public function names?
*   **Phase / gate:** egm-draft step 3, Author Decides Architecture (public API)
*   **Options:** UI names (`panel`, `folder`, `number`, `text`, `checkbox`, `button`, `select`, `color`); value-type names (`number`, `string`, `boolean`, `fn`, `options`, `color`); `add*` prefix (`addNumber` ...)
*   **Chosen:** UI names
*   **Source:** judgment
*   **Why:** `string` and `boolean` as identifiers read like types, and an `add` prefix suggests methods. UI names say what appears on screen.

## D2: How do number defaults (step, precision, bounds) work?
*   **Phase / gate:** egm-draft step 3, control behavior (brief M9)
*   **Options:** infer step from the initial value as dat.gui did; fixed defaults from bounds; require `step` always
*   **Chosen:** With both `min` and `max`: a slider plus a number box, and the default step is `(max - min) / 100`. Otherwise: a draggable number box, and the default step is 1 for an integer initial value, else 0.01. Values are rounded to the step and clamped to whichever bounds are given. Shown precision is the step's decimals.
*   **Source:** judgment
*   **Why:** Deterministic, testable, and it removes float noise like 0.30000000000000004. Inferring from the initial value makes the step depend on data.

## D3: When do callbacks fire, and what happens when one throws?
*   **Phase / gate:** egm-draft step 3, callbacks (brief M3, decision 6)
*   **Options:** fire on user input only; fire on every value change including `set()` and `listen()`
*   **Chosen:** User input only. `set()`, `refresh()` and `listen()` never fire callbacks. An exception from a callback is caught and passed to `console.error` with a `[reglage]` prefix, and the other callbacks still run.
*   **Source:** judgment
*   **Why:** It prevents feedback loops between `listen()` and app code, which the reviewers flagged.

## D4: What options does `select` accept, and how does it match values?
*   **Phase / gate:** egm-draft step 3, control behavior (brief M9)
*   **Options:** array only; array or label-to-value record; equality by `===`, `Object.is` or deep equality
*   **Chosen:** A `readonly T[]` (label is `String(value)`) or a `Record<string, T>` (label is the key). Matching uses `Object.is`. A value not in the list shows no selection, with `selectedIndex = -1`.
*   **Source:** judgment
*   **Why:** It covers dat.gui's two forms, `Object.is` handles NaN, and nothing is invented for values not in the list.

## D5: How does `button` bind, and how does it handle async functions?
*   **Phase / gate:** egm-draft step 3, control behavior (brief M9)
*   **Options:** `(parent, obj, key)` like the other controls; `(parent, label, fn)`
*   **Chosen:** `(parent, obj, key, opts)`, calling `obj[key]` with `obj` as `this`. If it returns a promise, the button is disabled until the promise settles. A throw or a rejection goes to `console.error` with the `[reglage]` prefix.
*   **Source:** judgment
*   **Why:** It keeps one binding shape for every control, as brief decision 1 requires.

## D6: How do color notation, precision, alpha and typed input behave?
*   **Phase / gate:** egm-draft step 3, color format contract (brief B2, decision 2)
*   **Options:** the notation follows what the user last typed; the notation is fixed per control from the initial value
*   **Chosen:** The notation is fixed from the initial value. An untouched value is returned byte for byte. Typed text in another notation is converted to the bound notation. A named color becomes 6-digit hex after its first edit. Alpha controls appear only when the initial value has alpha. Precision per notation is fixed in the design doc. Hex keeps 3 or 4 digits only when the result can be written that way.
*   **Source:** judgment, refining brief: "The value keeps the format it came in"
*   **Why:** The host app chose the format and may only accept that format. A fixed notation keeps it valid.

## D7: What object and number forms do colors take?
*   **Phase / gate:** egm-draft step 3, non-string colors (brief M6, decision 2)
*   **Options:** `{r,g,b}` in 0–255 (dat.gui); `{r,g,b}` in 0–1 (three.js `Color`); replace the object or change it in place
*   **Chosen:** `{r, g, b, a?}` with channels in 0–1, changed in place. Numbers are `0xRRGGBB`.
*   **Source:** judgment
*   **Why:** three.js is the main consumer, and `material.color` is a `Color` instance that must not be replaced.

## D8: Which color spaces are in the default set?
*   **Phase / gate:** egm-draft step 3, color spaces (brief decision 3)
*   **Options:** sRGB notations only; everything
*   **Chosen:** Default: hex, named, `rgb()`, `hsl()`, `hwb()`, number and object. Opt-in exports: `lab`, `lch`, `oklab`, `oklch`, `displayP3`, plus `allSpaces`. The picker always uses OKLCH math internally.
*   **Source:** brief: "With none passed, only sRGB notations are available."
*   **Why:** `hsl` and `hwb` are sRGB notations. OKLCH math is needed for the picker itself.

## D9: How are the size budgets measured?
*   **Phase / gate:** egm-draft step 5, Verification Plan (brief decision 3, decision 8)
*   **Options:** the size of the color bundle alone; the size color adds on top of the panel
*   **Chosen:** Basic: gzip of a minified bundle of `panel` + `folder` + all 5 basic controls ≤ 6144 bytes. Color: gzip(`panel` + `color` + `allSpaces`) − gzip(`panel` only) ≤ 12288 bytes. culori is bundled into the fixtures for the measurement.
*   **Source:** judgment
*   **Why:** It makes "color ≤ 12 kB" a cost the consumer actually pays, measured the same way every time.

## D10: How is CSS written and attached, and how is the panel placed?
*   **Phase / gate:** egm-draft step 3, CSS strategy (brief decision 7, M8)
*   **Options:** `.css` files imported with `?inline`; CSS as TS template strings
*   **Chosen:** Template-string constants in each module. A `CSSStyleSheet` is created the first time it's used and cached. Sheets are adopted once per shadow root. Folders use `<details>`. Theming uses `--reglage-*` variables with fallbacks. The default host is `position: fixed` in the top right; a passed `container` gets static placement.
*   **Source:** judgment
*   **Why:** No build plugin is needed, nothing runs at import time, and Node import is safe.

## D11: How does `listen()` skip hidden or in-use controls?
*   **Phase / gate:** egm-draft step 3, listen rules (brief M2, decision 6)
*   **Options:** track open state through the folder chain; `element.checkVisibility()`
*   **Chosen:** It skips a control that is not connected, fails `checkVisibility()`, contains the shadow root's `activeElement`, or is being dragged.
*   **Source:** judgment
*   **Why:** One platform call covers collapsed folders, collapsed panels and hidden hosts in all three engines.

## D12: Which build and package checks are used?
*   **Phase / gate:** egm-draft step 5, toolchain (brief decision 9, B4)
*   **Options:** publint plus are-the-types-wrong; publint only; tsdown
*   **Chosen:** Vite 8 library mode with entries `index` and `color`, ESM only, culori external. Types come from `tsc -p tsconfig.build.json` (TS 7.1.1-rc, `isolatedDeclarations`). Then publint, and a packed tarball installed into a scratch consumer.
*   **Source:** judgment
*   **Why:** are-the-types-wrong depends on the TS 5 JavaScript API. The brief chose Vite.

## D13: Which browsers does each test layer use?
*   **Phase / gate:** egm-draft step 5, Verification Plan (brief decision 8)
*   **Options:** both layers in three browsers; Vitest in three browsers and the demo e2e in Chromium
*   **Chosen:** Vitest Browser Mode in Chromium, Firefox and WebKit. The Playwright demo smoke test runs in Chromium only.
*   **Source:** brief: "All primitives pass Vitest browser tests in Chromium, Firefox and WebKit."
*   **Why:** The brief sets the browser matrix for the primitives. The demo test only proves the page works.

## D14: Who writes the README and package description, and which license applies?
*   **Phase / gate:** egm-draft step 5, files list
*   **Options:** the implementer writes them; the orchestrator writes them after implementation with bruk's readme and tagline skills
*   **Chosen:** The orchestrator writes `README.md` and the `package.json` description after the checks pass, using the bruk skills. The license is MIT.
*   **Source:** judgment
*   **Why:** The user's global conventions require those skills for READMEs and taglines in u840903 repos, and the implementer can't run skills. MIT is the common license for small npm UI libraries. dat.gui is Apache-2.0, but no dat.gui code is copied.

## D15: Should the toolchain move from TypeScript 7.1.1-rc to a stable TypeScript?
*   **Phase / gate:** egm-resolve step 4, ESCALATE (X13)
*   **Options:** keep 7.1.1-rc pinned and publish after 7.1 stable; switch to stable TS 5.x/6.x
*   **Chosen:** Keep 7.1.1-rc. The design now states the reason for waiting to publish: a release built with an RC compiler is not published.
*   **Source:** brief: "TypeScript stays pinned at 7.1.1-rc ... Publishing to npm waits for TS 7.1 stable"
*   **Why:** The user chose the stack. The reviewers could not see that.

## D16: Should `oklab` and `oklch` notations be accepted by default, since their math always ships?
*   **Phase / gate:** egm-resolve step 4, ESCALATE (X14)
*   **Options:** keep them opt-in; accept them by default
*   **Chosen:** Keep them opt-in. The design now says the `spaces` option controls which notations are accepted, not only bundle size.
*   **Source:** brief: "With none passed, only sRGB notations are available."
*   **Why:** It's the user's recorded product rule.

## D17: Which keys does the panel stop from reaching the page?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X6)
*   **Options:** text-entry fields only; every focusable panel widget; every key from inside the panel
*   **Chosen:** Stop key events whose target is any focusable control inside the panel (text inputs, textarea, select, range, checkbox, button, summary, the picker canvas), except Tab and Escape. Ctrl or Meta combinations also pass, unless the target is a text-entry element.
*   **Source:** brief: "Stop key events only when they come from editable fields inside the panel", read as covering every widget that handles keys, plus judgment for the modifier rule
*   **Why:** Arrow keys on a slider moved the game camera. The brief's intent is that typing or adjusting in the panel never triggers app shortcuts.

## D18: Are `{r,g,b}` object channels sRGB or linear-sRGB?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X10)
*   **Options:** sRGB-encoded 0–1; linear-sRGB 0–1; a `linear` option
*   **Chosen:** Linear-sRGB 0–1, changed in place. Numbers (`0xRRGGBB`) stay sRGB.
*   **Source:** judgment
*   **Why:** D7 picked the object form for three.js `Color`. Its channels are linear under three.js's default color management, while `getHex()` is sRGB. One fixed rule, no toggle.

## D19: How does the color control handle a value changed from outside?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X3)
*   **Options:** keep the bound notation and convert; re-detect the notation from the new value
*   **Chosen:** `get()` always reads `obj[key]`. On `refresh`/`listen`, a value that differs from the last value written is parsed again and its notation detected again. A value that fails to parse, or whose space isn't enabled, is reported once with `console.error` and the display stays as it was. For objects, a copy of `{r,g,b,a}` is kept for comparison.
*   **Source:** judgment
*   **Why:** An outside write means the app chose a new value and format. Keeping no `source` copy removes state.

## D20: How are typed numbers rounded? (revises D2)
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X8)
*   **Options:** round all input to the default step; round only to an explicit step
*   **Chosen:** Typed input is rounded only to an explicit `step`, and always clamped. The default step only drives drag, arrow keys and the slider. Displayed decimals are the decimals of `String(step)` (exponent form expanded), capped at 10. Values coming from outside are shown rounded and clamped but never written back.
*   **Source:** judgment
*   **Why:** Rounding typed values to an implicit step silently changed 1.5 into 2.

## D21: What does `button()` return?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X18)
*   **Options:** the full `Control<V>`; a smaller `ButtonControl`
*   **Chosen:** `ButtonControl` with `element`, `disable` and `dispose`.
*   **Source:** judgment
*   **Why:** `set`, `onChange` and `listen` have no meaning for a button.

## D22: Which import specifiers does `src` use?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X22)
*   **Options:** `.ts` with `rewriteRelativeImportExtensions`; `.js`; no extension
*   **Chosen:** `src` uses `.js` specifiers. Scripts, tests and fixtures use `.ts`.
*   **Source:** judgment
*   **Why:** The emitted `.d.ts` files then point at files that exist in `dist`, and Node consumers using `nodenext` resolve them. Vite resolves `.js` to `.ts`.

## D23: How much of the picker's canvas design is kept?
*   **Phase / gate:** egm-resolve, PROPOSE FIX (X16)
*   **Options:** keep the area as designed; remove the area; keep the area, simplified
*   **Chosen:** Keep the area (the brief requires it). Draw at CSS-pixel size without devicePixelRatio scaling, test each pixel with `inGamut` rather than `toGamut`, redraw at most once per animation frame, and add area tests. Declined: a per-row gamut-boundary search.
*   **Source:** brief: "The picker is a 2D canvas area plus one slider per channel", plus judgment for the simplifications
*   **Why:** This brings the cost down to about 16,000 cheap checks per hue change, without extra algorithms.

## D24: Which checks are dropped or merged?
*   **Phase / gate:** egm-resolve, PROPOSE FIX and DECLINE (X23, nits)
*   **Options:** keep `node-import` separate; fold it into `pack`
*   **Chosen:** Fold `node-import` into `scripts/pack-check.ts`, which also type-checks a consumer file against the published `.d.ts`. Keep the Playwright demo test, since the brief asks for it. Declined: `reportError`, `--with-deps`, keeping `%`, `deg` and uppercase hex after an edit, and stacking logic for multiple panels.
*   **Source:** judgment
*   **Why:** It removes duplicate checks, and the declined items add complexity without a v1 need.

## D25: How does `biome check .` pass without reformatting the frozen design doc?
*   **Phase / gate:** implement round 1, lint configuration (item 9)
*   **Options:** add `markdown.formatter.enabled: false` to `biome.json`; exclude `**/*.md` in `files.includes`; let Biome rewrite the Markdown files
*   **Chosen:** `markdown.formatter.enabled: false`, with `files.includes` kept exactly as item 9 lists it
*   **Source:** judgment
*   **Why:** Biome 2.6 formats Markdown and flagged the design doc and DECISIONS.md, which must not be edited. Turning off only the Markdown formatter keeps every listed include and the recommended rules.

## D26: Is `modeXyz65` registered in the base set?
*   **Phase / gate:** implement round 1, color size budget (G3, item 21)
*   **Options:** register it as the base-set list says; leave it out
*   **Chosen:** Leave it out. The base set is `modeRgb`, `modeLrgb`, `modeHsl`, `modeHwb`, `modeOklab`, `modeOklch` and `modeP3`.
*   **Source:** judgment
*   **Why:** The doc defines the base set as the modes that parsing, display and `toGamut` need. `modeP3` converts to and from rgb directly, so `color(display-p3 …)` parsing and P3 mapping work without it (checked in Node and by the p3 tests). It cost about 330 gzip bytes in a budget that was over by about 300.

## D27: Does gamut mapping call culori's `toGamut`, or a local copy of its algorithm?
*   **Phase / gate:** implement round 1, color size budget (G3, Gamut rules)
*   **Options:** culori `toGamut('rgb')` / `toGamut('p3')`; a local function implementing the same CSS Color 4 algorithm
*   **Chosen:** A local `mapInto(color, dest)` in `src/color/format.ts`. In-gamut colors are converted directly. Others get a binary search on OKLCH chroma (precision 1e-4) that keeps the chroma once the clipped color is within deltaE OK 0.02, the same rule and JND culori's `toGamut` uses. Lightness at or past 0 or 1 gives black or white.
*   **Source:** judgment
*   **Why:** With culori's `toGamut` (it pulls in `clampGamut` and `differenceEuclidean`) the color cost was 12552 bytes against the 12288 budget, and trimming reglage's own code saved only tens of bytes. The local copy brings it to 12167 with the same mapping behavior.

## D28: Which wins when the `#abc` + `#ff8800` test row conflicts with the hex serializer rule?
*   **Phase / gate:** implement round 1, color-format tests (item 28)
*   **Options:** the Serializers table (3- or 4-digit source plus repeating pairs gives the short form, so `#f80`); the test row (`#ff8800`)
*   **Chosen:** The Serializers table and D6. The test checks `#abc` + `#ff8800` gives `#f80`, and `#abc` + `#ff8801` gives `#ff8801` for the long form.
*   **Source:** judgment
*   **Why:** `ff`, `88` and `00` all repeat, so the row contradicts the normative rule and the `#ffbbcc` gives `#fbc` row. No reading satisfies both, and the table is the stated contract.

## D29: What does the color text field show for number and object values?
*   **Phase / gate:** implement round 1, color control (Picker UI)
*   **Options:** `0xRRGGBB` and JSON; sRGB hex
*   **Chosen:** sRGB hex (`#rrggbb`, or `#rrggbbaa` when the object has `a`). Strings are shown as written.
*   **Source:** judgment
*   **Why:** The field only accepts typed CSS notations, so the shown text can be edited and typed back. The written value still follows the bound notation.

## D30: What does the internal control factory pass beyond the documented context?
*   **Phase / gate:** implement round 1, control factory (item 17)
*   **Options:** exactly `{ id, root, signal, commit }`; add what renderers need
*   **Chosen:** The context also has `initial` (the bound value at creation, used for the number default step). A renderer may return `snapshot(value)`, which the factory uses for the "differs from shown" and `lastFinal` comparisons. Color uses it so in-place object edits compare by channels. Panels and folders keep child handles directly in `children`.
*   **Source:** judgment
*   **Why:** An object changed in place is always `Object.is` equal to itself, so `onFinishChange` and outside-change detection need a value-based comparison.

## D31: Where do Vitest attachments go in `.gitignore`?
*   **Phase / gate:** implement round 1, ignore list (item 9)
*   **Options:** only `.vitest-attachments` as listed; also `.vitest`
*   **Chosen:** Keep the listed entries and add `.vitest`
*   **Source:** judgment
*   **Why:** Vitest 5.1 writes failure screenshots to `.vitest/attachments/`, not `.vitest-attachments`.

## D32: How does the Firefox test project start on hosts where Playwright's Firefox cannot find its profile folder?
*   **Phase / gate:** implement round 2, `vitest.config.ts` Firefox launch (item 7, G8)
*   **Options:** drop Firefox from the matrix; give the Firefox instance its own provider that sets `MOZ_APP_DATA` to a throwaway temp dir
*   **Chosen:** Give the Firefox instance its own `playwright({ launchOptions: { env } })` provider with `MOZ_APP_DATA` set to a fresh `mkdtemp` directory
*   **Source:** judgment
*   **Why:** Playwright 1.66's Firefox 162 exits with "Could not find profile folder." on this macOS because it cannot resolve the user app-data folder; `MOZ_APP_DATA` overrides that lookup, keeps all three engines in the matrix, and does nothing on hosts where the lookup already works.

## D33: How are the README, tagline and descriptions handled during an unattended run?
*   **Phase / gate:** implement round 2 (pass), bruk readme and tagline skills
*   **Options:** wait for the owner before committing the README; commit it on the PR branch and flag it for review in the PR
*   **Chosen:** README.md and the package.json description are committed on the PR branch for review in the PR. The GitHub repo description is **not** set, because changing it is visible to everyone and needs the owner's OK. The proposed text is `[reˈɡlɑːʂ] · Tree-shakable panel for tweaking values live in the browser, isolated in Shadow DOM`. The IPA `[reˈɡlɑːʂ]` is unverified.
*   **Source:** judgment
*   **Why:** verk does not stop to ask before the PR, and the unmerged branch is the review point. Nothing public changes until the owner merges.

## D34: What is the project called after npm refused `reglage`?
*   **Phase / gate:** after the PR, first `npm publish` (owner decision)
*   **Options:** publish as `@u840903/reglage`; ask npm support for an exception; rename the project
*   **Chosen:** Rename to `vippa` [ˈvɪpːa], "to tip, rock or flip" (*vippbrytare*: toggle switch). The package, repo, CSS variables (`--vippa-*`), host attribute (`data-vippa`) and error prefix (`vippa:`) all change. The design doc and D1–D33 keep the old name as a record.
*   **Source:** owner
*   **Why:** npm refused `reglage` with 403 "Package name too similar to existing package replace". The owner chose a new unscoped name over a scoped one.

## D35: How do saving, copying and resetting work?
*   **Phase / gate:** 0.2.0, feedback from an app moving off its own tweak panel (owner approved the proposal)
*   **Options:** built-in Copy and Reset buttons; free functions the app wires to its own buttons
*   **Chosen:** Free functions `persist`, `changes`, `reset` and a container-level `onFinishChange`, with no built-in buttons. Values are addressed by path (folder titles plus property name). `persist` restores without callbacks and saves only changed values. `reset` fires callbacks as a user edit. Duplicate paths throw. This replaces non-goal NG3 for save and load; named presets stay out.
*   **Source:** owner
*   **Why:** The app keeps control over layout and wording. Saving only changes lets new defaults in code take effect. Restoring without callbacks avoids rebuilding twice at startup.

## D36: How does the FPS monitor measure?
*   **Phase / gate:** 0.2.0, owner request "show fps in vippa"
*   **Options:** count browser animation frames; require the app to call `tick()` every frame
*   **Chosen:** Count animation frames by default; once the app calls `tick()`, count only its calls. Show the rate and the slowest frame of each 500 ms window, plus a 60-sample graph. A gap over 2 s (hidden tab) starts a new window instead of showing a dip.
*   **Source:** judgment
*   **Why:** Works with one line for apps that render every frame, and is still accurate for apps that render on demand.

## D37: Built-in Copy and Reset after all?
*   **Phase / gate:** `ui` branch, owner request ("reset and copy values global, its own thing in the bottom"; "every section should have its small reset button")
*   **Options:** keep D35's free functions only; a built-in bar, opt in with `actions(panel)`
*   **Chosen:** `actions(panel)` adds a sticky bottom bar with "Copy N changes" and "Reset all", plus ⧉ (copy that section's changes, keyed relative to the section) and ↺ (reset that section) in the header of each section that holds values, left of its −/+. The free functions from D35 stay as they were.
*   **Source:** owner
*   **Why:** Every app built the same two buttons. As a separate function it stays out of bundles that don't use it.

## D38: Raise the color budget?
*   **Phase / gate:** `demo` branch, owner decision while restyling fields after Catalyst
*   **Options:** keep 12,288 bytes and trim elsewhere; raise color to 12,800; raise color and the core bundle (7,168)
*   **Chosen:** the color entry point may add up to 12,800 bytes gzip over `panel` (was 12,288, D9). The core budget stays 6,144.
*   **Source:** owner
*   **Why:** The color code was unchanged, but every change to the shared core styles moved its measured cost by a few bytes, because both sides of the comparison compress the core differently. At exactly 12,288 bytes almost any styling change failed the check.

## D39: Copy and Reset in the panel header instead of a bottom bar
*   **Phase / gate:** `demo` branch, owner request ("move copy changes and reset all up next to the heading Config, as copy and reset buttons")
*   **Options:** keep D37's sticky bottom bar; the same copy and reset icons in the panel header as in each section
*   **Chosen:** `actions(panel)` adds the copy and reset icons to the panel header too (copy keyed by full path, reset puts every value back). The bottom bar and `Actions.element` are gone. Supersedes the bar in D37.
*   **Source:** owner
*   **Why:** One pattern for the panel and its sections, and no second row of chrome at the bottom.

## D40: Core size budget raised from 6,144 to 7,168 bytes
*   **Phase / gate:** `top-inset` branch, after the inset spacing, text Copy/Reset buttons and the `unit` option
*   **Options:** keep 6,144 and trim elsewhere; raise to 7,168
*   **Chosen:** The basic bundle (`panel`, `folder` and the five basic controls) may be up to 7,168 bytes gzipped. Tree-shaking checks are unchanged.
*   **Source:** owner (approved the `unit` option, which was offered on the condition of a 7 kB budget)
*   **Why:** The bundle was at 6,143 bytes, so every style change needed trimming first. 7 kB leaves room for iterating on the look while still keeping the core small.

## D41: Color budget raised to 13,824 bytes for an OKHSV picker area

- **Question:** The color picker's area showed only a triangle of OKLCH colors the screen can show. Should it become a full square, like most color pickers?
- **Choice:** Yes: the area is an OKHSV square (saturation by value at one hue), from culori's `modeOkhsv`. The sliders stay OKLCH. This adds about 1.1 kB, so the color budget rises from 12,800 to 13,824 bytes gzip. Apps that don't use `color()` pay nothing.
- **Source:** owner approved switching to OKHSV and raising the budget to about 13,800 bytes.
- **Trade-off:** the square covers sRGB only. Display P3 colors can still be typed and are kept, but can't be picked in the area.

## D42: Extras budget raised to 3,456 bytes for frame timings in `fps()`

- **Question:** `fps()` now measures CPU and GPU time per frame and was redesigned around the display's frame budget (a graph of work per frame against a budget line, in the warning color above it; an FPS bar marked with min, average and max; CPU, GPU and memory bars). That took `fps` and state from 1,711 to 3,336 bytes gzip over `panel-number`, past the 2,048 budget. Raise it, trim the feature, or move the timings to their own entry point?
- **Choice:** raise the extras budget (`fps` and state) from 2,048 to 3,456 bytes gzip: first to 3,072, then to 3,328 when the FPS bar went 28 bytes over, then to 3,456 when the review fixes before 0.5.0 (a display rate a slow app can't lower, taken from the frames that came on time) went 8 bytes over. Apps that don't use `fps()` pay nothing.
- **Source:** owner, each time, after the options (trim the feature, a separate entry point) were laid out on the `fps-timings` branch.
- **Trade-off:** apps that use `fps()` only for its rate now carry the timing code too.

## D43: The `fps()` section is titled "Performance" by default

- **Question:** With timings reported, the section's graph shows work per frame against the frame budget, so a sketch running at full rate draws a low line. Under the title "FPS", where high reads as good, that looked backwards. Rename the section, or make the graph show frame rate?
- **Choice:** the default title becomes "Performance"; the graph keeps showing work time, where the gap below the budget line is the headroom. The function stays `fps()`, and `label` still sets any title, such as "FPS".
- **Source:** owner, choosing between the two.
- **Trade-off:** apps that relied on the default title "FPS" now show "Performance" unless they pass `label`, and `search` finds the section by "perf", no longer by "fps".
