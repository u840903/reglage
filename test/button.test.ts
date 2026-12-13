import { afterEach, describe, expect, test, vi } from 'vitest';
import { button } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('button', () => {
  test('calls the function with this === obj', () => {
    const p = makePanel();
    let self: unknown;
    const obj = {
      go() {
        self = this;
      },
    };
    const b = button(p, obj, 'go', { label: 'Go!' });
    const el = q<HTMLButtonElement>(b.element, 'button');
    expect(el.textContent).toBe('Go!');
    expect(b.element.querySelector('label')).toBeNull();
    el.click();
    expect(self).toBe(obj);
  });

  test('an async function disables the button until it settles', async () => {
    const p = makePanel();
    let finish: () => void = () => {};
    const obj = {
      calls: 0,
      run() {
        obj.calls += 1;
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      },
    };
    const el = q<HTMLButtonElement>(button(p, obj, 'run').element, 'button');
    el.click();
    expect(el.disabled).toBe(true);
    el.click();
    expect(obj.calls).toBe(1);
    finish();
    await Promise.resolve();
    await Promise.resolve();
    expect(el.disabled).toBe(false);
  });

  test('a throw is reported with console.error, and the next click still works', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = makePanel();
    let calls = 0;
    const obj = {
      boom() {
        calls += 1;
        if (calls === 1) throw new Error('kaput');
      },
    };
    const el = q<HTMLButtonElement>(button(p, obj, 'boom').element, 'button');
    el.click();
    expect(errors).toHaveBeenCalledTimes(1);
    expect(errors.mock.calls[0]?.[0]).toBe('[vippa]');
    el.click();
    expect(calls).toBe(2);
    expect(errors).toHaveBeenCalledTimes(1);
  });

  test('a rejection is reported and re-enables the button', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const p = makePanel();
    const obj = { fail: () => Promise.reject(new Error('nope')) };
    const el = q<HTMLButtonElement>(button(p, obj, 'fail').element, 'button');
    el.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(errors).toHaveBeenCalledWith('[vippa]', expect.any(Error));
    expect(el.disabled).toBe(false);
  });

  test('disable(true) disables and dispose removes the row', () => {
    const p = makePanel();
    const b = button(p, { f() {} }, 'f');
    b.disable();
    expect(q<HTMLButtonElement>(b.element, 'button').disabled).toBe(true);
    b.disable(false);
    expect(q<HTMLButtonElement>(b.element, 'button').disabled).toBe(false);
    b.dispose();
    expect(b.element.isConnected).toBe(false);
    b.dispose();
  });

  test('shortcut shows the key and clicks the button, except while typing', () => {
    const p = makePanel();
    const obj = { go: vi.fn() };
    const b = button(p, obj, 'go', { label: 'Go', shortcut: 'g' });
    expect(q(b.element, 'kbd').textContent).toBe('G');
    const press = (target: EventTarget, init: KeyboardEventInit = {}): void => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true, ...init }));
    };
    press(document.body);
    expect(obj.go).toHaveBeenCalledTimes(1);
    const field = document.createElement('input');
    document.body.append(field);
    press(field);
    press(document.body, { metaKey: true });
    press(document.body, { repeat: true });
    expect(obj.go).toHaveBeenCalledTimes(1);
    b.disable();
    press(document.body);
    expect(obj.go).toHaveBeenCalledTimes(1);
    field.remove();
    b.dispose();
    press(document.body);
    expect(obj.go).toHaveBeenCalledTimes(1);
  });

  test('shortcut works while a panel control has focus, but not in a field inside another shadow root', () => {
    const p = makePanel();
    const obj = { go: vi.fn() };
    const b = button(p, obj, 'go', { shortcut: 'g' });
    const key = { key: 'g', bubbles: true, composed: true };
    // The panel stops keys from its focused controls; the shortcut must still see them.
    q<HTMLButtonElement>(b.element, 'button').dispatchEvent(new KeyboardEvent('keydown', key));
    expect(obj.go).toHaveBeenCalledTimes(1);
    const other = document.createElement('div');
    const field = document.createElement('input');
    other.attachShadow({ mode: 'open' }).append(field);
    document.body.append(other);
    field.dispatchEvent(new KeyboardEvent('keydown', key));
    expect(obj.go).toHaveBeenCalledTimes(1);
    other.remove();
  });
});
