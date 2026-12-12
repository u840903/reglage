import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { userEvent } from 'vitest/browser';
import { isFromPanel, number, text } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

let keys: string[] = [];
const record = (e: KeyboardEvent): void => {
  keys.push(e.key);
};

beforeEach(() => {
  keys = [];
  window.addEventListener('keydown', record);
});
afterEach(() => {
  window.removeEventListener('keydown', record);
});

function pageInput(): HTMLInputElement {
  const el = document.createElement('input');
  el.dataset.testNode = '';
  document.body.append(el);
  return el;
}

describe('key isolation', () => {
  test('typing wasd into a text control reaches no page listener', async () => {
    const p = makePanel();
    const obj = { s: '' };
    const field = q<HTMLInputElement>(text(p, obj, 's').element, 'input');
    field.focus();
    await userEvent.keyboard('wasd');
    expect(keys).toEqual([]);
    expect(field.value).toBe('wasd');
    expect(obj.s).toBe('wasd');
  });

  test('ArrowRight on a focused slider moves it by one step and reaches no page listener', async () => {
    const p = makePanel();
    const obj = { v: 1 };
    const c = number(p, obj, 'v', { min: 0, max: 5 });
    q<HTMLInputElement>(c.element, 'input[type=range]').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(keys).toEqual([]);
    expect(obj.v).toBe(1.05);
  });

  test('Escape still reaches the page', async () => {
    const p = makePanel();
    q<HTMLInputElement>(text(p, { s: '' }, 's').element, 'input').focus();
    await userEvent.keyboard('{Escape}');
    expect(keys).toEqual(['Escape']);
  });

  test('W reaches the page once focus moves to a page input', async () => {
    const p = makePanel();
    q<HTMLInputElement>(text(p, { s: '' }, 's').element, 'input').focus();
    await userEvent.keyboard('w');
    expect(keys).toEqual([]);
    pageInput().focus();
    await userEvent.keyboard('w');
    expect(keys).toEqual(['w']);
  });

  test('isFromPanel is true for panel events in a capture-phase listener and false for page events', async () => {
    const seen: boolean[] = [];
    const capture = (e: KeyboardEvent): void => {
      seen.push(isFromPanel(e));
    };
    window.addEventListener('keydown', capture, true);
    try {
      const p = makePanel();
      q<HTMLInputElement>(text(p, { s: '' }, 's').element, 'input').focus();
      await userEvent.keyboard('x');
      pageInput().focus();
      await userEvent.keyboard('y');
    } finally {
      window.removeEventListener('keydown', capture, true);
    }
    expect(seen).toEqual([true, false]);
  });
});
