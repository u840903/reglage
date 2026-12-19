# One model for vippa: controls, scenes, sounds and journeys

* **Author:** Jan K. Griffioen-Järfalk
* **Date:** 2026-12-19

## Overview

vippa has grown several overlapping ways to change values over time: `sequence()`, `transport()`, `states()`, the playlist's timed tracks (`{ source, before, after }`), the classic `audio()` section, and, in the flow-field example, journeys that use a silent WAV file as their clock, plus sound layers with modifiers. The same words mean different things in different places: "scene" is both a set of values and a timed audio track.

The proposal replaces all of this with four ideas that a README can explain in a few lines:

* **Controls** hold values: sliders, colours and selects, addressed by path such as `Field/twist`.
* **Scenes** are named sets of control values. A scene may hold motion values, such as a breathing rate. Anything that repeats is made by the piece's own code from those values, never by looping keyframes. Picking a scene and then tweaking leaves it: the scene is no longer checked.
* **Sounds** are named entries, each an audio source plus a list of modifiers. Several sounds can share one file with different modifiers ("Drums soft", "Drums hard"). A sound can play on its own over whatever scene or custom values are active, while you keep tweaking. A modifier moves one control by a property of the sound (level, bass, mid, treble, onset), in one of three ways (add, times, to), and has a release time. The slider keeps showing the value you set. The modifier shows how far it pushes, for example "Drums → twist +1.4".
* **Journeys** are finite timelines that refer to scenes and sounds by name: "Tide at 10 s", "Drums soft from 8 to 20 s".
  * **Changing sounds:** a journey never changes a sound's modifiers.
  * **Start:** it fades in from the current values.
  * **While playing:** it locks the controls it drives, which then move on their own. To tweak, you pause, tweak, and use Copy to take the values back to code.
  * **End:** it stops on its last scene.
  * **Starting it:** from the panel or from code.

The rule from D53 stays: code, written with AI, decides what exists. The panel only changes values of things code defined.

The work is aimed at the author's own pieces (062-ljusslinga, the flow-field example and later creations). The concepts must still make sense to someone who only reads the README.

## Analysis

Seven reviewers read the code, the README, the decisions log, the flow-field prototype and 062 (which uses `states()` and the playlist). They agree that the vocabulary mostly holds and that the model is simpler than today's code. They also agree it is not ready to build. The points below are ordered by how much they block.

### Blockers

**1. The value you set and the value the sound pushes share one place.** Every control stores one value, `obj[key]`. These all read that same value: saving, Copy, Reset, the scene check marks and `listen()`. The prototype's modifiers write the pushed value into it and write the old value back at the start of the next frame.

That is safe today only because modifiers run only while a journey plays, when saving is already off. With a sound playing on its own over a custom scene, which is what this proposal is for, things break:

* every saved edit would also save numbers the sound pushed;
* Copy would give your AI pushed numbers;
* the check marks would flicker.

A drag that lands between two frames is already lost today, because the next frame writes the old value back.

The fix the reviewers agree on is three layers, each written by one owner:

* **Base:** defaults, saved values, a picked scene and your tweaks. Sliders show it. Saving, Copy, Reset and the check marks read only this.
* **Journey:** replaces the base for the controls a journey drives, while it plays.
* **Output:** the journey value, or the base, plus every modifier's push, limited once to the control's own range. The piece draws this. It is never written back into a control.

062 already works this way by hand. Its panel values are multiplied by the state's look, then the voice is added, and the result is a separate object that gets drawn.

One choice is open:

* **(a)** `obj[key]` keeps holding what the piece draws, and vippa stores the base separately for each control.
* **(b)** `obj[key]` holds the base, and the piece reads the output from a call such as `journeys.frame(dt)`. Most reviewers prefer this, but it breaks the dat.gui-style promise at the top of the README: bind an object, read the same object.

**2. An endless journey would lock the panel forever.** Today a playing sequence takes over the whole panel: nothing saves, and a second sequence cannot start. In 062 something is always playing. The fix the reviewers agree on:

* **Idle is a scene.** Its breathing comes from motion values, not keyframes.
* **Locking works per control.** A journey locks only the controls its keyframes name, and saving skips only those.

**3. There is no single clock, and modifiers depend on frame rate.** There are three clocks today:

* `transport()` uses the wall clock;
* the playlist uses the audio clock;
* `states()` uses whatever time the app passes in.

The prototype's release and onset fading are worked out from the time between frames. So a scrubbed frame, a rendered frame and a played frame differ. That breaks the README's promise that the same moment always gives the same numbers.

The fix:

