import { describe, expect, test } from 'vitest';
import { number, text } from '../src/index.ts';
import { makePanel, q } from './helpers.ts';

describe('panel', () => {
  test('creates a host with an open shadow root and the base sheet adopted', () => {
    const p = makePanel();
    expect(p.host.hasAttribute('data-vippa')).toBe(true);
    expect(p.host.shadowRoot).toBe(p.root);
    expect(p.root.mode).toBe('open');
    expect(p.root.adoptedStyleSheets.length).toBeGreaterThanOrEqual(1);
    expect(q(p.root, 'details.rg-panel summary').textContent).toBe('Controls');
    expect(document.body.contains(p.host)).toBe(true);
  });

  test('is fixed top-right by default and static inside a container', () => {
    const fixed = makePanel();
    expect(getComputedStyle(fixed.host).position).toBe('fixed');
    // The panel itself sits 16px from the top and right; the host's padding holds the scrollbar.
    const rect = fixed.root.querySelector('.rg-panel')?.getBoundingClientRect();
    expect(rect?.top).toBe(16);
    expect(document.documentElement.clientWidth - (rect?.right ?? 0)).toBe(16);

    const box = document.createElement('div');
    document.body.append(box);
    const inside = makePanel({ container: box, title: 'Inner' });
    expect(inside.host.parentElement).toBe(box);
    expect(getComputedStyle(inside.host).position).toBe('static');
    expect(inside.host.style.position).toBe('');
  });

  test('two panels coexist with their own roots', () => {
    const a = makePanel({ title: 'A' });
    const b = makePanel({ title: 'B' });
    number(a, { x: 1 }, 'x');
    number(b, { y: 2 }, 'y');
    expect(a.root).not.toBe(b.root);
    expect(q(a.root, 'label').textContent).toBe('x');
    expect(q(b.root, 'label').textContent).toBe('y');
    expect(q<HTMLLabelElement>(a.root, 'label').htmlFor).toBe('rg-1');
    expect(q<HTMLLabelElement>(b.root, 'label').htmlFor).toBe('rg-1');
  });

  test('dispose removes the host, and a second call does nothing', () => {
    const p = makePanel();
    p.dispose();
    expect(p.host.isConnected).toBe(false);
    expect(() => p.dispose()).not.toThrow();
  });

  test('open(false) collapses and open() expands the panel', () => {
    const p = makePanel({ open: false });
    const details = q<HTMLDetailsElement>(p.root, 'details.rg-panel');
    expect(details.open).toBe(false);
    p.open();
    expect(details.open).toBe(true);
    p.open(false);
    expect(details.open).toBe(false);
  });

  test('page CSS does not restyle the panel', () => {
    const style = document.createElement('style');
    style.dataset.testNode = '';
    style.textContent =
      'div { color: rgb(255, 0, 0) !important; font-size: 40px !important; width: 10px !important } * { font-family: serif !important }';
    document.head.append(style);
    try {
      const p = makePanel();
      text(p, { s: 'hi' }, 's');
      const label = q(p.root, '.rg-row label');
      const cs = getComputedStyle(label);
      expect(cs.fontSize).toBe('11.5px');
      expect(cs.color).not.toBe('rgb(255, 0, 0)');
      expect(cs.fontFamily).not.toBe('serif');
      expect(q(p.root, '.rg-panel').getBoundingClientRect().width).toBe(260);
    } finally {
      style.remove();
    }
  });

  test('--vippa-fg on the host sets the label color', () => {
    const p = makePanel();
    text(p, { s: 'hi' }, 's');
    p.host.style.setProperty('--vippa-fg', 'rgb(0, 128, 0)');
    p.host.style.setProperty('--vippa-muted', 'var(--vippa-fg)');
    expect(getComputedStyle(q(p.root, '.rg-row label')).color).toBe('rgb(0, 128, 0)');
  });

  test('width option sets --vippa-width', () => {
    const p = makePanel({ width: 300 });
    expect(q(p.root, '.rg-panel').getBoundingClientRect().width).toBe(300);
  });

  test('labelWidth sets the label column, as px or a CSS length', () => {
    const px = makePanel({ labelWidth: 120 });
    const pct = makePanel({ labelWidth: '50%' });
    text(px, { s: '' }, 's');
    text(pct, { s: '' }, 's');
    expect(q(px.root, '.rg-row label').getBoundingClientRect().width).toBe(120);
    expect(px.host.style.getPropertyValue('--vippa-label-width')).toBe('120px');
    expect(pct.host.style.getPropertyValue('--vippa-label-width')).toBe('50%');
  });

  test('labels show their full text on hover', () => {
    const p = makePanel();
    const long = 'emitter particle lifetime minimum';
    text(p, { s: '' }, 's', { label: long });
    expect(q(p.root, '.rg-row label').title).toBe(long);
  });
});
