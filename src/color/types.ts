/** A color value the color control can bind to. */
export type ColorValue = string | number | { r: number; g: number; b: number; a?: number };

/** An opt-in color space; pass it in `{ spaces }`. */
export interface ColorSpace {
  readonly id: 'lab' | 'lch' | 'oklab' | 'oklch' | 'p3';
}

export type Notation =
  | 'hex'
  | 'named'
  | 'rgb'
  | 'hsl'
  | 'hwb'
  | 'lab'
  | 'lch'
  | 'oklab'
  | 'oklch'
  | 'p3'
  | 'number'
  | 'object';

export interface Format {
  notation: Notation;
  legacy: boolean;
  hexDigits?: 3 | 4 | 6 | 8;
  alpha: boolean;
}

/** Internal shape of the exported space descriptors. */
export interface SpaceDescriptor extends ColorSpace {
  readonly notations: readonly Notation[];
  register(): void;
}