* **The journey owns time.** The caller advances it: `frame(dt)` while live, `at(t)` or `frame(1/fps)` for renders.
* **Live play follows the audio clock** while the audio is running.
* **Signals are pure functions of time.** A modifier's held signal is worked out from the analysis at time t, so seeking and rendering give the same result.

Renders need a decision: mix the sounds down offline, or render without sound and say so.

**4. 062's states are not panel values.** 062 drives a separate object whose shape keys (round, flat, nest, arc, orb, dark, glitch) have no controls. Its size, speed, exposure and bloom keys are factors that multiply the panel's values. That is why your tweaks survive every state change. `scenes()` refuses a path that has no control. Three ways out:

* **(a)** a "Form" folder of real controls;
* **(b)** let scenes and journeys bind to a plain object, as `fromObject` already does;
* **(c)** give scene values a mode, either "set to" or "multiply by".

**5. 062's voice lines are as long as their audio, and the audio is chosen when the line plays.** A line is "action before, speaking for as long as the audio, state after". Fixed keyframe times cannot express that. Three possible fixes:

* **Keyframes tied to a sound:** allow keyframe times measured from a sound's end, such as `{ at: { end: 'Voice' }, scene: 'listening' }`, and a sound with a start but no end.
* **A sound chosen when playing:** allow a sound slot filled at play time, such as `play('speak', { sounds: { Voice: line } })`.
* **Or leave it in 062:** keep 062's own `voice.js` mapping, which has a fast rise, an echo per ribbon and a ripple per onset, things a modifier cannot express yet.

### Major points

* **Copy while paused has no address.** At 12.4 s, twist is a value mixed between two keyframes. "Field/twist: 4.1" does not say whether to change a scene or a keyframe. Copy should say where it belongs: "journey 'Tide turns neon' at 12.4 s, near the keyframe at 12 s (Neon contours), changed twist from 3.2 to 4.1".
* **A scene keyframe does not mean the same as picking the scene.** Picking a scene resets the values that only other scenes set. A scene keyframe only merges its own values. So "a journey ends on its last scene" is often false: the first flow-field journey ends on Tide with extra wind, which is custom. The fix:
  * one function gives a scene's values to both scenes and journeys;
  * a journey counts as ending on a scene only if its last keyframe is that scene with nothing added.
* **What a journey's end should save.** Picking a scene in the panel counts as your edit today: it saves, fires callbacks and moves the Reset target. In 062 journeys end every few seconds, so a reload would open in "thinking". Proposed rule:
  * a journey ending sets the base and the check mark, but saves nothing;
  * only your clicks and drags save.
* **Order of evaluation needs to be written down.** In the prototype the result depends on the order modifiers are listed in, and each one is limited to its range separately. Proposed order:
  * base, then journey, then modifiers;
  * all "times" multiply, then all "add" sum, then "to" applies;
  * the result is limited once to the control's own range;
  * a modifier only targets a number control that has a range;
  * one driver per panel runs this each frame, instead of each piece wiring `unwind`, `apply` and modifiers in the right order by hand.
* **A modifier's target is structure.** The prototype lets the panel retarget a modifier, which D53 forbids. Proposed:
  * the target is fixed in code and shown as a label;
  * what it follows, its mode, amount, release (and a new attack) can be tweaked;
  * ranges come from the target control, not a separate table;
  * modifier folders need keys without "/", because paths use "/" as the separator.
* **Sounds share files and play together.** Today the audio engine plays one sound at a time, and the same file loaded twice is decoded twice. Proposed:
  * one audio context playing several sounds;
  * files cached by address;
  * each named sound exists once.

  A minute of decoded audio is about 10 MB, so sharing matters.
* **Loops in code is real work for 062.** Idle, thinking, loading, night and sleep each loop with keyframes today. Each needs rate and depth values and a few lines in `render.js`. The optional shortcut: a silent oscillator as a sound, whose modifiers do the breathing.
* **Fading in from the current values needs details settled:**
  * **non-numbers:** do they switch halfway or on arrival? Today `states()` and `sequence()` disagree;
  * **colours:** whether they fade at all;
  * **`cut`:** whether to keep it, for values that must jump;
  * **changed values:** report which values changed, so the piece can rebuild;
  * **the source of the fade:** always fade from the base plus the journey's values, never from what the sound pushed, so a drum hit at the moment of switching isn't frozen in;
  * **renders:** skip the fade.
* **Not yet placed:**
  * effects, triggers and generators, used only by 062's story knot flash;
  * the microphone, which lives only in the classic `audio()`;
  * scrubbing without firing anything.
