// Silinx toolchain - a ROM in LUTs mapped apart from the logic around it, on the 7-series and the
// Spartan-6 (#7179). A ROM asked for in LUTs
// (rom_style "distributed", which the front end writes as Yosys's "logic", or "logic": synth-mem-style.js) stays a memory up
// to synth_xilinx's memory step, then becomes multiplexers of its contents on its address's bits. ABC mapped them with the
// logic around them: its restructuring (fraig, dc2) broke the multiplexers' tree, and an address that arrives late had parts
// of the ROM made again (light8080's microcode, 512 x 32 bits: 208 LUTs alone, 393 in the design). Here these memories go
// into a module of their own after the memory step, whose logic is mapped alone, its tree as it is (ROM_ABC: choices, the
// mapping, mfs2), then back into the design before the rest of it is mapped: light8080 539 -> 286 LUTs, 9 -> 7 levels.
// Their contents, registers, enables, resets and undefined words are Yosys's own, untouched. A design with no such ROM has
// the same commands as before. Only the families of 6-input LUTs, whatever the ROM's size: of 55 cases there (64 x 8 to
// 1024 x 8, clocked or not, its address or its data computed) 53 take as many LUTs and levels or fewer. With 4-input LUTs
// it gains little or loses: the Spartan-3E's ROMs 2 to 4 levels deeper (256 x 8: 1 -> 5, 128 -> 224 LUTs), some of the
// iCE40's larger.
import { dspSteps } from './synth-dsp.js';

/** ABC's script for a ROM's logic: without Yosys's usual fraig, scorr and dc2 (the microcode: 168 LUTs instead of 225). */
export const ROM_ABC = '+strash;dch,-f;if;mfs2';
/** synth_xilinx's LUT costs of the 6-input-LUT families (a function of 7 or 8 inputs: LUT6s and MUXF7, MUXF8). */
const LUTS6 = '2:2,3,6:5,10,20';
/** The memories of the flat Verilog asked for as ROMs in LUTs: their names (synth-module.js's declarations, an escaped name's
 *  backslash left out). */
export const romsInLuts = text => [...(text || '').matchAll(/^\s*\(\* rom_style = "logic" \*\) logic [^\\\n]*?\]\s*(?:\\(\S+)\s|(\w[\w$]*)\s*\[)/gm)].map(m => m[1] ?? m[2]);

/** The memories `roms` (names) each into a module of its own, <name>_luts: its cells named by it once flattened back, the
 *  design's own nets keeping their names (-hidden). */
const apart = roms => roms.map((n, i) => `submod -hidden -name ${n.replace(/[^\w.]/g, '_')}${roms.length > 1 ? `_${i + 1}` : ''}_luts c:${n.replace(/[^\w.]/g, '?')} t:$mem_v2 %i`).join('; ');

/** synth_xilinx (`synth`, its command, without -run) from its map_ffram step (after its memory step) to its end; roms: the
 *  ROMs asked for in LUTs (romsInLuts), mapped apart. */
export const afterMemories = (synth, roms = []) => (roms.length
  ? `${apart(roms)}; ${synth} -run map_ffram:map_luts; `
    + `select A:top %n; abc -luts ${LUTS6} -script ${ROM_ABC}; select -clear; opt_clean; flatten; opt_clean; ${synth} -run map_luts:`
  : `${synth} -run map_ffram:`);

/** synth_xilinx (`synth`) for the 7-series, past its map_dsp step (dspSteps), the ROMs asked for in LUTs in the flat
 *  Verilog `text` mapped apart. */
export function xc7Steps(synth, text) {
  const roms = romsInLuts(text);
  return roms.length ? `${dspSteps(synth, 'xc7', 'map_ffram')}; ${afterMemories(synth, roms)}` : dspSteps(synth, 'xc7');
}
