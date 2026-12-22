// Silinx toolchain - a ROM in LUTs mapped apart from the logic around it, on the 7-series and the
// Spartan-6 (#7179). A ROM asked for in LUTs
// (rom_style "distributed", which the front end writes as Yosys's "logic", or "logic": synth-mem-style.js) stays a memory up
// to synth_xilinx's memory step, then becomes multiplexers of its contents on its address's bits. ABC mapped them with the
// logic around them: its restructuring (fraig, dc2) broke the multiplexers' tree, and an address that arrives late had parts
// of the ROM made again (light8080's microcode, 512 x 32 bits: 208 LUTs alone, 393 in the design). Here these memories go
// into a module of their own after the memory step, whose logic is mapped alone, its tree as it is (ROM_ABC: choices, the
// mapping, mfs2), then back into the design before the rest of it is mapped: light8080 539 -> 286 LUTs, 9 -> 7 levels.
// Their contents, registers, enables, resets and undefined words are Yosys's own, untouched. A design with no such ROM has
// the same commands as before.
import { dspSteps } from './synth-dsp.js';

const ROM_MODULE = 'silinx_rom_logic';
/** ABC's script for a ROM's logic: without Yosys's usual fraig, scorr and dc2 (the microcode: 168 LUTs instead of 225). */
export const ROM_ABC = '+strash;dch,-f;if;mfs2';
/** synth_xilinx's LUT costs of the 6-input-LUT families (a function of 7 or 8 inputs: LUT6s and MUXF7, MUXF8). */
const LUTS6 = '2:2,3,6:5,10,20';
/** Does the flat Verilog ask for a ROM in LUTs? */
export const romInLuts = text => /\(\* rom_style = "logic" \*\)/.test(text || '');

/** synth_xilinx (`synth`, its command, without -run) from its map_ffram step (after its memory step) to its end; rom: the
 *  ROMs asked for in LUTs mapped apart. */
export const afterMemories = (synth, rom) => (rom
  ? `select t:$mem_v2 a:rom_style=logic %i; submod -name ${ROM_MODULE}; select -clear; ${synth} -run map_ffram:map_luts; `
    + `select A:top %n; abc -luts ${LUTS6} -script ${ROM_ABC}; select -clear; opt_clean; flatten; opt_clean; ${synth} -run map_luts:`
  : `${synth} -run map_ffram:`);

/** synth_xilinx (`synth`) for the 7-series, past its map_dsp step (dspSteps), the ROMs asked for in LUTs in the flat
 *  Verilog `text` mapped apart. */
export const xc7Steps = (synth, text) => (romInLuts(text) ? `${dspSteps(synth, 'xc7', 'map_ffram')}; ${afterMemories(synth, true)}` : dspSteps(synth, 'xc7'));