* **Names must be checked when defined.** An unknown scene, sound or control name should stop with an error naming the journey and the keyframe. A sound that fails to load should say so in the panel. Today the prototype fails silently.
* **Names clash.** Fix one meaning per word:
  * a *source* is audio data;
  * a *sound* is a source plus its modifiers;
  * a journey has *sounds from … to …*;
  * use *follows* for what a modifier listens to.

  Drop "track", "layer" and "signal" from the docs. "Custom" is not a state `scenes()` has today: it only unchecks the rows. A visible "custom" state would be new.

### The trade-off this model accepts, and other ways out

The model locks controls while a journey plays, to keep one writer per control. One reviewer proposed not locking at all ("layers, not locks"):
* the slider shows the base;
* a mark shows what the journey is driving;
* touching a driven control takes it over for the rest of the play, as automation does in music software.

This removes the special playing mode, the restoring, and the rule against saving during play. In exchange, while you watch, a slider and the picture can disagree.

Another proposal: give each sound one *strength* value, from 0 to 1, as a control. It scales the sound's volume and all its modifiers. Scenes could set it and journeys could fade it, so "soft" and "hard" drums need two named sounds only when the mappings really differ. It also covers 062's music slider.

The ideal end result the reviewers describe:
* **One function of time:** play, scrub and render call the same function, and get the same numbers.
* **Copy:** it produces a change addressed to named things in code.
* **Sliders:** they always show what you set.

## Goals vs. Non-Goals

* **In-scope goals:**
  * the four ideas (control, scene, sound, journey) with one meaning per word in the README, the code and the panel;
  * a sound playing over a scene or custom values while you tweak;
  * named sounds that share files;
  * modifiers showing their live push;
  * finite journeys that refer to scenes and sounds, fade in from the current values, lock what they drive, and end on a scene;
  * one clock, so play, scrub and render agree;
  * Copy that says where a value belongs;
  * deleting `states()`, `transport()` and the playlist's timed tracks;
  * moving the flow-field example and 062 over.
* **Out-of-scope non-goals:**
  * more than one journey playing at once;
  * queues of journeys;
  * looping journeys and exit transitions;
  * a journey changing a sound's modifiers;
  * adding, removing or rewiring anything from the panel (D53);
  * editable timelines;
  * keeping tweaks made while paused after you press Play;
  * the microphone (left out for now), and the slider mark in the first version.

## Alternatives Weighed

* **Locking every control the moment anything plays:** rejected by the author. A sound has to be able to play over a custom scene while the author keeps tweaking.
* **Sounds and their modifiers defined inside each journey:** rejected by the author. Sounds are named once and referred to. Different reactions are different named sounds ("Drums soft", "Drums hard").
* **A journey overriding a sound's modifiers for its own stretch:** rejected by the author, for the same reason.
* **Idle as a looping journey:** rejected by the author, because it would keep the panel locked forever. Idle is a scene, and its motion comes from the piece's code.
* **An `exit` transition owned by the outgoing journey:** rejected by the author. Only the incoming journey owns a transition, so every switch has one answer. Departures with a character of their own, such as an error or sleep, are their own short journeys.
* **Grabbing a slider during a journey to stop that control only, or the whole journey:** rejected by the author in favour of pausing to tweak, then using Copy.
* **Not locking at all ("layers, not locks"):** raised by a reviewer, rejected by the author. While a journey plays, a drag on a driven control would have to take that control from the journey for the rest of the play, a takeover that must be explained, kept or dropped at the end, and shown on the slider. Locks keep playing simple; the one extra state the model has, the trial value, exists only while paused and is never saved. Locks are one README sentence, "a playing journey drives its controls; pause to tweak", and journeys are finite and usually seconds long.

## Key Decisions & Staging for Next Steps

