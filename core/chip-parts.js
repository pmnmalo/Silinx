// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bare chips placeable on a bench (#7658, the maintainer's): every device the toolchains support (core/devices.js
// PARTS, list_devices's devices) in each of its packages a chip part is drawn for (core/circuit-parts.js chipPart: a QFP's,
// a QFN's, a BGA's), chip:<part>-<package>; the Circuit editor's Parts panel's Chips group. Isomorphic module.
import { PARTS } from './devices.js';
import { chipType, packageForm } from './circuit-parts.js';
import { MCU_CHIP_TYPES } from './mcu-chip-index.js';

/** The chips' part types: the FPGAs', the devices' order, each one's packages in its order; then the microcontrollers'
 *  (#7662, core/mcu-chips.js). */
export const CHIP_TYPES = Object.freeze([...PARTS.flatMap((p) => Object.keys(p.packages ?? {}).filter((k) => packageForm(k)).map((k) => chipType(p.part, k))), ...MCU_CHIP_TYPES]);
