// @ts-nocheck
// biome-ignore-all lint: frozen copy of the maze's story.js
// Frozen reference: the maze's src/flow/params.js (creations/001-maze), copied 2026-12-13.
// Edits to the original, and nothing else: (1) these header lines, with @ts-nocheck and
// the Biome suppression; (2) the import './config.js' became './config.ts'; (3) `biome format --write`.
// No logic changes.
// The settings as the running page uses them: a copy of config.js, changed live by the
// tweak panel (T) and the story. Saving tweaks is done by the panel (vippa's persist).
import * as K from './config.ts';

export const DEFAULTS = { ...K };
const P = { ...K };
export default P;
