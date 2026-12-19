# States: named sequences, switched by name

> Superseded by [live.md](live.md) (0.6.0): `vippa/sequence`, `states()`, `audio()` and `playlist()` are gone.

A sequence plays one timeline. An interface for an AI agent moves between states: idle, waking, listening, thinking, working, speaking, error. Each state is a timeline of its own: some loop for as long as the state lasts (idle, thinking), some play once and hand over (waking goes to listening, an error goes back to idle). The app switches state when something happens; the look moves smoothly from wherever it is into the new state.

## Shape

```ts
import { fromObject, stateButtons, states } from 'vippa/sequence';

const agent = states(fromObject(look), {
  idle:     { seconds: 6,   loop: true, keyframes: [...] },
  wake:     { seconds: 1.2, next: 'listening', keyframes: [...] },
  thinking: { seconds: 2.5, loop: true, keyframes: [...] },
  error:    { seconds: 1.5, next: 'idle', keyframes: [...] },
}, { fade: 0.6 });

stateButtons(p, agent);          // a section with a button per state
agent.go('thinking');            // from code
function frame(now) { agent.update(now / 1000); ... }
```

- **A state** is a `SequenceDef` (keyframes, effects, triggers, scenes) plus `loop` (repeat while the state lasts) or `next` (the state to go to when it ends; without either it holds its last frame).
- **`update(now)`** writes the values for the wall-clock time `now`, in seconds, like `apply` does for a sequence. The app's frame loop calls it, so the states follow the app's clock and a render can step it.
- **`enter`** on a state sets how fast a switch into it fades, so a sharp state (an error, waking) can arrive quickly while calm ones drift in.
- **`go(name)`** switches state. The switch starts at the next `update`: from the values shown then, each number fades into the new state over `fade` seconds (default 0.6, smoothstep); other values and keys in `cut` switch halfway. A state switched to while a fade runs fades from wherever the values are, so nothing snaps.
- **Keys** that a state doesn't name go back to their rest values (the values when the states first engaged), so each state is complete on its own.
- **Triggers and effects** work as in a sequence, on the state's own time: a state's triggers at 0 fire on entering it, and a looping state's fire on every pass.
- **One engagement:** the first `update` engages the binding once for all states (Reset stops them, `restore()` puts the rest values back). Bound to a panel, an always-running state machine keeps `persist` from saving; binding it to an object of its own (`fromObject`) and combining that with the panel's settings in the app keeps the panel free.
- **`stateButtons(panel, states)`** adds a section with a button per state, the current one pressed; clicking one calls `go`.

## Decisions

- One player per state, each engaging on its own, would make every switch a restore and a re-engage, with rest values taken mid-fade. One machine with one set of rest values avoids that.
- The fade starts at the next `update` rather than at the `go` call, so `go` can be called from anywhere (an event handler, a button) and the fade still lines up with the frames.
