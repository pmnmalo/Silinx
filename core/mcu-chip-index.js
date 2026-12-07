// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bare microcontroller chips' index (#7662): their types and boards, what the bench's reader and a part's node need
// (core/system-doc.js benchPartDef, partNodeKind), small; their pins' tables (core/mcu-chips.js) loaded when first used, as
// the boards' drawings are (#6815): a chip drawn or listed in the Parts panel loads them (web/js/circuit-draw-chip.js), the
// server and the tests import them. Till then a chip's description is its index's, no pins yet (`loading`). Isomorphic.

/** Each microcontroller chip's type and the board it runs as. */
export const MCU_CHIP_BOARDS = Object.freeze({ 'chip:atmega328p-pdip28': 'arduino-uno', 'chip:rp2040-qfn56': 'pico', 'chip:msp430g2553-pdip20': 'msp-exp430g2et' });
/** The microcontroller chips' part types (the Parts panel's Chips group, after the FPGAs). */
export const MCU_CHIP_TYPES = Object.freeze(Object.keys(MCU_CHIP_BOARDS));

let full = null, loading = null;
/** core/mcu-chips.js's descriptions, once it is loaded (its own call). */
export function registerMcuChips(fn) { full = fn; }
/** The chips' tables loaded (a promise; at once when they are). */
export const loadMcuChips = () => (full ? Promise.resolve() : (loading ??= import('./mcu-chips.js').then(() => undefined)));
/** A microcontroller chip's description by its type: its tables' once loaded, else its index's (`loading`: no pins yet);
 *  null for another type. */
export function mcuChipPart(type) {
  const t = String(type ?? '').toLowerCase(), board = MCU_CHIP_BOARDS[t];
  if (!board) return null;
  if (full) return full(t);
  const [part, pkg] = [t.slice(5, t.lastIndexOf('-')), t.slice(t.lastIndexOf('-') + 1)].map((s) => s.toUpperCase());
  return { type: t, title: `${part} ${pkg}`, kind: 'chip', device: part, package: pkg, maker: '', board, form: /^(p)?dip/i.test(pkg) ? 'dip' : 'qfp', pins: [], size: { x0: 0, y0: 0, x1: 1, y1: 1 }, loading: true };
}
