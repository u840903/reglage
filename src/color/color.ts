import { createControl, report } from '../core/control.js';
import { adopt } from '../core/styles.js';
import type { Container, Control, KeysOf } from '../core/types.js';
import {
  type ColorObj,
  convert,
  describeValue,
  detectFormat,
  parseValue,
  serialize,
  toDisplayCss,
} from './format.js';
import { createPicker, type Picker } from './picker.js';
import { BASE_NOTATIONS, ensureBaseModes } from './spaces.js';
import type { ColorSpace, ColorValue, Format, SpaceDescriptor } from './types.js';

const CSS =
  '/*rg:color*/[data-control=color]{flex-wrap:wrap}' +
  '.rg-swatch{flex:none;width:24px;height:24px;border:1px solid var(--l);border-radius:6px;padding:0}' +
  '.rg-picker{flex:0 0 100%;display:grid;gap:6px}' +
  '.rg-picker[hidden]{display:none}' +
  '.rg-area{position:relative}' +
  'canvas{display:block;width:100%;touch-action:none}' +
  '.rg-handle{position:absolute;width:8px;height:8px;margin:-5px;border:1px solid #fff;border-radius:50%;pointer-events:none}' +
  '.rg-picker input{appearance:none;height:10px;background:var(--rg-track)}';

const snapshot = (v: unknown): unknown => {
  const o = v as Record<string, unknown>;
  return v && typeof v === 'object' ? `${o.r},${o.g},${o.b},${o.a}` : v;
};

/** A color control that writes values back in the notation they came in. */
export function color<T extends object, K extends KeysOf<T, ColorValue>>(
  parent: Container,
  obj: T,
  key: K,
  options: { spaces?: readonly ColorSpace[]; label?: string } = {},
): Control<T[K]> {
  ensureBaseModes();
  const enabled = new Set<string>(BASE_NOTATIONS);
  for (const space of (options.spaces ?? []) as readonly SpaceDescriptor[]) {
    space.register();
    for (const n of space.notations) enabled.add(n);
  }
  const target = obj as Record<PropertyKey, unknown>;

  // Opt-in space ids equal their notation names, so a missing notation names its space.
  const resolve = (value: unknown): [Format, ColorObj] => {
    const format = detectFormat(value);
    if (format && !enabled.has(format.notation)) {
      throw new Error(
        `vippa: color ${describeValue(value)} needs the ${format.notation} space; pass it in { spaces }`,
      );
    }
    const parsed = format && parseValue(value as ColorValue, format);
    if (!format || !parsed) throw new Error(`vippa: unsupported color ${describeValue(value)}`);
    return [format, parsed];
  };
  let [format, current] = resolve(target[key]);
  const gamut = (): 'rgb' | 'p3' | null =>
    format.notation === 'p3' ? 'p3' : BASE_NOTATIONS.includes(format.notation) ? 'rgb' : null;
  const toPicker = (): { l: number; c: number; h: number | undefined; alpha: number } => {
    const o = convert(current, 'oklch');
    const c = Number(o.c) || 0;
    return {
      l: Number(o.l) || 0,
      c,
      h: c > 1e-4 ? Number(o.h) || 0 : undefined,
      alpha: current.alpha ?? 1,
    };
  };

  return createControl<T[K]>(
    parent,
    obj,
    key,
    'color',
    options.label ?? String(key),
    (widget, ctx) => {
      const { root, signal } = ctx;
      adopt(root, 'color', CSS);
      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'rg-swatch';
      swatch.setAttribute('aria-label', 'pick color');
      const field = document.createElement('input');
      field.type = 'text';
      field.id = ctx.id;
      const section = document.createElement('div');
      section.className = 'rg-picker';
      section.hidden = true;
      widget.append(swatch, field);
      widget.after(section);

      let picker: Picker | null = null;
      let pickerKey = '';
      let text = '';
      let reported: unknown = signal;

      const display = (value: unknown): void => {
        const { alpha } = format;
        text =
          typeof value === 'string'
            ? value
            : (serialize(current, {
                notation: 'hex',
                legacy: false,
                hexDigits: alpha ? 8 : 6,
                alpha,
              }) as string);
        field.value = text;
        field.removeAttribute('aria-invalid');
        swatch.style.setProperty('background', toDisplayCss(current));
      };
      const sync = (): void => {
        const k = `${format.alpha}${gamut()}`;
        if (pickerKey !== k) {
          pickerKey = k;
          section.replaceChildren();
          picker = createPicker(section, {
            root,
            signal,
            hasAlpha: format.alpha,
            gamut: gamut(),
            onInput: (s, final) => apply({ mode: 'oklch', ...s }, final),
          });
        }
        picker?.setColor(toPicker());
      };
      const apply = (next: ColorObj, final: boolean): void => {
        if (format.notation === 'named') format = { notation: 'hex', legacy: false, alpha: false };
        current = { ...next };
        if (!format.alpha) delete current.alpha;
        const value = serialize(
          current,
          format,
          format.notation === 'object' ? (target[key] as object) : undefined,
        ) as T[K];
        display(value);
        ctx.commit(value, final);
      };

      swatch.addEventListener(
        'click',
        () => {
          section.hidden = !section.hidden;
          if (!picker) sync();
        },
        { signal },
      );
      const typed = (blur: boolean): void => {
        const raw = field.value.trim();
        const f = raw !== text && detectFormat(raw);
        const parsed = f && enabled.has(f.notation) && parseValue(raw, f);
        if (parsed) {
          apply(parsed, true);
          if (picker) sync();
        } else if (blur || raw === text) {
          field.value = text;
          field.removeAttribute('aria-invalid');
        } else {
          field.setAttribute('aria-invalid', 'true');
        }
      };
      field.addEventListener('keydown', (e) => e.key === 'Enter' && typed(false), { signal });
      field.addEventListener('blur', () => typed(true), { signal });

      return {
        update(value) {
          try {
            [format, current] = resolve(value);
          } catch (error) {
            if (!Object.is(snapshot(value), reported)) report(error);
            reported = snapshot(value);
            return;
          }
          reported = signal;
          display(value);
          if (picker) sync();
        },
        disable(flag) {
          field.disabled = swatch.disabled = flag;
          if (flag) section.hidden = true;
        },
        isEditing: () => root.activeElement === field || !!picker?.isDragging(),
        snapshot,
        accepts: resolve,
      };
    },
  );
}
