# Decisions made by verk

Choices made without the user while designing and building
[build-what-users-u-briefs-vippa-sequence.md](build-what-users-u-briefs-vippa-sequence.md). Review the `judgment` entries first.

## D1: Where does the engaged-mode hook live?
*   **Phase / gate:** egm-draft Step 3, Technical Plan (Author Decides Architecture)
*   **Options:** a field on `ContainerInternals` in `src/core/types.ts`; a `WeakMap<ShadowRoot, stop>` in `src/controls/state.ts`; a flag the sequence checks itself without touching panel code
*   **Chosen:** a `WeakMap<ShadowRoot, () => void>` named `engaged`, exported from `src/controls/state.ts`
*   **Source:** judgment
*   **Why:** The brief calls it "the engaged-mode change in core", but everything that must react to it (`persist`, `reset`, scenes) lives in `src/controls/`, and `scripts/boundaries.ts` forbids `src/core/` from importing `src/controls/`. Keying it by the shadow root reaches folders too, since a panel and its folders share one root. A panel that never imports the state functions pays nothing.

## D2: What does Reset do while a sequence is engaged?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** stop the sequence and also load each control's base; stop the sequence only (restore the rest values)
*   **Chosen:** stop the sequence only. `reset()` calls the engaged stop function and returns. This applies to the free `reset()` too, not only the button.
*   **Source:** brief: "**Reset** stops the sequence and puts back the rest values"
*   **Why:** The rest values are what the project had before playback, which is what Reset should return to while engaged. A second Reset then works as usual.

## D3: What does clicking a scene do while engaged?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** only stop the sequence; stop the sequence, then apply the scene
*   **Chosen:** stop the sequence (restore the rest values), then apply the scene as a normal click
*   **Source:** judgment
*   **Why:** The brief says a click "stops the sequence, the same as Reset". Dropping the click's own effect would make the scene button look broken.

## D4: How does a headless binding understand panel paths?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** keyframes keyed by object keys only; keyed by panel paths only; `fromObject` resolves a path by its last segment
*   **Chosen:** `fromObject(obj)` accepts `'SATURATION'` and `'Colour/SATURATION'` alike, and uses the text after the last `/` as the object key
*   **Source:** judgment
*   **Why:** G2 needs the same sequence to run through `fromPanel` and `fromObject`, and the brief keys scenes by panel path. `walk()` in `src/controls/state.ts` builds a path as the folder prefix plus `String(key)`, so the last segment is always the object key.

## D5: Where do keys with no control go under `fromPanel`?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** reject them; write them to an optional fallback object passed to `fromPanel`
*   **Chosen:** `fromPanel(panel, obj?)`. A key with no control is written to `obj`, by last segment. Without `obj`, such a key throws when the sequence is built.
*   **Source:** brief: "Effects may write keys that have no control (`GLITCH_SEED`)."
*   **Why:** This keeps the panel binding able to drive effect-only keys without a second binding.

## D6: How are settings that move in steps, and rebuild settings, declared?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** read a number control's `step` from the panel (a core change); one declared `cut` list in the sequence definition
*   **Chosen:** a `cut: string[]` option. Keys in it, and every value that is not a number, switch at arrival and are reported in `changed` when their value changes.
*   **Source:** judgment
*   **Why:** `Entry` doesn't expose `step` (`src/core/types.ts`), and a headless binding has no step at all. One list covers both rebuild settings and stepped numbers, as the brief's "Rebuild settings are declared in a list" asks.

## D7: What is the default fade?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** 0 (cut); `'since'`; a sequence-level default with 0 as its default
*   **Chosen:** a sequence-level `fade` option, default `0`. A keyframe's own `fade` overrides it.
*   **Source:** judgment
*   **Why:** A cut is the only default that needs no knowledge of earlier keyframes. The maze port sets `fade: 'since'` once.