**Decided by the author in this session:**
* the four ideas and their meanings, above;
* code builds, vippa tweaks (D53);
* a sound is a source plus modifiers, under a name, never changed by a journey;
* journeys are finite, fade in from the current values (only the incoming one owns the change), lock what they drive while playing, and end on a scene;
* idle and other repeating motion are scenes, made to move by the piece's code;
* to tweak during a journey: pause, tweak, Copy;
* a modifier shows its live push; the slider shows the value you set.
* **Where output lives (blocker 1): option (b).** The bound object (`obj[key]`) holds only the base, the values you set, so saving, Copy, Reset and check marks read it unchanged. A piece that uses sounds or journeys reads what to draw from a call such as `const v = live.frame(dt)`. vippa computes that fresh each frame from base, journey and modifiers, and never writes it back. `frame()` is opt-in: a plain panel without sounds or journeys never calls it and works as today. The README's promise becomes "your object holds what you set; what moves on top of it comes from `frame()`". Option (a) was rejected: vippa would overwrite the object every frame, collide with values the piece writes itself, and every read path (saving, Copy, Reset, check marks, `listen()`, `onChange`) would have to be redirected to a hidden store.
* **The clock (blocker 3).** `frame(dt)` is the one place time moves forward. Live, while audio plays, time follows the audio clock, so sound and picture stay in step (lip-sync for 062); before audio starts, or with no sound, it advances by `dt`. Every signal a modifier uses is worked out from that time, so the same moment gives the same numbers whether played, scrubbed or rendered.
* **Renders have their sound in the file.** A render steps `frame(1/fps)` faster than real time and mixes every sound the journey plays, at the right offsets and volumes, offline into the video's audio track. The microphone cannot be rendered; a render that uses it fails with an error that says so. `tools/render.mjs` and the creations' exports must agree on this.
* **062's states become a "Form" folder of real controls (blocker 4, option a).** Every value a state sets gets a slider: Form/round, Form/orb, Form/glow and so on. Scenes such as Idle and Thinking name only `Form/*`. The global look (Light, Background) is named by no scene, so tweaks there survive scene changes (`scenes()` already leaves unnamed paths alone). Factors stay in 062's code, which draws with, for example, exposure × Form/glow. vippa needs no new concept. Rejected: scenes over a plain object (no sliders, so nothing to tweak, check or Copy) and scene values that multiply (adds a mode to every scene value and makes check marks fuzzy, for one piece).
* **062's voice lines (blocker 5), revised.** Keyframes timed from a sound's end are dropped: a journey has a fixed length in seconds, and its sounds run from and to fixed times. 062's code builds each line's journey after loading the voice files, when their lengths are known. Kept, because they are general: `attack` on modifiers (beside `release`), and `live.signal(name)` for code that reacts to a sound in its own way (062's ribbon echo and syllable ripple use it). Rejected earlier: sounds filled in at play time. Dropped after review: sound-end timing, because an unknown journey length spreads into the play bar, `play()` and the render length, for one piece.
* **A journey's end saves nothing.** It sets the base to its last scene and checks that scene in Scenes, but it is not a user edit: nothing is saved, no callbacks fire as for an edit, and the Reset target does not move. Only the user's own clicks and drags save. Code decides which scene a piece opens on. To keep where a journey left you, click the checked scene or nudge a value.
* **A journey ends where it ended.** Every control it drove keeps its final value as an unsaved value; nothing snaps back. A scene is checked only if the result matches it (a journey whose last keyframe is plain Tide ends checked on Tide; Tide plus wind ends custom). Sound pushes fade out over their release instead of dropping in one frame. This replaces "ends on its last scene".
* **An interrupted journey ends where it is.** Starting another journey, clicking a scene, or Reset while a journey plays ends it at that moment by the end rule: its driven controls keep their current values, unsaved. Its sounds fade out over about 50 ms so nothing clicks. The incoming journey then fades in from that picture over its `enter` seconds (0 cuts); a scene click or Reset then does what was clicked. Rejected: the outgoing journey leaves nothing, so values it drove drift back to the user's during the fade.
* **062 does not shape vippa.** Liv is an odd one out; vippa is designed for the general case and 062 adapts, or keeps its own code. No new mechanism for tuning her: pick a scene (say Speaking) and play a voice line as a free sound over it, tweak live, and Copy gives the scene change. Rejected: session-edited scenes while a journey sits on a keyframe (a fifth kind of value, for one piece).
* **Code sets scenes quietly and wins over a pause.** `scenes.set(name)` makes the values the scene's, unsaved, without moving Reset (like a journey's end); for a smooth change code plays a journey. A code `play()` starts even if the user has paused a journey to try values: the trial values are dropped as on Play. `play()` waits only for its sounds to load (journeys have fixed lengths), and a piece can load them up front.
* **Free sounds.** Play and stop are actions (a toggle per sound in the panel, or code), never saved and never in a scene; a reload starts silent. A free sound loops on its own playhead until stopped, and its modifiers push while it plays. A journey takes over the sounds it names (its time decides when they play) and leaves them stopped at its end; sounds it doesn't name play on as they were. Strength starts at 1. Pause holds everything: the journey and free sounds. Trade-off: while paused, modifiers push nothing, so modifiers are tuned with the sound playing.
* **The Sounds folder is fenced.** No modifier may target a control under `Sounds/` (no feedback between sounds). Scenes and keyframes may name only `Sounds/<name>/strength` there, never a modifier's settings (a journey never changes a sound). Both are checked when defined, with an error naming the scene, keyframe or modifier. Ducking (one sound turning another down) is out for now and would be a deliberate feature later. 062's music slider stays 062's own control.
* **Saving is per control.** vippa keeps a stored map and saves only the paths the user committed with a click or drag. A scene click commits every path the scene names, even values that didn't change, so clicking the checked scene after a journey keeps where it left you. Values set by a journey, its end, or code are never saved by a later unrelated edit. Tests: "journey end → unrelated edit → reload" and "click the checked scene → reload". (Today `persist` saves the whole panel, `src/controls/state.ts:138-149`, and a scene click commits only differing values, `scenes.ts:158-159`.)
* **A paused tweak is a trial value.** While a journey is paused, dragging a control it drives writes a trial value for that control, written only by the user. The picture draws it, the slider shows it, and Copy includes it with its address ("journey 'Tide turns neon' at 12.4 s, near the keyframe at 12 s (Neon contours): Field/twist 3.2 → 5"). It is never saved; Play, seek and stop drop it. A driven slider shows the journey's value (or the trial value), greyed, through a display-only override that never touches `obj[key]`, `onChange` or saving; `listen()` and `onChange` don't fire for journey motion. README: "while paused you can try values; Copy takes them, Play drops them." Rejected: pausing hands the journey's values over as ordinary unsaved values (no new layer, but per-control saving would keep a try as a setting, and Copy loses the journey moment).
* **A modifier's target is fixed in code.** It is shown as the modifier's label ("→ Field/twist"), and its range comes from that control. The panel tweaks only follows, mode, amount, attack and release. To compare targets, code defines two named sounds ("Drums → twist", "Drums → heading"), which is a choice among options code defined (D53). Rejected: a target drop-down in the panel (rewiring in the panel, amounts that mean nothing on another control's range, and a rewiring that Copy would disguise as a value change).
* **Deleted: effects, triggers and generators, and the classic `audio()` section.** 062's knot flash becomes keyframes. The section's jobs move to sounds and journeys (playing) and each sound's readouts (meters); loading or dropping a file in the panel goes, since adding sounds is structure (D53).
* **The microphone is left out.** It is not part of this model; mic support in `audio()` goes with that section. It can come back later as a source for sounds.
* **Each sound has a strength value.** One control per sound, `Sounds/<name>/strength`, from 0 to 1, scales both its volume and all its modifiers. Scenes can set it and journeys can fade it with ordinary keyframes. It replaces the mute toggle (strength 0), the per-sound fade in journeys, and 062's music slider. Named variants ("Drums soft", "Drums hard") remain for mappings that really differ. Trade-off accepted: volume and reaction move together; a sound with its modifiers off, or with its volume set to 0 in code, covers the rare split.

**Carried into the design document as proposals** (technical detail rather than concept; the author settled every concept question above):

1. **`frame()` order, the follower algorithm and API signatures** (the order below), and Copy grouped by destination (custom over a scene, a sound's modifier, a journey at a time).
2. **The render contract.** A panel without DOM for renders, `live.ready()` before the frame loop, stepping `at(i/fps)`, an offline mix with `live.mix()` muxed as AAC (or Opus), the length coming from the page, and seeded generated sounds so live and render onsets match.

**Proposed order inside `frame()`:** advance time (journey time from the audio clock while playing, else `dt`; never the audio clock in a render; one playhead per free sound) → detect the end → each control's value before modifiers (trial, else the fade-in, else the journey's value, else the base) → each sound's strength (never pushed) → signals as functions of time with attack and release → push = strength × amount × envelope → combine per control (all *times* multiply, then all *add* sum, then each *to* in order) and clamp once to the control's range → set volumes from strength as ramps → return a reused object and the list of changed values.

**Staging,** in an order the reviewers agree on:
1. Record the decisions above.
2. Separate base and output, and lock per control, in vippa's core. Test saving, Copy, Reset and check marks under a push, in all three browsers. Smoke-test 001-virrvarr, which uses vippa from the local checkout.
3. Sounds without journeys, tried in the flow-field example. This covers the custom scene with sound, several drums, and modifiers showing their push.
4. Journeys without a panel, with the fade-in, the end rule, `cut`, the changed-values list, and identical values when a render steps twice.
5. The journey panel, with locked controls, Copy while paused, and an end-to-end test.
6. Sounds inside journeys: seek, pause, audio not yet started, and renders.
7. Move the flow-field example over and remove the silent WAV and the prototype glue.
8. Delete the old APIs, update the README and decisions, and release 0.6.0. 062 pins `^0.5.0`, so it is unaffected until it moves over.
9. Move 062 over, checking that a fixed-seed render gives the same frames before and after.
