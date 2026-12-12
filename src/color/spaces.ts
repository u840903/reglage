import {
  modeHsl,
  modeHwb,
  modeLab,
  modeLch,
  modeLrgb,
  modeOklab,
  modeOklch,
  modeP3,
  modeRgb,
  useMode,
} from 'culori/fn';
import type { ColorSpace, Notation, SpaceDescriptor } from './types.js';

/** Notations every color control accepts. */
export const BASE_NOTATIONS: readonly Notation[] = [
  'hex',
  'named',
  'rgb',
  'hsl',
  'hwb',
  'number',
  'object',
];

let baseReady = false;

/**
 * Registers the culori modes that parsing, display and gamut mapping need. Runs once.
 * `modeXyz65` is left out: p3 converts to and from rgb directly (see DECISIONS.md).
 */
export function ensureBaseModes(): void {
  if (baseReady) return;
  baseReady = true;
  useMode(modeRgb);
  useMode(modeLrgb);
  useMode(modeHsl);
  useMode(modeHwb);
  useMode(modeOklab);
  useMode(modeOklch);
  useMode(modeP3);
}

const none = (): void => {};

export const lab: ColorSpace = {
  id: 'lab',
  notations: ['lab'],
  register: () => {
    useMode(modeLab);
  },
} as SpaceDescriptor;

export const lch: ColorSpace = {
  id: 'lch',
  notations: ['lch'],
  register: () => {
    useMode(modeLab);
    useMode(modeLch);
  },
} as SpaceDescriptor;

export const oklab: ColorSpace = {
  id: 'oklab',
  notations: ['oklab'],
  register: none,
} as SpaceDescriptor;

export const oklch: ColorSpace = {
  id: 'oklch',
  notations: ['oklch'],
  register: none,
} as SpaceDescriptor;

export const displayP3: ColorSpace = {
  id: 'p3',
  notations: ['p3'],
  register: none,
} as SpaceDescriptor;

export const allSpaces: readonly ColorSpace[] = [lab, lch, oklab, oklch, displayP3];
