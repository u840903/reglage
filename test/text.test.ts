import { describe, expect, test, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { text } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

describe('text', () => {
  test('input fires onChange', async () => {
    const p = makePanel();
    const obj = { s: '' };
    const c = text(p, obj, 's');
    const onChange = vi.fn();
    c.onChange(onChange);
    q<HTMLInputElement>(c.element, 'input').focus();
    await userEvent.keyboard('hi');
    expect(obj.s).toBe('hi');
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith('hi');
  });

  test('Enter then blur fires onFinishChange exactly once', async () => {
    const p = makePanel();
    const obj = { s: 'a' };
    const c = text(p, obj, 's');
    const onFinish = vi.fn();
    c.onFinishChange(onFinish);
    const field = q<HTMLInputElement>(c.element, 'input');
    field.focus();
    field.select();
    await userEvent.keyboard('done{Enter}');
    field.blur();
    expect(obj.s).toBe('done');
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish).toHaveBeenCalledWith('done');
    expect(p.root.activeElement).toBeNull();
  });

  test('multiline renders a textarea', async () => {
    const p = makePanel();
    const obj = { s: 'x' };
    const c = text(p, obj, 's', { multiline: true });
    const area = q<HTMLTextAreaElement>(c.element, 'textarea');
    expect(area.value).toBe('x');
    area.focus();
    area.setSelectionRange(1, 1);
    await userEvent.keyboard('{Enter}y');
    expect(obj.s).toBe('x\ny');
  });
});
