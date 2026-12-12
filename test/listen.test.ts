import { describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { isLoopRunning } from '../src/core/listen.ts';
import { checkbox, folder, number, text } from '../src/index.ts';
import { frames, makePanel, nextFrame, q } from './helpers.ts';

describe('listen', () => {
  test('a value changed outside the panel appears after one animation frame', async () => {
    const p = makePanel();
    const obj = { t: 0 };
    const c = number(p, obj, 't').listen();
    const box = q<HTMLInputElement>(c.element, 'input');
    obj.t = 5;
    await nextFrame();
    expect(box.value).toBe('5');
    obj.t = 6;
    await nextFrame();
    expect(box.value).toBe('6');
  });

  test('a focused text field with typed text is not overwritten', async () => {
    const p = makePanel();
    const obj = { s: 'a' };
    const c = text(p, obj, 's').listen();
    const field = q<HTMLInputElement>(c.element, 'input');
    field.focus();
    field.select();
    await userEvent.keyboard('typed');
    obj.s = 'outside';
    await frames(3);
    expect(field.value).toBe('typed');
    field.blur();
    obj.s = 'later';
    await frames(2);
    expect(field.value).toBe('later');
  });

  test('a focused checkbox still updates', async () => {
    const p = makePanel();
    const obj = { b: true };
    const c = checkbox(p, obj, 'b').listen();
    const box = q<HTMLInputElement>(c.element, 'input');
    box.focus();
    expect(p.root.activeElement).toBe(box);
    obj.b = false;
    await frames(2);
    expect(box.checked).toBe(false);
  });

  test('a control in a collapsed folder is not updated', async () => {
    const p = makePanel();
    const f = folder(p, 'F');
    const obj = { v: 1 };
    const c = number(f, obj, 'v').listen();
    const box = q<HTMLInputElement>(c.element, 'input');
    f.open(false);
    obj.v = 2;
    await frames(3);
    expect(box.value).toBe('1');
    f.open(true);
    await frames(2);
    expect(box.value).toBe('2');
  });

  test('the loop stops after the last listened control is disposed or unlistened', async () => {
    const p = makePanel();
    const a = number(p, { v: 1 }, 'v').listen();
    const b = number(p, { w: 1 }, 'w').listen();
    expect(isLoopRunning()).toBe(true);
    a.dispose();
    expect(isLoopRunning()).toBe(true);
    b.listen(false);
    expect(isLoopRunning()).toBe(false);
    b.listen();
    await nextFrame();
    expect(isLoopRunning()).toBe(true);
    p.dispose();
    expect(isLoopRunning()).toBe(false);
  });

  test('refresh shows outside changes without firing callbacks', () => {
    const p = makePanel();
    const obj = { v: 1 };
    const c = number(p, obj, 'v');
    let calls = 0;
    c.onChange(() => calls++);
    obj.v = 3;
    c.refresh();
    expect(q<HTMLInputElement>(c.element, 'input').value).toBe('3');
    expect(calls).toBe(0);
  });
});
