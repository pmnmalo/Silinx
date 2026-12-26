// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The choices of a Tiny Tapeout project (#11129, core/tiny-tapeout.js), apart from it: the MCP's tool list reads them without the
// template's files.

/** The sizes a design may take, in tiles (one: about 167 x 108 um), as info.yaml's comment lists them. */
export const TILES = Object.freeze(['1x1', '1x2', '2x2', '3x2', '4x2', '6x2', '8x2']);
/** The project's licence, its author's choice. */
export const LICENCES = Object.freeze([{ id: 'apache-2.0', label: 'Apache-2.0' }, { id: 'none', label: 'None, I choose later' }].map(Object.freeze));
