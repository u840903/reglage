import { describe, expect, test, vi } from 'vitest';
import { checkbox } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

describe('checkbox', () => {
  test('a click commits as final', () => {
    const p = makePanel();
    const obj = { on: true };
    const c = checkbox(p, obj, 'on');
    const onChange = vi.fn();
    const onFinish = vi.fn();
    c.onChange(onChange);
    c.onFinishChange(onFinish);
    const box = q<HTMLInputElement>(c.element, 'input');
    expect(box.checked).toBe(true);
    box.click();
    expect(obj.on).toBe(false);
    expect(onChange).toHaveBeenCalledWith(false);
    expect(onFinish).toHaveBeenCalledWith(false);
    box.click();
    expect(obj.on).toBe(true);
    expect(onFinish).toHaveBeenCalledTimes(2);
  });
});
