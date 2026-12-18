import { describe, expect, test, vi } from 'vitest';
import { actions, number } from '../src/index.ts';
import { fromPanel, type Report, type SequenceDef, sequence, transport } from '../src/sequence.ts';
import { frames, makePanel, q } from './helpers.ts';

function setup(seconds = 2, loop?: boolean) {
  const p = makePanel();
  const obj = { v: 0, g: 0 };
  number(p, obj, 'v', { min: 0, max: 1 });
  const fired: number[] = [];
  const def: SequenceDef = {
    seconds,
    keyframes: [{ at: seconds, fade: seconds, values: { v: 1 } }],
    effects: [
      { at: 0, length: seconds, strength: 1, values: () => ({ g: 1 }) },
      { at: 0, run: ({ t }) => void fired.push(t) },
    ],
  };
  const player = sequence(fromPanel(p, obj), def);
  const reports: [Report, number][] = [];
  const tr = transport(p, player, { loop, onFrame: (r, t) => void reports.push([r, t]) });
  const button = q<HTMLButtonElement>(tr.element, '.rg-transport>button');
  const range = q<HTMLInputElement>(tr.element, 'input[type=range]');
  const boxes = [...tr.element.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
  return { p, obj, player, tr, reports, fired, button, range, boxes };
}

const toggle = (box: HTMLInputElement | undefined): void => {
  if (!box) throw new Error('no checkbox');
  box.checked = !box.checked;
  box.dispatchEvent(new Event('change', { bubbles: true }));
};

describe('transport (G8)', () => {
  test('renders its section and row, with its style adopted', () => {
    const { p, tr, button, range, boxes } = setup();
    expect(tr.element.tagName).toBe('DETAILS');
    expect(q(tr.element, 'summary').textContent).toBe('Sequence');
    expect(button.textContent).toBe('Play');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(range.max).toBe('2');
    expect(Number(range.step)).toBeCloseTo(1 / 60, 12);
    expect(q(tr.element, '.rg-transport>output').textContent).toBe('0.0 / 2.0 s');
    expect(boxes.map((b) => [b.parentElement?.textContent, b.checked])).toEqual([
      ['Loop', true],
      ['Effects while paused', false],
    ]);
    const css = p.root.adoptedStyleSheets.flatMap((s) => [...s.cssRules].map((r) => r.cssText));
    expect(css.some((rule) => rule.includes('.rg-transport'))).toBe(true);
    expect(tr.playing).toBe(false);
  });

  test('Play advances the time over frames, and the bound value follows', async () => {
    const { obj, tr, button, reports, fired, player } = setup();
    button.click();
    expect(tr.playing).toBe(true);
    expect(player.engaged).toBe(true);
    expect(button.textContent).toBe('Pause');
    expect(fired).toEqual([0]);
    await frames(6);
    expect(tr.time).toBeGreaterThan(0);
    expect(obj.v).toBeGreaterThan(0);
    expect(obj.g).toBe(1);
    expect(reports.length).toBeGreaterThan(2);
    expect(reports[0]?.[0].started.length).toBe(1);
    tr.pause();
  });

  test('Pause stops the time and mutes the effects; the toggle shows them', async () => {
    const { obj, tr, button, boxes } = setup();
    tr.play();
    await frames(3);
    button.click();
    expect(tr.playing).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    const t = tr.time;
    await frames(3);
    expect(tr.time).toBe(t);
    expect(obj.g).toBe(0);
    toggle(boxes[1]);
    expect(obj.g).toBe(1);
    toggle(boxes[1]);
    expect(obj.g).toBe(0);
  });

  test('scrubbing and seek() pause and seek', async () => {
    const { obj, tr, range, reports } = setup();
    tr.play();
    await frames(2);
    range.value = '1';
    range.dispatchEvent(new Event('input', { bubbles: true }));
    expect(tr.playing).toBe(false);
    expect(tr.time).toBe(1);
    expect(obj.v).toBeCloseTo(0.5, 12);
    expect(reports.at(-1)?.[0].seek).toBe(true);
    tr.play();
    await frames(2);
    tr.seek(5);
    expect(tr.playing).toBe(false);
    expect(tr.time).toBe(2);
    expect(obj.v).toBe(1);
    expect(q(tr.element, '.rg-transport>output').textContent).toBe('2.0 / 2.0 s');
  });

  test('with loop on, the time wraps below seconds and what is at 0 fires again', async () => {
    const apply = vi.fn();
    const { tr, reports, fired, player } = setup(0.1);
    const original = player.apply.bind(player);
    player.apply = (t, options) => {
      apply(t, options);
      return original(t, options);
    };
    tr.play();
    await vi.waitFor(() => expect(fired.length).toBeGreaterThan(1), { timeout: 3000 });
    tr.pause();
    expect(reports.every(([, t]) => t < 0.1)).toBe(true);
    expect(apply).toHaveBeenCalledWith(expect.any(Number), { wrap: true });
  });

  test('with loop off, playback stops at the end, and Play there starts over', async () => {
    const { tr, fired, boxes, obj } = setup(0.1);
    toggle(boxes[0]);
    tr.play();
    await vi.waitFor(() => expect(tr.playing).toBe(false), { timeout: 3000 });
    expect(tr.time).toBe(0.1);
    expect(obj.v).toBe(1);
    expect(fired).toEqual([0]);
    tr.play();
    expect(tr.time).toBeLessThan(0.1);
    expect(fired.length).toBe(2);
    tr.pause();
  });

  test('the loop option sets the checkbox', () => {
    const { boxes } = setup(2, false);
    expect(boxes[0]?.checked).toBe(false);
  });

  test('Reset while playing pauses, restores, and sends the restore report to onFrame', async () => {
    const { p, obj, tr, reports, player } = setup();
    actions(p);
    tr.play();
    await frames(3);
    const resetAll = q<HTMLButtonElement>(p.root, '.rg-panel>summary>[title="Reset all"]');
    expect(resetAll.disabled).toBe(false);
    const t = tr.time;
    resetAll.click();
    expect(tr.playing).toBe(false);
    expect(tr.time).toBe(t);
    expect(player.engaged).toBe(false);
    expect(obj).toEqual({ v: 0, g: 0 });
    expect(reports.at(-1)?.[0]).toEqual({ changed: [], started: [], active: [], seek: true });
    await frames(2);
    expect(tr.time).toBe(t);
    expect(resetAll.disabled).toBe(true);
  });

  test('dispose() stops the loop, restores, and removes the section', async () => {
    const { obj, tr, player } = setup();
    tr.play();
    await frames(3);
    tr.dispose();
    expect(tr.playing).toBe(false);
    expect(player.engaged).toBe(false);
    expect(obj).toEqual({ v: 0, g: 0 });
    expect(tr.element.isConnected).toBe(false);
    expect(() => tr.dispose()).not.toThrow();
  });

  test('disposing the panel disposes the transport and restores', async () => {
    const { p, obj, tr, player } = setup();
    tr.play();
    await frames(2);
    p.dispose();
    expect(tr.playing).toBe(false);
    expect(player.engaged).toBe(false);
    expect(obj).toEqual({ v: 0, g: 0 });
  });
});

describe('transport with several sequences', () => {
  function several() {
    const p = makePanel();
    const obj = { v: 0, w: 0 };
    number(p, obj, 'v', { min: 0, max: 10 });
    number(p, obj, 'w', { min: 0, max: 10 });
    const bind = fromPanel(p, obj);
    const one = sequence(bind, { seconds: 2, keyframes: [{ at: 0, values: { v: 5 } }] });
    const two = sequence(bind, { seconds: 4, keyframes: [{ at: 0, values: { w: 7 } }] });
    const tr = transport(p, { One: one, Two: two });
    const choice = q<HTMLSelectElement>(tr.element, 'select[aria-label=Sequence]');
    const range = q<HTMLInputElement>(tr.element, 'input[type=range]');
    return { p, obj, one, two, tr, choice, range };
  }

  test('a drop-down lists them; the first plays', () => {
    const { tr, choice, range } = several();
    expect([...choice.options].map((o) => o.text)).toEqual(['One', 'Two']);
    expect(tr.name).toBe('One');
    expect(range.max).toBe('2');
  });

  test('switching stops, restores the one before, and starts the next at 0', () => {
    const { obj, one, two, tr, choice, range } = several();
    tr.seek(1);
    expect(obj.v).toBe(5);
    expect(one.engaged).toBe(true);
    choice.value = 'Two';
    choice.dispatchEvent(new Event('change'));
    expect(tr.name).toBe('Two');
    expect(one.engaged).toBe(false);
    expect(obj.v).toBe(0);
    expect(tr.time).toBe(0);
    expect(range.max).toBe('4');
    tr.seek(2);
    expect(obj.w).toBe(7);
    expect(two.engaged).toBe(true);
    tr.select('One');
    expect(obj.w).toBe(0);
    expect(choice.value).toBe('One');
    expect(() => tr.select('Three')).toThrow('no sequence');
  });

  test('one sequence, by name or not, shows no drop-down', () => {
    const p = makePanel();
    const obj = { v: 0 };
    number(p, obj, 'v', { min: 0, max: 1 });
    const only = sequence(fromPanel(p, obj), {
      seconds: 1,
      keyframes: [{ at: 0, values: { v: 1 } }],
    });
    const tr = transport(p, { Only: only });
    expect(tr.element.querySelector('select')).toBeNull();
    expect(tr.name).toBe('Only');
  });
});
