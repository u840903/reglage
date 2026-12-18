import { describe, expect, test, vi } from 'vitest';
import { actions, number } from '../src/index.ts';
import { fromObject, fromPanel, stateButtons, states } from '../src/sequence.ts';
import { makePanel, q } from './helpers.ts';

// idle swings a from 0 to 1 and back over 2 s; busy holds a at 5 and b at 2; ping holds a at 9
// for 1 s, then goes to idle
function setup(look = { a: 0, b: 0 }) {
  const ran: string[] = [];
  const agent = states(
    fromObject(look),
    {
      idle: {
        seconds: 2,
        loop: true,
        keyframes: [
          { at: 0, values: { a: 0 } },
          { at: 1, fade: 1, values: { a: 1 } },
          { at: 2, fade: 1, values: { a: 0 } },
        ],
        effects: [{ at: 0, run: ({ t }) => void ran.push(`idle@${t.toFixed(2)}`) }],
      },
      busy: { seconds: 1, loop: true, keyframes: [{ at: 0, values: { a: 5, b: 2 } }] },
      ping: { seconds: 1, next: 'idle', keyframes: [{ at: 0, values: { a: 9 } }] },
    },
    { fade: 0.5 },
  );
  return { look, agent, ran };
}

describe('states', () => {
  test('starts in the first state and loops it on the wall clock', () => {
    const { look, agent, ran } = setup();
    expect(agent.current).toBe('idle');
    agent.update(10);
    expect(look.a).toBeCloseTo(0, 6);
    agent.update(11);
    expect(look.a).toBeCloseTo(1, 6);
    agent.update(12.5); // 2.5 s in: wrapped to 0.5 s
    expect(look.a).toBeCloseTo(0.5, 6);
    expect(ran).toEqual(['idle@0.00', 'idle@0.50']); // on entering, and again on the next pass
  });

  test('go() fades from the values shown into the new state', () => {
    const { look, agent } = setup();
    agent.update(0);
    agent.update(1); // a = 1
    agent.go('busy');
    expect(agent.current).toBe('busy');
    agent.update(2); // the fade starts here, from a = 1, b = 0
    expect(look.a).toBeCloseTo(1, 6);
    agent.update(2.25); // halfway: smoothstep(0.5) = 0.5
    expect(look.a).toBeCloseTo(3, 6);
    expect(look.b).toBeCloseTo(1, 6);
    agent.update(2.5);
    expect(look).toEqual({ a: 5, b: 2 });
  });

  test("a state's enter sets how fast a switch into it fades", () => {
    const look = { a: 0 };
    const agent = states(fromObject(look), {
      calm: { seconds: 1, loop: true, keyframes: [{ at: 0, values: { a: 0 } }] },
      sharp: { seconds: 1, loop: true, enter: 0.1, keyframes: [{ at: 0, values: { a: 10 } }] },
    });
    agent.update(0);
    agent.go('sharp');
    agent.update(1);
    agent.update(1.1);
    expect(look.a).toBe(10); // done in 0.1 s, not the default 0.6
    agent.go('calm');
    agent.update(2);
    agent.update(2.3);
    expect(look.a).toBeCloseTo(5, 6); // halfway through the default 0.6 s
  });

  test('go with at starts the state part-way, without firing what came before', () => {
    const look = { a: 0 };
    const ran: string[] = [];
    const agent = states(fromObject(look), {
      calm: { seconds: 1, loop: true, keyframes: [{ at: 0, values: { a: 0 } }] },
      ramp: {
        seconds: 2,
        next: 'calm',
        keyframes: [
          { at: 0, values: { a: 0 } },
          { at: 2, fade: 2, values: { a: 10 } },
        ],
        effects: [{ at: 0.5, run: () => void ran.push('early') }],
      },
    });
    agent.update(0);
    agent.go('ramp', { fade: 0, at: 1.5 });
    agent.update(5);
    expect(look.a).toBeGreaterThan(5); // 1.5 s into a 2 s ramp from 0 to 10
    expect(ran).toEqual([]);
    agent.update(5.6); // past its end: it has handed over
    expect(agent.current).toBe('calm');
  });

  test('switching during a fade fades on from where the values are', () => {
    const { look, agent } = setup();
    agent.update(0);
    agent.go('busy');
    agent.update(1);
    agent.update(1.25); // a = 2.5 (from 0 toward 5)
    agent.go('idle');
    agent.update(1.25);
    expect(look.a).toBeCloseTo(2.5, 6);
    agent.update(1.75);
    expect(look.a).toBeCloseTo(0.5, 6); // idle at 0.5 s
  });

  test('a one-shot state hands over to its next when it ends', () => {
    const { look, agent } = setup();
    const seen: string[] = [];
    agent.onChange((name, previous) => seen.push(`${previous}>${name}`));
    agent.update(0);
    agent.go('ping', { fade: 0 });
    agent.update(1);
    expect(look.a).toBe(9);
    agent.update(1.9);
    expect(agent.current).toBe('ping');
    agent.update(2.2); // ended at 2: idle since then, fading from a = 9
    expect(agent.current).toBe('idle');
    expect(seen).toEqual(['idle>ping', 'ping>idle']);
    expect(look.a).toBeLessThan(9);
    agent.update(3);
    expect(look.a).toBeCloseTo(1, 6); // idle at 1 s
  });

  test('a key a state does not name goes back to its rest value', () => {
    const { look, agent } = setup({ a: 0, b: 7 });
    agent.update(0);
    expect(look.b).toBe(7); // idle doesn't name b
    agent.go('busy', { fade: 0 });
    agent.update(1);
    expect(look.b).toBe(2);
    agent.go('idle', { fade: 0 });
    agent.update(2);
    expect(look.b).toBe(7);
  });

  test('restore puts back the values from before, and the next update engages again', () => {
    const { look, agent } = setup({ a: 3, b: 4 });
    agent.update(0);
    agent.go('busy', { fade: 0 });
    agent.update(1);
    expect(agent.engaged).toBe(true);
    agent.restore();
    expect(look).toEqual({ a: 3, b: 4 });
    expect(agent.engaged).toBe(false);
    agent.update(2);
    expect(look).toEqual({ a: 5, b: 2 });
  });

  test('a next that is not a state, or an unknown go, throws', () => {
    expect(() =>
      states(fromObject({ a: 0 }), {
        // @ts-expect-error: "two" isn't a state
        one: { seconds: 1, next: 'two', keyframes: [{ at: 0, values: { a: 1 } }] },
      }),
    ).toThrow("isn't a state");
    const { agent } = setup();
    expect(() => agent.go('nope' as 'idle')).toThrow('no state');
  });

  test('bound to a panel, Reset stops the states', () => {
    const p = makePanel();
    const look = { a: 0, b: 0 };
    number(p, look, 'a', { min: 0, max: 10 });
    const agent = states(fromPanel(p, look), {
      busy: { seconds: 1, loop: true, keyframes: [{ at: 0, values: { a: 5 } }] },
    });
    actions(p);
    agent.update(0);
    expect(look.a).toBe(5);
    q<HTMLButtonElement>(p.root, '.rg-panel>summary>[title="Reset all"]').click();
    expect(agent.engaged).toBe(false);
    expect(look.a).toBe(0);
  });
});

describe('stateButtons', () => {
  test('a button per state, the current one pressed; a click switches', () => {
    const p = makePanel();
    const { agent } = setup();
    const section = stateButtons(p, agent);
    expect(q(section.element, 'summary').textContent).toBe('States');
    const buttons = [...section.element.querySelectorAll<HTMLButtonElement>('.rg-states>button')];
    expect(buttons.map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['idle', 'true'],
      ['busy', 'false'],
      ['ping', 'false'],
    ]);
    buttons[1]?.click();
    expect(agent.current).toBe('busy');
    expect(buttons.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    const css = p.root.adoptedStyleSheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText));
    expect(css.some((rule) => rule.includes('.rg-states'))).toBe(true);
    const seen = vi.fn();
    agent.onChange(seen);
    section.dispose();
    expect(p.root.querySelector('.rg-states')).toBeNull();
    agent.go('idle');
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