## D8: How does a caller say time moved forward, or wrapped?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** guess from the sign of `t − previous`; `apply(t)` is always forward, `seek(t)` jumps, and `apply(t, { wrap: true })` declares a loop
*   **Chosen:** the second. `apply` with a `t` below the previous one, and no `wrap`, throws. The first `apply` after engaging fires only what is at exactly `t`.
*   **Source:** brief: "fire for times in `(previous t, t]`, and only when the caller says time moved forward. The first call fires t=0 once. The export calls `seek` before its second pass."
*   **Why:** This never guesses, and a frame at the same time (the export's warm-up frames at 0) fires nothing.

## D9: How does "the strongest wins" handle effects whose strength flickers?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** compare the static `strength`; compare an optional `level(t)`, defaulting to `strength`
*   **Chosen:** an optional `level(t)` on an effect. Among overlapping effects the highest level wins; ties go to the earlier effect.
*   **Source:** judgment
*   **Why:** story.js picks the glitch with the highest `k × flicker(t)`, not the highest `k` (`story.js`, the `apply` loop). G6 needs frame-identical output.

## D10: Which seeded random generator do generators and triggers get?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** mulberry32; the LCG story.js already uses, seeded the same way
*   **Chosen:** story.js's LCG (`s = (s × 1664525 + 1013904223) >>> 0`, returning `s / 2³²`), started from `seed × 7919 + 17`
*   **Source:** judgment
*   **Why:** This gives the port exact parity with story.js with no extra code. The quality of the numbers is enough for visuals.

## D11: What is the public API shape?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** `sequence(def)` then a separate `play(seq, binding)`; `sequence(binding, def)` returning a player
*   **Chosen:** `sequence(binding, def)` returns a `Player`. `transport(parent, player, options)` adds the panel section.
*   **Source:** repo: pattern in `src/controls/*.ts` (the target comes first, as in `number(parent, obj, key, opts)`)
*   **Why:** One call and one handle. The pure evaluator stays separate in `src/sequence/compile.ts`, and the player exposes it as `at(t)`.

## D12: Transport details the brief leaves open
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** add a stop button or not; `dispose()` restores or only pauses; how to refresh Reset's enabled state
*   **Chosen:** no stop button (Reset stops). `dispose()` pauses and doesn't restore. Pausing calls `panel.refresh()`, so Reset and the controls catch up.
*   **Source:** judgment
*   **Why:** The brief lists exactly play, pause, scrub, loop and current time. Restoring on dispose would surprise a project that disposes the panel and keeps rendering.

## D13: What does the `presets` alias look like after the rename?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** `presets` is the same function as `scenes`; `presets` calls `scenes` with the old default label
*   **Chosen:** `presets(panel, list, options)` calls `scenes(panel, list, { label: 'Presets', ...options })`. The old type names stay as deprecated aliases. The CSS marker and class become `/*rg:scenes*/` and `.rg-scene`.
*   **Source:** judgment
*   **Why:** Existing users keep the same panel text for the alias release.

## D14: How is the frozen story.js kept in the repo?
*   **Phase / gate:** egm-draft Step 5, Detailed Implementation
*   **Options:** keep it as `.js` (TS7016 error under `strict` without `allowJs`, and Biome lint failures); copy it as `.ts` with `// @ts-nocheck`, a Biome suppression and `.ts` import specifiers
*   **Chosen:** the `.ts` copy under `test/reference/maze/`, formatted by Biome. No logic changes; a header lists the exact edits.
*   **Source:** judgment
*   **Why:** `tsconfig.json` type-checks `test/` without `allowJs`, `biome.json` lints everything outside `.verk`, and both are outside the run's scope.

## D15: Should `scripts/boundaries.ts` check the new entry?
*   **Phase / gate:** egm-draft Step 5, Detailed Implementation
*   **Options:** add `sequence.ts` to its entry list; leave it alone
*   **Chosen:** leave it alone. `src/sequence.ts` still follows the exports-only rule by hand.
*   **Source:** brief: "Scope: the run may change only these paths: ... `scripts/size.ts`"
*   **Why:** `scripts/boundaries.ts` is outside the confirmed scope.

## D16: Do keyframe times snap to frames, and do effect times?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** snap everything; snap keyframes only
*   **Chosen:** snap keyframe times only (`round(at × fps) / fps`, `fps` default 60). Effect and trigger times are kept as given.
*   **Source:** brief: "**Frames:** keyframe times snap to frames when compiling."
*   **Why:** story.js glitch times are random and not on frames. Snapping them would move glitches by up to half a frame and break G6.

## D17: What do the rest values cover?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** only the keys the sequence writes; every bound control plus the fallback object's keys
*   **Chosen:** every bound key: every panel control, plus every own key of the fallback object (`fromPanel`), or every own key of the object (`fromObject`)
*   **Source:** brief: "slider changes made while engaged are exploration and are dropped"
*   **Why:** Dropping paused edits on `restore()` needs every control in the snapshot, not only the sequenced ones.

## D18: How does a project hear about a restore it didn't call itself?
*   **Phase / gate:** egm-draft Step 3, Technical Plan
*   **Options:** none; an `onRestore(cb)` subscription on the player
*   **Chosen:** `restore()` returns a report, and `player.onRestore(cb)` is called for every restore, including Reset and scene clicks
*   **Source:** judgment
*   **Why:** A restore can put back rebuild settings, and the project rebuilds only when told (brief, contradiction 4).

## D19: What else does the Verification Plan run beyond the probe?
*   **Phase / gate:** egm-draft Step 5, Verification Plan
*   **Options:** the probe's checks only; also publint, e2e and checks for the new behaviour
*   **Chosen:** the probe's checks as baseline, `pnpm e2e` as a baseline, plus publint, a Node import of `dist/sequence.js`, the new test files, a line-count check that the port is shorter than story.js, and the printed size guidelines
*   **Source:** repo: ".github/workflows/ci.yml runs publint, size, check:pack and e2e"
*   **Why:** CI runs these on every PR, so the run should too. `check:pack` is left out because it is slow and covered by the Node import check.

## D20: Does the transport take any container, or only the panel?
*   **Phase / gate:** egm-draft Step 5, Detailed Implementation
*   **Options:** any container (like `fps`); the panel only (like `actions`)
*   **Chosen:** the panel only: `transport(panel, player, options)`
*   **Source:** repo: pattern in `src/controls/actions.ts` (`actions(panel: Panel)`)
*   **Why:** Pause and restore must call `panel.refresh()` so Reset's enabled state catches up, and a folder has no link to its panel (`ContainerInternals` in `src/core/types.ts` holds no parent).

## D21: How are colours held as numbers kept from fading?
*   **Phase / gate:** egm-draft Step 6.1, reconcile against the code
*   **Options:** detect colour controls in `fromPanel` (`Entry` has no kind, so this needs a core change); require them in `cut`
*   **Chosen:** require them in `cut`, documented on the `cut` option and in the README
*   **Source:** judgment
*   **Why:** `ColorValue` in `src/color/types.ts` can be a number (`0xff0000`), which the evaluator would treat as a fading number. Requiring `cut` keeps core unchanged, and the brief already cuts colours at arrival.

## D22: When does the player recompile, and do generators declare inputs?
*   **Phase / gate:** egm-resolve Step 4, findings C1 and C17
*   **Options:** recompile when a generator's declared inputs change (brief); recompile on every engage
*   **Chosen:** recompile on every engage, and drop `Generator.inputs`
*   **Source:** judgment
*   **Why:** The brief says "Generators declare their inputs. The sequence recompiles when the rest value of one of them changes." But the compiled segments also hold rest values (`from_j`, `null`), so a cache keyed only by inputs fades from stale values after a slider edit between plays (Critic M1, Zoom Out Stage 8 #1). Recompiling every engage still meets the brief's behaviour, and needs no inputs list.

## D23: How does the writer decide whether to write a key?
*   **Phase / gate:** egm-resolve Step 4, finding C2
*   **Options:** a private cache of written values; compare against `binding.read(key)`
*   **Chosen:** compare against `binding.read(key)`
*   **Source:** judgment
*   **Why:** A paused slider edit changes the object behind a cache, so it would leak into playback. Reading the object also makes the first frame report `changed: []` when nothing changed.

## D24: What key space do the evaluator, rest values and bindings share?
*   **Phase / gate:** egm-resolve Step 4, finding C3
*   **Options:** look up rest values by path, then by last segment; a `Binding.key(name)` that returns a canonical key
*   **Chosen:** `Binding.key(name)` replaces `has`. `fromObject` resolves to the last segment. `fromPanel` resolves to an exact path, then a unique control by last segment, then an `obj` property. Its `snapshot` leaves out `obj` keys that a control already covers. Effects get a `get(key)` function, so they read through the same resolution. This refines D4.
*   **Source:** judgment
*   **Why:** Definitions use panel paths, while `fromObject.snapshot()` used bare names, so `null` and rest lookups missed when headless, and `fromPanel` listed some settings twice (Critic M3, Implementation Readiness M2).

## D25: Are `null` keyframe values validated?
*   **Phase / gate:** egm-resolve Step 4, finding C4
*   **Options:** run `accepts` on `null`; skip it
*   **Chosen:** `null` skips `accepts`, and only needs the key to exist
*   **Source:** judgment
*   **Why:** story.js uses `COLOR_GAIN: null` and `WORM: null`, and `accepts()` in `src/controls/state.ts` rejects `null`.

## D26: Which random-number streams do generators and triggers get?
*   **Phase / gate:** egm-resolve Step 4, finding C5
*   **Options:** one shared stream; a fresh stream per generator and per trigger firing
*   **Chosen:** each generator gets its own `rngOf(seed × 7919 + 17)`. Trigger `i` gets `rngOf((seed × 7919 + 17 + (i + 1) × 2654435761) >>> 0)` each time it fires.
*   **Source:** judgment
*   **Why:** The generator stream matches story.js's `glitchesFor`. Per-firing trigger streams make every pass see the same numbers. The odd multiplier spreads the seeds of neighbouring triggers apart.

## D27: How are effect-track items told apart, and what is an effect's function called?
*   **Phase / gate:** egm-resolve Step 4, findings C5 and C13
*   **Options:** duck typing in some order; a `kind` field
*   **Chosen:** duck typing in the order `generate`, `run`, `values` (with numeric `at`, `length` and `strength`). `Effect.apply` is renamed `values(get, effect, t)`, so it isn't confused with `player.apply`.
*   **Source:** judgment
*   **Why:** It keeps the definitions plain objects, as the brief's examples are, and the order settles objects that have more than one function.

## D28: What happens when an effect writes a key that nothing binds?
*   **Phase / gate:** egm-resolve Step 4, finding C5
*   **Options:** skip it; create it; throw
*   **Chosen:** throw `vippa: effect at <at> s writes <key>, which nothing has`
*   **Source:** judgment
*   **Why:** It matches keyframe validation, and a misspelled key is a bug that should surface.

## D29: How does engaged mode end, and can two players share a panel?
*   **Phase / gate:** egm-resolve Step 4, finding C8
*   **Options:** `dispose()` only releases; `dispose()` restores. A Set of stops per panel; throw on a second engage.
*   **Chosen:** the transport's `dispose()` calls `player.restore()`, and a second engage on the same panel throws. This replaces D12's "dispose doesn't restore".
*   **Source:** judgment
*   **Why:** Releasing without restoring would leave playback values in the object for persist to save. Several engaged players per panel is a need nobody has (Zoom Out Stage 8 audit).

## D30: Is Reset enabled while engaged?
*   **Phase / gate:** egm-resolve Step 4, finding C8
*   **Options:** leave `actions` as is; enable Reset while engaged
*   **Chosen:** enable it while `engaged.has(root)`, which adds `src/controls/actions.ts` to the scope
*   **Source:** judgment
*   **Why:** Reset is the panel's way out of engaged mode. `update()` in `src/controls/actions.ts` enables it only when something has moved, which may not be true on a paused frame.

## D31: How does the transport handle restores, loops and replays?
*   **Phase / gate:** egm-resolve Step 4, findings C6 and C7
*   **Options:** none beyond the fixes
*   **Chosen:**
    *   every report, including a restore's, goes to `onFrame`;
    *   after a wrap, `t = t % seconds`;
    *   Play at the end applies 0 with `wrap`, so what is at 0 s fires again.
*   **Source:** judgment
*   **Why:** The project rebuilds from `onFrame`, so it must hear about restores. Without the reset, every frame after the first wrap would wrap again.

## D32: Which checks guard the new entry and export?
*   **Phase / gate:** egm-resolve Step 4, findings C10 and C11
*   **Options:** as drafted; add `sequence.ts` to `scripts/boundaries.ts`, extend `scripts/pack-check.ts`, and add `pnpm check:pack` as a baseline check
*   **Chosen:** the second, with an explicit file list as the scope and five phases in the plan. This replaces D15 (boundaries untouched) and D19's choice to leave out `check:pack`.
*   **Source:** repo: `scripts/boundaries.ts` line 37 lists only `index.ts`, `color.ts` and `icon.ts`; `.github/workflows/ci.yml` runs `check:pack`
*   **Why:** Without them, the new entry's export-only rule and the packed `./sequence` export are untested.

## D33: What does "shorter than story.js" compare against?
*   **Phase / gate:** egm-resolve Step 4, finding C14
*   **Options:** the formatted reference copy; the original's 124 lines
*   **Chosen:** fewer than 124 lines (`wc -l`)
*   **Source:** judgment
*   **Why:** `biome format` makes the reference copy longer than the original, which would make the check easier than the brief meant.

## D34: Which review findings were declined or contested?
*   **Phase / gate:** egm-resolve Step 4
*   **Options:** apply; decline (outside the Goals, or a Nit); contest
*   **Chosen:**
    *   Declined: walking the panel again at snapshot (the limit is documented), a hard size ratchet (the author made sizes guidelines), try/catch around effect functions, optional snapping (the parity test catches drift), a frame-delta cap, and a separate PR for the rename (the author put it in this PR).
    *   Contested: "the Technical Plan has too much implementation detail". The implementer works from this doc alone, and G6's parity depends on the evaluator's exact rules.
*   **Source:** judgment
*   **Why:** Each declined fix adds work outside the Goals, or reverses one of the author's choices.

## D35: How does Reset's enabled state catch up when a sequence engages or is restored without a transport?
*   **Phase / gate:** implement round 1, `fromPanel`'s `engage` and `release`
*   **Options:** only the transport calls `panel.refresh()` (on pause and after a restore); `fromPanel`'s `engage(stop)` and `release()` also call `panel.refresh()`
*   **Chosen:** `engage` and `release` in `src/sequence/bind.ts` call `panel.refresh()` once each
*   **Source:** judgment
*   **Why:** `actions` only updates on finish events, mutations and `refresh()`, so a player driven from code (no transport) would leave Reset disabled while engaged, and G3 says Reset is enabled. One refresh per engage costs nothing per frame.

## D36: What `t` does a trigger's `run` get?
*   **Phase / gate:** implement round 1, `player.apply`
*   **Options:** the trigger's own `at`; the time passed to the `apply` call that fires it
*   **Chosen:** the time of the `apply` call (the frame's time)
*   **Source:** judgment
*   **Why:** The trigger already knows its own `at`; the frame time is what it can't otherwise see, and it matches the `t` that `onFrame` gets.

## D37: Does Play unmute before or after its first `apply`?
*   **Phase / gate:** implement round 1, `transport.play()`
*   **Options:** apply first, then unmute (the order the Technical Plan lists); unmute first
*   **Chosen:** unmute first, then apply
*   **Source:** judgment
*   **Why:** After a pause the player is muted, and a muted `apply` reports `started: []`, so the effects at 0 s on a replay would never reach `onFrame` (and the sound). Unmuting first keeps the documented behaviour.

## D38: Where does a scene click stop the sequence, relative to its name check?
*   **Phase / gate:** implement round 1, `scenes.apply`
*   **Options:** stop, then check the name; check the name, then stop
*   **Chosen:** check the name first, then call `engaged.get(root)?.()`, then apply as before
*   **Source:** judgment
*   **Why:** `apply('Missing')` should throw without side effects, as it did before.

## D39: Small evaluator details the doc leaves open
*   **Phase / gate:** implement round 1, `compile.ts`
*   **Options:** as listed
*   **Chosen:**
    *   a name in `cut` that nothing has throws `vippa: cut names <name>, which nothing has`;
    *   a rejected keyframe value throws `vippa: keyframe at <at> s gives <name> a value it rejects`, and an unknown scene `vippa: keyframe at <at> s names no scene <scene>`;
    *   a fade whose start value is not a number (a non-number rest value) cuts, as non-number values do;
    *   an effect whose winning level is 0 or less sets nothing (the winner starts at level 0, as story.js's `g = 0` does).
*   **Source:** judgment
*   **Why:** Each matches the nearest stated rule (validation throws `vippa:` errors; non-numbers cut; story.js's winner rule) and keeps misspellings from passing silently.

## D40: How is the transport row laid out?
*   **Phase / gate:** implement round 1, `transport.ts` CSS
*   **Options:** one row that wraps; two rows
*   **Chosen:** one `.rg-transport` row that wraps: Play/Pause, the scrub bar and the readout on the first line, the two checkboxes (native, `accent-color: var(--a)`) on the next
*   **Source:** judgment
*   **Why:** The doc asks for one row; at 260 px the checkboxes don't fit beside the scrub bar. Native checkboxes avoid depending on the `checkbox` control's CSS, which may not be loaded.

## D41: How are the port's keyframe tables kept under 124 lines?
*   **Phase / gate:** implement round 1, `test/reference/maze/story-sequence.ts`
*   **Options:** let Biome expand each keyframe object to one property per line; `// biome-ignore format` on the two tables
*   **Chosen:** `// biome-ignore format` on `KEYS` and `GLITCH_RATE`, one keyframe per line as in story.js; the rest is formatted and linted
*   **Source:** judgment
*   **Why:** Expanded, the keyframe table alone would take about 60 lines and hide the story's shape; one line per keyframe reads like the original. The file is 106 lines.

## D42: How was the README edited?
*   **Phase / gate:** implement round 1, item 21
*   **Options:** the `bruk:readme` skill in edit mode; direct edits in the README's existing style
*   **Chosen:** direct edits: "Presets" became "Scenes" (with a paragraph on the deprecated `presets` alias), a new "Sequences" section, and engaged-mode notes on `persist`
*   **Source:** judgment
*   **Why:** The skill isn't available to the implementer in this run. The edits follow the README's existing voice and structure; a later pass with the skill can polish them.
