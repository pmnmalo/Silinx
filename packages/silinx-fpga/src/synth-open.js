// Silinx - open synthesis (browser + Node): Silinx's front end writes the elaborated design as one
// flat SystemVerilog module (core/synth-verilog.js, through core/synth-front.js, #1674), and Yosys compiled to WebAssembly (YoWASP,
// package @yowasp/yosys, ISC licence) maps it onto the cells of the device family (synth_xilinx)
// and writes the netlist: JSON (as fpga/netlist.js reads it) and Verilog, with its statistics.
// No Xilinx tool is involved. The caller says how Yosys runs: in a Web Worker in the browser
// (web/js/yosys-worker.js), directly in Node (synth-open-node.js).
//
//   const r = await synthesizeOpen(design, { family: 'spartan3e', run, onLine })
//   const r = await synthesizeVerilog({ text, top }, { family: 'spartan3e', run, onLine })   (the flat Verilog given)
//   r: { top, files: { '<top>_syn.v', '<top>.json', '<top>_yosys.v', '<top>_stat.txt' }, cells, util,
//        warnings, log }
import { rewriteCarryChains, GATE_MIN, ADDER_MIN } from './carry-chain.js';
import { sliceEstimate } from './slice-estimate.js';
import { fsmProbeCommands, fsmChosen, fsmExtracted, fsmExtractCommands, fsmForceCommands, fsmInits, fsmRestCommands, markWires, setInits, oldStateInits, refusedForUsers, quietForced, FSM_PRE_FILE, FSM_MARKED_FILE, FSM_POST_FILE, FSM_ENC_FILE, FSM_DETECT_FILE, FSM_FORCED_FILE } from './synth-fsm.js';
import { asText } from './synth-open-yosys.js';
import { scriptTopError, tellRecursion } from './top-name.js';
import {
  DEEP_RULE, criticalDelay, deepDesign, domainDelays, logicLevels, pathEnds
} from './synth-open-path.js';
import { MUXCOVER, MUXF_MAP_FILE, MUXF_MAP, LUT6_MAP_FILE, LUT6_MAP, SRL_MAP_FILE, SRL_MAP, SRL_CELLS_FILE, SRL_CELLS } from './synth-open-maps.js';
import { mountDepth } from './synth-open-depth.js';
import { bddStage, muxf5Result } from './synth-open-resynth.js';
import { padsResult } from './pad-readers.js';
import { declaredPorts } from './nextpnr-ports.js';
import { withBitStarts } from './synth-bit-starts.js';
import { s6SynthCommands, BRAMS_S6_FILE, BRAMS_S6 } from './synth-brams-s6.js';
import { S6_STARTS_FILE, S6_STARTS, namesStarts } from './synth-s6-starts.js';
import { DSP_FILES } from './synth-dsp.js';
import { romsInLuts } from './synth-rom.js';
import { cmpStep, cmpSet, probeComparisons, cmpChoice, CMP_FILE, CMP_MAP, CMP_SET_FILE } from './synth-cmp.js';
export { DEEP_RULE, criticalDelay, deepDesign, domainDelays, logicLevels, pathEnds };
export { MUXF_MAP_FILE, MUXF_MAP, LUT6_MAP_FILE, LUT6_MAP, SRL_MAP_FILE, SRL_CELLS_FILE, SRL_CELLS } from './synth-open-maps.js';
export { asText, lineStream, readableBlobs, runYosysOnce, verifiedYosysUrl, yosysError, yosysWorkerSource } from './synth-open-yosys.js';

// Silinx's device families -> synth_xilinx -family
export const YOSYS_FAMILY = {
  spartan3: 'xc3s', spartan3e: 'xc3se', spartan3a: 'xc3sa', spartan3adsp: 'xc3sda', spartan6: 'xc6s',
  virtex4: 'xc4v', virtex5: 'xc5v', virtex6: 'xc6v', artix7: 'xc7', kintex7: 'xc7', zynq: 'xc7',
};

// families of 4-input LUTs (MUXF5 … MUXF8 combine them)
export const LUT4_FAMILIES = new Set(['xc3s', 'xc3se', 'xc3sa', 'xc3sda', 'xc4v']);
// ABC's cost of a LUT of 1 … 6 inputs on those families: a 5-input function is two LUT4s and a
// MUXF5 (one slice), a 6-input one four LUT4s, two MUXF5 and a MUXF6. synth_xilinx's own LUT
// mapping there (LUTs of up to 8 inputs, each split by lut_map.v into LUT4s and MUXF5 … MUXF8)
// makes netlists about 2.5 times larger (research/synth-quality/README.md).
export const LUT4_COSTS = '1,1,1,1,2,4';
// The usual mapping, though, is onto LUT4s alone (#54): with the wider functions ABC, which sees them
// as fast as a LUT4 (#78: it cannot be told otherwise), makes multiplexers and shifters of 5- and
// 6-input functions where LUT4s do as well (the EPFL barrel shifter 1201 LUTs instead of 1707, AES 25 %
// fewer; the design corpus 7 % fewer LUTs, as fast). The mapping on LUT4_COSTS is tried from the same
// netlist (WIDE) and kept when better by DEPTH_RULE (the T80, 7 % smaller with it), as the
// depth-oriented one after it.
export const LUT4_ONLY = '1,1,1,1';

// (the wide multiplexers', the 6-input LUTs' and the shift registers' maps: synth-open-maps.js; the trees counted, #511)
export const MUX_COUNT_FILE = 'silinx_muxes.txt';
// (counted on a copy of the design: muxcover changes it)
const MUX_COUNT = `design -save silinx_premap; ${MUXCOVER}; tee -q -o ${MUX_COUNT_FILE} select -count t:$_MUX8_ t:$_MUX16_; design -load silinx_premap`;
/** The wide multiplexer trees the usual run counted (MUX_COUNT_FILE), 0 when it did not count them. */
export const muxTrees = out => +(/^(\d+) objects/m.exec(asText(out?.[MUX_COUNT_FILE]) || '')?.[1] || 0);

// The asynchronous-read memories as distributed RAM (#54). synth_xilinx's memory step (memory_libmap) prices a
// memory left to logic at a flip-flop per bit and leaves out its read multiplexers (about a LUT per bit and read
// port): the T80's register file (two arrays of 8 × 8 bits, written at one address, read at three) is cheaper so
// as 128 flip-flops than as 32 RAM16X1D (two copies for the three read ports), its multiplexers then a seventh of
// the T80's LUTs. With each bit priced at LUTRAM_COST it is RAM16X1D. The usual mapping is then slower (the
// RAM's read address comes from about 11 levels of LUTs, which the multiplexers absorbed), the balanced ones not
// (research/synth-quality/README.md, "The T80's register file as distributed RAM"): a variant of High's mappings
// (synthesizeOpen) for a design whose usual run left memories written to in logic (MEMORIES_FILE: counted, without
// changing the netlist, after the memory step; the variant's own run counts those left at LUTRAM_COST, and its mappings are
// made when it took some). The families whose memory step reads these libraries (synth_xilinx's own).
export const LUTRAM_COST = 2;
export const MEMORIES_FILE = 'silinx_memories.txt';
const LUTRAM_FAMILIES = new Set(['xc3s', 'xc3se', 'xc3sa']);
// (the memories written to: a ROM's price is another, -logic-cost-rom)
const MEMORIES_COUNT = `tee -q -o ${MEMORIES_FILE} select -count t:$mem_v2 r:WR_PORTS>0 %i`;
/** The memories a run of synthCommands (with premap, or lutram) left to logic after its memory step (MEMORIES_FILE);
 *  null when it did not count them. */
export function logicMemories(out) {
  const n = /^(\d+) objects/m.exec(asText(out?.[MEMORIES_FILE]))?.[1];
  return n === undefined ? null : +n;
}
/** synth_xilinx up to its fine step: lutram, its memory step at LUTRAM_COST; count (or lutram), the memories it
 *  leaves to logic counted into MEMORIES_FILE. */
export function memorySteps(synth, { lutram = false, count = false, cmp = null } = {}) {
  // (cmp: the comparisons with a constant mapped as logic before the coarse step, #3097: synth-cmp.js)
  if (lutram) return cmpStep(`${synth} -run :map_memory; memory_libmap -lib +/xilinx/lutrams_xcv.txt -lib +/xilinx/brams_xc2v.txt -logic-cost-ram ${LUTRAM_COST}; `
    + `techmap -map +/xilinx/lutrams_xcv_map.v; techmap -map +/xilinx/brams_xc2v_map.v; ${MEMORIES_COUNT}; ${synth} -run map_ffram:fine`, cmp);
  if (count) return cmpStep(`${synth} -run :map_ffram; ${MEMORIES_COUNT}; ${synth} -run map_ffram:fine`, cmp);
  return cmpStep(`${synth} -run :fine`, cmp);
}
const memoryOpts = (fam, { premap = null, lutram = false, cmp = null } = {}) => ({ lutram: lutram && LUTRAM_FAMILIES.has(fam), count: !!premap && !lutram && LUTRAM_FAMILIES.has(fam), cmp });

/**
 * The Yosys commands that map the module `top` onto the cells of the family (synth_xilinx, with
 * the LUT mapping of the 4-input-LUT families replaced: synth_xilinx up to its map_ffs step, the
 * fixed-length shift registers as SRL16E (SRL_MAP: the file `silinx_srl_map.v` given to Yosys), up
 * to its map_luts step, then the steps of map_luts with ABC on LUT4_COSTS, then synth_xilinx from
 * its finalize step). srl: false leaves the shift registers in flip-flops; premap: a file name to
 * write the design to just before the LUT mapping (RTLIL), for remapCommands (and the memories left to logic
 * counted, MEMORIES_FILE); lutram: the memories priced at LUTRAM_COST (#54).
 */
// Carry-select adders (#1361): a carry chain of CSEL_RULE.chain stages or more (an adder or comparator that wide: the EPFL
// adder's 128 bits, 12.7 ns on one chain) as segments of CSEL_RULE.segment bits, each but the first computed for a carry in
// of 0 and of 1 (two $alu cells, each on a chain of its own) and chosen by the carry out of the segment below (the EPFL
// adder 9.6 ns, 270 LUTs against 171; segments of 16 bits slower once routed: 10.6 ns). CSEL_MAP (the file CSEL_FILE
// given to Yosys) maps the $alu cells that wide just before synth_xilinx's fine step maps them onto carry chains.
export const CSEL_RULE = { chain: 64, segment: 32 };
export const CSEL_FILE = 'silinx_csel_map.v';
export const CSEL_MAP = '// carry-select $alu (#1361): an $alu of MINW bits or more as segments of SEG bits, each but the first computed with a\n// carry in of 0 and of 1 (two $alu cells, mapped on carry chains), the segment\'s sum and carries chosen by the carry\n// out of the segment below\n(* techmap_celltype = "$alu" *)\nmodule _silinx_csel_alu (A, B, CI, BI, X, Y, CO);\n  parameter A_SIGNED = 0;\n  parameter B_SIGNED = 0;\n  parameter A_WIDTH = 1;\n  parameter B_WIDTH = 1;\n  parameter Y_WIDTH = 1;\n  parameter _TECHMAP_CELLNAME_ = "";\n  input [A_WIDTH-1:0] A;\n  input [B_WIDTH-1:0] B;\n  input CI, BI;\n  output [Y_WIDTH-1:0] X, Y, CO;\n  localparam MINW = `CSEL_MINW;\n  localparam SEG = `CSEL_SEG;\n  wire _TECHMAP_FAIL_ = Y_WIDTH < MINW;\n  wire [Y_WIDTH-1:0] AA, BB;\n  \\$pos #(.A_SIGNED(A_SIGNED), .A_WIDTH(A_WIDTH), .Y_WIDTH(Y_WIDTH)) apos (.A(A), .Y(AA));\n  \\$pos #(.A_SIGNED(B_SIGNED), .A_WIDTH(B_WIDTH), .Y_WIDTH(Y_WIDTH)) bpos (.A(B), .Y(BB));\n  wire [Y_WIDTH-1:0] BX = BI ? ~BB : BB;\n  assign X = AA ^ BX;\n  localparam NSEG = (Y_WIDTH + SEG - 1) / SEG;\n  wire [NSEG:0] c;\n  assign c[0] = CI;\n  genvar i;\n  generate for (i = 0; i < NSEG; i = i + 1) begin : seg\n    localparam LO = i * SEG;\n    localparam W = (LO + SEG > Y_WIDTH) ? Y_WIDTH - LO : SEG;\n    if (i == 0) begin : first\n      wire [W-1:0] y, co, x;\n      \\$alu #(.A_SIGNED(0), .B_SIGNED(0), .A_WIDTH(W), .B_WIDTH(W), .Y_WIDTH(W)) a (.A(AA[LO +: W]), .B(BX[LO +: W]), .CI(c[0]), .BI(1\'b0), .X(x), .Y(y), .CO(co));\n      assign Y[LO +: W] = y;\n      assign CO[LO +: W] = co;\n      assign c[1] = co[W-1];\n    end else begin : sel\n      wire [W-1:0] y0, co0, y1, co1, x0, x1;\n      \\$alu #(.A_SIGNED(0), .B_SIGNED(0), .A_WIDTH(W), .B_WIDTH(W), .Y_WIDTH(W)) a0 (.A(AA[LO +: W]), .B(BX[LO +: W]), .CI(1\'b0), .BI(1\'b0), .X(x0), .Y(y0), .CO(co0));\n      \\$alu #(.A_SIGNED(0), .B_SIGNED(0), .A_WIDTH(W), .B_WIDTH(W), .Y_WIDTH(W)) a1 (.A(AA[LO +: W]), .B(BX[LO +: W]), .CI(1\'b1), .BI(1\'b0), .X(x1), .Y(y1), .CO(co1));\n      assign Y[LO +: W] = c[i] ? y1 : y0;\n      assign CO[LO +: W] = c[i] ? co1 : co0;\n      assign c[i+1] = c[i] ? co1[W-1] : co0[W-1];\n    end\n  end endgenerate\nendmodule\n';
const cselStep = csel => (csel ? `techmap -D CSEL_MINW=${csel.chain} -D CSEL_SEG=${csel.segment} -map ${CSEL_FILE}; ` : '');
/** The longest carry chain of a Yosys JSON netlist (its top module): the MUXCY cells one after the other. */
export function longestCarryChain(json, top) {
  const nl = typeof json === 'string' ? JSON.parse(json) : json;
  const mod = nl.modules[top] || Object.values(nl.modules).find(m => m.attributes?.top) || Object.values(nl.modules)[0];
  const byOut = new Map();
  for (const c of Object.values(mod?.cells || {})) if (c.type === 'MUXCY') byOut.set(c.connections.O[0], c);
  const memo = new Map();
  const len = c => {
    if (memo.has(c)) return memo.get(c);
    memo.set(c, 1);
    const below = byOut.get(c.connections.CI[0]);
    const n = below ? len(below) + 1 : 1;
    memo.set(c, n);
    return n;
  };
  let m = 0;
  for (const c of byOut.values()) m = Math.max(m, len(c));
  return m;
}
export function synthCommands(top, family, { srl = true, premap = null, muxCount = true, lutram = false, csel = null, cmp = null, roms = [], starts = false } = {}) {
  const fam = YOSYS_FAMILY[family];
  if (!fam) throw new Error(`open synthesis: no Yosys mapping for the device family '${family}'`);
  const synth = `synth_xilinx -family ${fam} -ise -flatten -top ${top}`;
  // (the Spartan-6's inferred block RAMs whole, #2130)
  if (!LUT4_FAMILIES.has(fam)) return fam === 'xc6s' ? s6SynthCommands(synth, roms, starts) : synth;
 // (the variable taps, #5: xilinx_srl -variable must see the word-level $shiftx, before synth_xilinx's
  // fine step maps it to multiplexers: memory_map (a shift-chain array's words as flip-flops), then
  // xilinx_srl and the map to SRL16E (before map_cells, whose own map writes SRLC32E), then the step;
  // fine's own opt -full run first made t80 7 % larger)
  const shreg = srl ? `${memorySteps(synth, memoryOpts(fam, { premap, lutram, cmp }))}; memory_map; xilinx_srl -variable -minlen 3; techmap -map ${SRL_MAP_FILE}; ${cselStep(csel)}${synth} -run fine:map_ffs; xilinx_srl -fixed -minlen 3; techmap -map ${SRL_MAP_FILE}; ${synth} -run map_ffs:map_luts` : cmpStep(`${synth} -run :map_luts`, cmp);
  return `${shreg}; opt_expr -mux_undef -noclkinv; ${premap ? `write_rtlil ${premap}; ${muxCount ? `${MUX_COUNT}; ` : ''}` : ''}abc -luts ${LUT4_ONLY}; ${lutsToCells(synth)}`;
}
// The clock enables on the critical path (#653): Yosys gives a flip-flop whose next state is held under a
// condition that condition as its clock enable (FDRE's CE), its logic apart from the D logic's; a critical path
// that ends there pays the CE's setup (Tceck 0.555 ns on the -4, against the D LUT's 0.13 after it), after the
// enable's own levels of LUTs. XST, for the same logic, often has the enable in the LUT before D (D = CE ? d : Q),
// mapped with the rest of the next state's logic. FOLD_CE_MAP does that for the flip-flops chosen (their names
// read from the file FOLD_CE_FILE): their enable a multiplexer before D, CE tied high, left to ABC with the logic
// around it. For every flip-flop it would cost much (on the slower designs of the corpus 1.1 to 1.9 times the
// LUTs); for those whose enable ends the critical path (criticalEnables) it may save a level and the CE's setup.
export const FOLD_CE_FILE = 'silinx_fold_ce.txt';
export const FOLD_CE_MAP_FILE = 'silinx_fold_ce.v';
const foldModule = (type, clr) => `module ${type} (output Q, input C, CE, D, ${clr});
  parameter [0:0] INIT = 1'b0;
  wire d;
  \\$_MUX_ fold (.A(Q), .B(D), .S(CE), .Y(d));
  ${type} #(.INIT(INIT)) _TECHMAP_REPLACE_ (.Q(Q), .C(C), .CE(1'b1), .D(d), .${clr}(${clr}));
endmodule
`;
export const FOLD_CE_MAP = `// Silinx: a flip-flop's clock enable folded into its D logic (#653)
${[['FDRE', 'R'], ['FDSE', 'S'], ['FDCE', 'CLR'], ['FDPE', 'PRE']].flatMap(([t, c]) => [foldModule(t, c), foldModule(`${t}_1`, c)]).join('')}`;
/** The commands that map the design written by synthCommands(…, { premap: PREMAP_FILE }) again with the clock
 *  enables of the flip-flops listed in the file FOLD_CE_FILE (module/cell, a line each) folded into their D logic
 *  (FOLD_CE_MAP, in the file FOLD_CE_MAP_FILE), onto LUT4s alone as the usual mapping (or with the ABC script given). */
export function foldRemapCommands(top, family, { script = null } = {}) {
  return `read_rtlil ${PREMAP_FILE}; select -set silinx_fold -read ${FOLD_CE_FILE}; techmap -max_iter 1 -map ${FOLD_CE_MAP_FILE} @silinx_fold; select -clear; opt_expr -mux_undef -noclkinv; `
    + `abc -luts ${LUT4_ONLY}${script ? ` -script ${abcPlain(script)}` : ''}; ${lutsToCells(`synth_xilinx -family ${YOSYS_FAMILY[family]} -ise -flatten -top ${top}`)}`;
}
// The critical path's LUTs mapped again for speed (#652): on a small control path ABC's mapping follows the
// logic as written (spi-fpga-slave's enable, `load | shift`, 3 levels of LUTs where XST has 2). SPEED_ABC is
// the usual mapping's script (Yosys's own for -luts) with ABC's speedup after the first mapping: the LUTs
// on the critical path made gates again with their timing-critical cuts as choices, and mapped once more
// (spi-fpga-slave 5.04 ns estimated -> 3.89, vtr-stereovision3 7.70 -> 6.55, itc99-b09 6.19 -> 5.04). A
// candidate from the netlist before the LUT mapping, kept when better by DEPTH_RULE (slower on others: b05).
export const SPEED_ABC = 'strash; &get -n; &fraig -x; &put; scorr; dc2; dretime; strash; dch -f; if; speedup; if; mfs2; lutpack -S 1';
/** An ABC script for `abc -script` inline (+cmd,arg;cmd…), with the LUT library of `abc -luts`. */
export const abcPlain = script => `+${script.split(';').map(c => c.trim().replace(/\s+/g, ',')).filter(Boolean).join(';')}`;
/** The commands that map the design written by synthCommands(…, { premap: PREMAP_FILE }) again onto LUT4s alone
 *  with the ABC script given (SPEED_ABC). */
export function speedRemapCommands(top, family, script = SPEED_ABC) {
  return `read_rtlil ${PREMAP_FILE}; abc -luts ${LUT4_ONLY} -script ${abcPlain(script)}; ${lutsToCells(`synth_xilinx -family ${YOSYS_FAMILY[family]} -ise -flatten -top ${top}`)}`;
}
/** The flip-flops whose clock enable ends a critical path of a mapped netlist (pathEnds), `margin` ns from the
 *  worst at most: their cell names. */
export function criticalEnables(json, top, margin = 0) {
  const { worst, ends } = pathEnds(json, top);
  return [...new Set(ends.filter(e => e.port === 'CE' && /^FD/.test(e.type) && e.ns >= worst - margin).map(e => e.cell))];
}
/** The commands that map the design written by synthCommands(…, { premap: PREMAP_FILE }) again with its
 *  wide multiplexers onto MUXF5 … MUXF7 (MUXCOVER, MUXF_MAP in the file MUXF_MAP_FILE), the rest onto LUT4s
 *  alone as the usual mapping (#511). */
export function muxfRemapCommands(top, family) {
  return `read_rtlil ${PREMAP_FILE}; ${MUXCOVER}; techmap -map ${MUXF_MAP_FILE}; abc -luts ${LUT4_ONLY}; ${lutsToCells(`synth_xilinx -family ${YOSYS_FAMILY[family]} -ise -flatten -top ${top}`)}`;
}
const lutsToCells = (synth, { lut6 = false } = {}) => `clean; techmap -map +/xilinx/ff_map.v; ${lut6 ? `techmap -map ${LUT6_MAP_FILE} t:$lut r:WIDTH=6 %i; ` : ''}techmap -map +/xilinx/lut_map.v -map +/xilinx/cells_map.v -D LUT_WIDTH=4; `
  + `xilinx_dffopt -lut4; opt_lut_ins -tech xilinx; ${synth} -run finalize:`;

// The depth-oriented LUT mapping (the 4-input-LUT families), tried after the usual one: ABC's
// default script for LUTs (strash; …; dch -f; if; mfs2) maps the logic as its structure is: a
// comparator written as a chain of gates stays a chain (the EPFL max benchmark: 45 levels of LUTs,
// 69.9 ns where ISE's XST gets 25.7, #52). This one first balances the logic as sums of products
// (if -g: SOP balancing), then maps it again for area as the default does. The open synthesis
// keeps whichever netlist is faster by its estimate (criticalDelay), when it is not much larger
// (DEPTH_RULE); research/synth-quality/README.md, "Logic depth".
export const DEPTH_ABC = 'strash; dc2; balance; dch -f; if -g; strash; dc2; dch -f; if; mfs2';
// a design whose depth-oriented mapping was kept (its logic depth the limit) is balanced once more and then
// mapped for area again (the EPFL max: 24.8 ns estimated instead of 32.6, for 37 % more LUTs, its slices
// still fewer than ISE's; #52), and that netlist kept when better than the first by DEPTH_RULE, or faster
// than it and, as the first, not larger in proportion than it is faster than the usual mapping (the
// rule against the usual one: the second's LUTs against the first's alone would refuse max's); only for
// these designs, as the second balancing takes long on large ones (EPFL bar: four times as long)
export const DEPTH_ABC2 = 'strash; dc2; balance; dch -f; if -g; strash; dc2; dch -f; if -g; strash; dc2; dch -f; if; mfs2; strash; dch -f; if; mfs2';
// and balanced twice more (#52), with the LUT delays, a third candidate kept as the other two: a priority
// chain or a comparator tree is balanced further each time (the EPFL priority 8.8 ns estimated instead of 16.5,
// max 21.1 instead of 23.0); not in place of DEPTH_ABC2, slower on others (serv 7 %, the EPFL router 8 %).
// DEPTH_ABC2 onto LUT4s alone (LUT4_ONLY, #370; DEPTH_ABC2_LUT4, its mfs2 on wider windows) is a fourth candidate: the trees of a round-robin arbiter's ring-shaped
// priority chains in fewer LUTs and slices (the EPFL arbiter in the corpus's I/O wrapper 1224 -> 1010 slices, routed 1.5 %
// faster); on the corpus never kept (slower by the estimate)
export const DEPTH_ABC3 = DEPTH_ABC2.replace('if -g; strash; dc2; dch -f; if;', 'if -g; strash; dc2; dch -f; if -g; strash; dc2; dch -f; if -g; strash; dc2; dch -f; if;');
export const DEPTH_ABC_FILE = 'silinx_depth.abc';
// The fourth candidate's don't-care optimization (mfs2) on windows of up to 5000 nodes (#370; mfs2's own: 300): a
// round-robin arbiter's balanced chains share terms of its requests and priorities that reach further, the EPFL arbiter
// in the corpus's I/O wrapper 2019 -> 1537 LUTs at High, as deep, routed 0.9 % faster (ISE's trce); its area mapping made
// four more times (choices, mapping, mfs2: each shares more, the arbiter alone 1500 -> 1350 LUTs, as deep). Not on the
// candidates with the LUT delays (a wider window makes 5- and 6-input functions of 4-input ones, slower: a 48-request
// arbiter's third balancing 9.5 -> 9.9 ns estimated), nor on the GIA's SOP balancing (the arbiter at Normal routed 4 % slower)
export const MFS = 'mfs2 -M 5000';
export const DEPTH_ABC2_LUT4 = DEPTH_ABC2.replaceAll('mfs2', MFS) + `; strash; dch -f; if; ${MFS}`.repeat(4);
// The GIA's SOP balancing (#654): ABC's &sopb balances the logic as sums of products on its GIA form (the AIG with
// structural choices), then &if -g (the same balancing, delay-oriented, of a mapping onto 6-input cuts) and &synch2
// (choices again), twice, before a mapping onto LUT4s alone. Where if -g on the AIG (DEPTH_ABC…) keeps the
// structure of an arithmetic array written as gates, this restructures it: the EPFL multiplier (a 64 x 64-bit
// multiplier as an AIG, 87 levels of LUTs) 100.5 ns estimated -> 52.2 (45 levels) for 16 % more LUTs and slices, in
// 19 s (its usual run: 6 min); the EPFL max 66.0 -> 16.6 (DEPTH_ABC3: 23.0); the EPFL adder 98.2 -> 9.7, 8 levels of
// LUTs as ISE's (its carry chain: 17.4). A candidate of the designs whose usual netlist is more than `levels` levels
// deep, of `maxLuts` LUTs at most (SOPB_RULE), at both efforts, the multiplier's 7500 LUTs too (above
// DEPTH_RULE.maxLuts: it takes seconds where ABC's if -g takes minutes); research/synth-quality/README.md, "SOP
// balancing of the GIA".
export const DEPTH_SOPB = 'strash; &get -n; &sopb; &if -g -K 6; &synch2; &sopb; &if -g -K 6; &synch2; &if -K 4; &put; mfs2';
export const SOPB_RULE = { levels: 16, maxLuts: 20000 };
// LUT delays (#78): ABC maps for depth with every function as fast as a LUT4 (-luts gives costs, not
// delays); its LUT library (read_lut) tells it what a 5-input function (a LUT4 into the MUXF5) and a
// 6-input one (into the MUXF6 too) cost and take: the -4 delays of fpga/timing.js (Tilo, Tif5x,
// Tif5 + Tif6y) and a connection (0.45 ns). YoWASP's ABC crashes on read_lut from a script file
// (codeberg.org/YoWASP/yosys/issues/41), not from a script given inline (abcInline). The balancing of
// DEPTH_ABC2 is made both ways, the better kept (EPFL max 21.4 ns and 1055 LUTs with the delays,
// 22.6 ns and 1410 without; serv 12 % faster; the pedestrian crossing as fast with 16 % more LUTs).
export const LUT_LIB_FILE = 'silinx_lut.lib';
export const LUT_LIB = '1 1 1.21\n2 1 1.21\n3 1 1.21\n4 1 1.21\n5 2 1.60\n6 4 1.89\n';
/** An ABC script for `abc -script` inline (+cmd,arg;cmd…), the LUT library read first. */
export const abcInline = script => `+${[`read_lut ${LUT_LIB_FILE}`, ...script.split(';')].map(c => c.trim().replace(/\s+/g, ',')).filter(Boolean).join(';')}`;
export const PREMAP_FILE = 'silinx_premap.il';
// the depth-oriented netlist is kept when its critical path is at least `gain` shorter and it has
// no more LUTs in proportion than it gains in speed, `luts` (10 %) more at least, or it is no slower
// and no larger, and better in one, or (#54) it has `area` (5 %) fewer LUTs at least and is at most
// `slack` (2 %) slower, the estimate's error (#6751: of 13 designs' routed candidates, those within 2 % of each other by the
// estimate ordered right by it in 55 pairs of 132, 2 to 5 % apart in 52 of 63; the smaller ones 1 to 2 % slower routed 3.6 %
// faster, 2 to 3 % slower 1.6 % slower; at 1 %, #370's arbiter kept a netlist 2.5 % slower routed, 43 % more slices);
// tried on designs of up to `maxLuts` LUTs (ABC's SOP balancing of the largest, AES's 10 000 LUTs,
// takes minutes and gigabytes). Slices (#377), the device's own measure (a LUT and a flip-flop share a
// slice half; a MUXF5, a carry stage its LUTs'), when the netlists' are known (sliceCount): the same
// bounds on them too (a faster one's slices no more in proportion than it is faster, #54), and `area` fewer slices as smaller as `area` fewer LUTs (which are smaller only
// with no more slices), with at most `luts` more LUTs (the adder fixture's ABC9 netlist: 9 % fewer slices
// for 27 % more LUTs, refused)
// The mappings for speed (#652, #653): on designs of `maxLuts` LUTs at most; the clock enables folded those of the
// flip-flops whose CE ends a path `margin` ns from the critical one at most
export const SPEED_RULE = { maxLuts: 1500, margin: 0.05 };
// Optimization Effort Normal (#652): a design whose usual mapping has at most `maxLuts` LUTs is synthesized as at High too,
// that netlist kept when no slower than Normal's by the estimate (by ISE's trce High's netlists are 2.5 % faster on the
// designs of 500 LUTs at most, up to 19 %; itc99-b08's, 13 % slower by the estimate, 15 % by trce). The two syntheses take
// two to three times as long as Normal's one (blinky 2.0 -> 4.3 s, a design of 460 LUTs 5.5 -> 13 s), hence 250 LUTs: the
// designs that gain most are small (epfl-router, itc99-b10, b13, iwls05-sasc, the traffic example), as Place & Route makes
// two placements of a small design at Normal (#651)
export const SMALL_RULE = { maxLuts: 250, gain: 0 };
export const DEPTH_RULE = { gain: 0.03, luts: 0.1, maxLuts: 5000, area: 0.05, slack: 0.02 };
export const WIDE_RULE = { ...DEPTH_RULE, credit: DEPTH_RULE.slack };   // (#6963: synth-open-depth.js says why)
/** Is the depth-oriented mapping kept? ns, luts (and slices, when known): [usual, depth-oriented]. */
export function keepDepth(ns, luts, rule = DEPTH_RULE, slices = null) {
  const sl = slices && slices.every(Number.isFinite) ? slices : null;
  const grow = Math.max(rule.luts, 1 - ns[1] / ns[0]);
  // (faster with no more slices: `luts` more LUTs again, #54: verilog-uart's ABC9 netlist, 10 % faster, 4 % fewer slices,
  // 14 % more LUTs than the depth-oriented one with LUT6_MAP)
  const lutsOk = luts[1] <= luts[0] * (1 + grow + (sl && sl[1] <= sl[0] ? rule.luts : 0));
  // (its slices, the device's measure, no more in proportion than it is faster, #54: femtorv32-quark's third balancing
  // with LUT6_MAP, 3.7 % faster by the estimate, 8.8 % more slices, slower once routed)
  const faster = ns[1] <= ns[0] * (1 - rule.gain) && lutsOk && (!sl || sl[1] <= sl[0] * (1 + Math.max(0, 1 - ns[1] / ns[0] - (rule.credit || 0))));
  const better = ns[1] <= ns[0] && luts[1] <= luts[0] && (!sl || sl[1] <= sl[0])
    && (ns[1] < ns[0] || luts[1] < luts[0] || (sl && sl[1] < sl[0]));
  const fewer = n => n[1] < n[0] && n[1] <= n[0] * (1 - rule.area);
  const smaller = ns[1] <= ns[0] * (1 + rule.slack) && ((fewer(luts) && (!sl || sl[1] <= sl[0])) || (sl && fewer(sl) && luts[1] <= luts[0] * (1 + rule.luts)));
  return !!(faster || better || smaller);
}
/** Is the mapping balanced once more (DEPTH_ABC2) kept? ns, luts (slices): [usual, depth-oriented, balanced
 *  once more], the depth-oriented one kept: better than it (keepDepth), or faster than it (by the rule's
 *  gain) and kept by the rule against the usual mapping. */
export function keepSecond(ns, luts, rule = DEPTH_RULE, slices = null) {
  return keepDepth([ns[1], ns[2]], [luts[1], luts[2]], rule, slices && [slices[1], slices[2]])
    || (ns[2] <= ns[1] * (1 - rule.gain) && keepDepth([ns[0], ns[2]], [luts[0], luts[2]], rule, slices && [slices[0], slices[2]]));
}

/** Is the netlist with the carry chains written as gates (#77) kept? n, c: { ns, luts, slices } of the netlists without
 *  and with them; linesN, linesC: their runs' messages. Both ways (#742): the one without kept only when better than the
 *  one with them by DEPTH_RULE (kept unless the chains were, the EPFL adder's SOP-balanced netlist, 44 % faster by the
 *  estimate, 4 times its chains' LUTs and 74 % more slices, kept; routed 9 % faster). Never a netlist whose chains Yosys
 *  found driven twice, the usual run's not (the EPFL multiplier's rewrite, #746). The one without them kept too when
 *  faster by the rule's gain and larger (LUTs, slices) by no more times than it is faster (#746: the EPFL multiplier's,
 *  2.1 times faster by the estimate for 1.6 times the LUTs and slices, routed 2 times faster; the adder's, 1.8 times
 *  faster for 4 times the LUTs, not). */
export function keepChains(n, c, { linesN = [], linesC = [] } = {}, rule = DEPTH_RULE) {
  const conflicts = lines => lines.some(l => /^Warning: multiple conflicting drivers/.test(l));
  if (conflicts(linesC) && !conflicts(linesN)) return false;
  const k = c.ns / n.ns;
  const sl = Number.isFinite(n.slices) && Number.isFinite(c.slices);
  const times = n.ns <= c.ns * (1 - rule.gain) && n.luts <= c.luts * k && (!sl || n.slices <= c.slices * k);
  return !times && !keepDepth([c.ns, n.ns], [c.luts, n.luts], rule, [c.slices, n.slices]);
}

/** The slices of a mapped netlist of a 4-input-LUT family (Yosys's JSON) as nextpnr packs them for the open flow,
 *  estimated (slice-estimate.js, #2529: no longer Silinx's packer); null when it cannot be read or has other cells. */
export function sliceCount(json, top) {
  return sliceEstimate(asText(json) || json, top);
}

/** The commands that map the design written by synthCommands(…, { premap: PREMAP_FILE }) again,
 *  with the depth-oriented ABC script (DEPTH_ABC, in the file DEPTH_ABC_FILE given to Yosys), onto LUT4_COSTS, the
 *  6-input functions split by LUT6_MAP (the file LUT6_MAP_FILE) where it can; luts: LUT4_ONLY onto LUT4s alone (#370). */
export function remapCommands(top, family, { script = true, inline = null, luts = LUT4_COSTS } = {}) {
  const synth = `synth_xilinx -family ${YOSYS_FAMILY[family]} -ise -flatten -top ${top}`;
  const abc = inline ? ` -script ${abcInline(inline)}` : script ? ` -script ${DEPTH_ABC_FILE}` : '';
  return `read_rtlil ${PREMAP_FILE}; abc -luts ${luts}${abc}; ${lutsToCells(synth, { lut6: luts === LUT4_COSTS })}`;
}

/** The commands that map the design written by synthCommands(…, { premap: PREMAP_FILE }) again with ABC9 onto
 *  LUT4s alone: synth_xilinx's own map_luts step with -abc9 -nowidelut (ABC9's &if, Yosys's LUT delays), then the
 *  rest of synth_xilinx. A candidate of the 4-input-LUT families (#377): research/synth-quality/README.md, "ABC9"
 *  (#369: against the mapping onto LUT4s alone, 6 % more LUTs, 2.6 % fewer slices, a 2.7 % shorter period). */
export function abc9RemapCommands(top, family) {
  // (the cells' models first, with their parameters, and Silinx's SRL16E_1: the RTLIL has them as bare black boxes)
  return `read_verilog -lib -specify +/xilinx/cells_sim.v; read_verilog -lib +/xilinx/cells_xtra.v; read_verilog -lib ${SRL_CELLS_FILE}; read_rtlil -nooverwrite ${PREMAP_FILE}; `
    + `${ABC9_KEEP_CLOCKS}; synth_xilinx -family ${YOSYS_FAMILY[family]} -ise -flatten -top ${top} -abc9 -nowidelut -run map_luts:; ${ABC9_UNKEEP_CLOCKS}`;
}
// The clock nets' names through ABC9 (#496): ABC9 makes every net a non-logic cell reads an output of its
// AIG, reintegrated as an alias ($abc$…$aiger$o…) of the net, and synth_xilinx's clean then keeps the alias's
// name and drops the net's ($iopadmap$clk, the usual mapping's: the timing report said "clock
// $abc$24199$aiger$o11"). The nets on the clock pins of the cells (the flip-flops' and latches' C, the shift
// registers', block RAMs' and multipliers' CLK / CLKA / CLKB, the distributed RAMs' WCLK, the DCMs' CLKIN) are
// marked keep before the mapping, which makes clean keep their names, and unmarked after it (no attribute in
// the netlist). (keep also lists the net among the AIG's outputs: ABC9 maps the same logic, the LUTs of a
// design may differ by a few.)
const ABC9_KEEP_CLOCKS = 'select -set silinx_clocks t:* %ci1:+[C]:+[CLK]:+[CLKA]:+[CLKB]:+[WCLK]:+[CLKIN] w:* %i; setattr -set keep 1 @silinx_clocks';
const ABC9_UNKEEP_CLOCKS = 'setattr -unset keep @silinx_clocks';

// $scopeinfo cells (kept hierarchy names) are not cells of the device: deleted before writing. The JSON has the
// top module alone (#86): synth_xilinx reads Yosys's whole Xilinx cell library as black boxes (430 modules of every
// family), which write_json wrote too: 9 MB for blinky instead of 0.3, and about 0.9 s of every run (its LUT
// mapping 0.15 s); every reader of the netlist takes its top module (fpga/netlist.js, sim-model.js,
// compiled-sim.js…). (write_verilog leaves the black boxes out by itself.) The top is selected by its attribute,
// not by its name, and is not a black box (#631): a top that ends empty is one (read_verilog marks a module with no
// body so: Yosys's ifdef_1, specify.v), which write_json -selected leaves out, and a name such as \1dff (an escaped
// identifier) is not the one select -module takes. (The library stays in the design: write_json takes the cells'
// port directions from it.)
export const TOP_ONLY = 'setattr -mod -unset blackbox =A:top; select =A:top';
export const outputs = top => `delete t:$scopeinfo; ${TOP_ONLY}; write_json -selected ${top}.json; select -clear; write_verilog -noattr ${top}_yosys.v; tee -q -o ${top}_stat.txt stat`;

// the netlist between the two runs of a design with carry chains written as gates (#77)
const CHAIN_FILE = 'silinx_chains.json';
// the mapped netlist with its critical LUTs made shallower (#652, lut-resynth.js), read by Yosys to write the
// outputs (the Verilog netlist, the statistics) as of every other netlist; the cells' library for their ports
export const RESYNTH_FILE = 'silinx_resynth.json';
export const resynthCommands = top => `read_verilog -lib +/xilinx/cells_sim.v; read_verilog -lib +/xilinx/cells_xtra.v; read_verilog -lib ${SRL_CELLS_FILE}; read_json ${RESYNTH_FILE}; hierarchy -top ${top}; ${outputs(top)}`;
/** synthCommands in two: up to synth_xilinx's fine step (the coarse netlist), and from it on. */
export function splitCommands(top, family, opts = {}) {
  const cmds = synthCommands(top, family, opts);
  // (the carry-select map, #1361, in the second part: after the carry chains of a design written as gates are found)
  const c = cselStep(opts.csel);
  const at = c && cmds.includes(c) ? cmds.indexOf(c) : cmds.indexOf(`synth_xilinx -family ${YOSYS_FAMILY[family]} -ise -flatten -top ${top} -run fine:`);
  return [cmds.slice(0, at).replace(/;\s*$/, ''), cmds.slice(at)];
}

/** The Yosys script: read the flat module, map it, write the netlist and its statistics. */
export function yosysScript(top, family, opts = {}) {
  const cells = LUT4_FAMILIES.has(YOSYS_FAMILY[family]) && opts.srl !== false ? `read_verilog -lib ${SRL_CELLS_FILE}; ` : '';
  return `${cells}read_verilog -sv ${top}_syn.v; ${synthCommands(top, family, opts)}; ${outputs(top)}`;
}

/** The files yosysScript reads: the flat module, Silinx's shift-register map and cells and the Spartan-6's block-RAM rule
 *  (and its carry-select map, opts.csel; the comparisons mapped as logic and their map, opts.cmp, #3097). */
export const yosysFiles = (top, text, opts = {}) => ({ [`${top}_syn.v`]: text, [SRL_MAP_FILE]: SRL_MAP, [SRL_CELLS_FILE]: SRL_CELLS, [BRAMS_S6_FILE]: BRAMS_S6, [S6_STARTS_FILE]: S6_STARTS, ...DSP_FILES, ...(opts.csel && { [CSEL_FILE]: CSEL_MAP }),
  ...(opts.cmp?.length && { [CMP_FILE]: CMP_MAP, [CMP_SET_FILE]: cmpSet(top, opts.cmp) }) });
/** The comparisons with a constant to map as logic (#3097, synth-cmp.js probeComparisons): none on a 6-input-LUT family. */
export const cmpProbe = (top, text, family, run) => probeComparisons(top, text, LUT4_FAMILIES.has(YOSYS_FAMILY[family]) ? YOSYS_FAMILY[family] : null, run,
  `read_verilog -lib ${SRL_CELLS_FILE}; `, { [SRL_CELLS_FILE]: SRL_CELLS });

/** Cells of a Yosys JSON netlist by type: { LUT4: 286, FDRE: 48, … } (the top module's). */
export function cellCounts(json, top) {
  const nl = typeof json === 'string' ? JSON.parse(json) : json;
  const mod = nl.modules[top] || Object.values(nl.modules).find(m => m.attributes?.top) || Object.values(nl.modules)[0];
  const counts = {};
  for (const c of Object.values(mod?.cells || {})) counts[c.type] = (counts[c.type] || 0) + 1;
  return counts;
}

/** The resources of the cell counts, as the Design Summary lists them. */
export function utilization(counts) {
  const sum = re => Object.entries(counts).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
  return {
    luts: sum(/^LUT[1-6]$/),
    flipFlops: sum(/^FD/),
    latches: sum(/^LD/),
    muxes: sum(/^MUXF[5-8]$/),
    carry: sum(/^(MUXCY|XORCY|CARRY4)$/),
    shiftRegisters: sum(/^SRL/),
    distributedRam: sum(/^RAM\d+X/),
    blockRam: sum(/^RAMB/),
    multipliers: sum(/^(MULT18X18|DSP48)/),
    clockBuffers: sum(/^BUFG/),
    dcms: sum(/^(DCM|PLL|MMCM)/),
    ios: sum(/^(IBUF|OBUF|IOBUF|OBUFT|IBUFG)/),
    cells: sum(/./),
  };
}

// Yosys messages that say nothing about the design, left out of the log and of the warnings:
// synth_xilinx prints "Shift register inference not yet supported for family xc3se" (and the
// other 4-input-LUT families) on every run, whatever the design (its shift registers become
// flip-flops). (Not -nosrl instead: that option also skips pmux2shiftx, which changes netlists.)
// Its block-RAM mapping (brams_map.v: ports of 64 data and 8 parity bits narrowed to the RAMB16's)
// prints "Resizing cell port <memory>.<i>.<j>.DI from 64 bits to 8 bits" for every block RAM it infers;
// the Spartan-6's (brams_xc3sda_map.v) likewise for the RAMB8BWER's and RAMB16BWER's DIADI … DOPBDOP, and a
// RAMB8BWER's address from 14 bits to 13 (its rule's abits 13, the 14th never used, #2045).
export const QUIET = [/^Warning: Shift register inference not yet supported for family \w+\.$/,
  /^Warning: Resizing cell port \S+\.\d+\.\d+\.(DI|DO|DIP|DOP)[AB]? from (64|8) bits to \d+ bits\.$/,
  /^Warning: Resizing cell port \S+\.\d+\.\d+\.(DIADI|DIBDI|DOADO|DOBDO|DIPADIP|DIPBDIP|DOPADOP|DOPBDOP) from (64|8) bits to \d+ bits\.$/,
  /^Warning: Resizing cell port \S+\.\d+\.\d+\.ADDR(AWRADDR|BRDADDR) from 14 bits to 13 bits\.$/];

/** The open synthesis's effort from a project's implementation properties (#282): its Optimization Effort,
 *  as XST's: High (optLevel 2) 'high', else (Normal, the default) 'normal'. */
export const synthEffort = impl => (String(impl?.optLevel) === '2' ? 'high' : 'normal');
/** The project's Optimization (#2470), of its two ISE properties: 'area' (Optimization Goal Area), 'speed' (Speed, Effort High),
 *  'fast' (Speed, Normal: every project made before it). */
export const synthGoal = impl => (/^area$/i.test(impl?.optMode || '') ? 'area' : String(impl?.optLevel) === '2' ? 'speed' : 'fast');
/** The ISE properties of an Optimization (XST's opt_mode and opt_level). */
export const GOAL_IMPL = { fast: { optMode: 'Speed', optLevel: 1 }, area: { optMode: 'Area', optLevel: 2 }, speed: { optMode: 'Speed', optLevel: 2 } };
/** Yosys's usual mapping alone, none of the mappings for speed: Optimization Fast's synthesis, and one of Area's two netlists (synth-area.js, #2470). */
export const FAST_SYNTH = { effort: 'normal', depth: false, speed: false, abc9: false, fsm: false, resynth: false, bdd: false, csel: false };

/**
 * Synthesize a design's flat Verilog: { text, top, warnings, shiftArrays, bitStarts, gates } (core/synth-front.js synthesisInput,
 * the HDL front end's part, which synthesizeOpen gives it for an elaborated design, #1674). run(args, files, onLine) runs Yosys and
 * resolves with its output files ({ name: text }), or rejects with an error whose `lines` holds
 * Yosys's messages. onLine receives Yosys's output line by line. depth (true): on the
 * 4-input-LUT families the design (mapped onto LUT4s alone) is mapped again with the wider functions
 * (LUT4_COSTS) and for logic depth (DEPTH_ABC), each netlist kept when better (DEPTH_RULE); r.depth says
 * what happened: { tried, kept, wide: { ns, luts, kept } of the mapping with the wider functions,
 * ns: [usual, depth-oriented] (criticalDelay), luts: [usual, depth-oriented] (usual: the mapping kept
 * of the two before), second: { ns, luts, kept } of the mapping balanced once more (DEPTH_ABC2), when
 * the depth-oriented one was kept, delays: { ns, luts, kept } of the same with the LUT delays (#78), third:
 * { ns, luts, kept } of the one balanced twice more with the LUT delays (DEPTH_ABC3, #52), lut4: { ns, luts, kept } of the
 * one balanced once more onto LUT4s alone (DEPTH_ABC2_LUT4 on LUT4_ONLY, #370), and
 * abc9: { ns, luts, kept } of ABC9's mapping onto LUT4s alone, kept when better than the netlist chosen (#377;
 * abc9: false leaves it out); each with its slices too, when it packs (sliceCount); muxf: { trees, ns, luts, slices,
 * kept } of the mapping with the wide multiplexers onto MUXF5 … MUXF7, when the usual run found some (#511), and sopb: { ns,
 * luts, slices, kept } of the mapping balanced as sums of products (DEPTH_SOPB, #654), made for a design deeper than
 * SOPB_RULE.levels at both efforts (at Normal kept by DEEP_RULE's gain too when the design gets none of High's mappings; sopb: n, with
 * depth false: that candidate alone for a design of more than n LUTs, Optimization Fast's, #370) }.
 * speed: { ns, luts, slices, kept } of the speedup's mapping (SPEED_ABC, #652), fold: { flipFlops, ns, luts, slices, kept } of
 * the mapping with the clock enables that end the critical path folded into D (#653), both from the netlist before the
 * LUT mapping, measured against the netlist chosen of the others, on both efforts (speed: false leaves them out); resynth:
 * { rounds, changed, ns, luts, slices, kept } of the netlist chosen of all of them with its critical LUTs made one level
 * shallower, their fan-out kept (#652, lut-resynth.js; resynth: false leaves it out); bdd: { rounds, cones, ns, luts,
 * slices, kept } of the netlist chosen of all (the memories' choice, #54, included) with the critical path's wide decodes
 * collapsed to BDDs and mapped again (#1360, synth-open-bdd.js; bdd: false leaves it out).
 * effort ('high'): 'normal', the synthesis's Optimization Effort Normal (#282), is one Yosys run, the
 * usual mapping alone (beside it the quiet search for the state machines fsm_detect refuses for their users, #652; no
 * other mapping tried: as depth false; but the critical path's remaps, #652, and the mapping with the
 * wider functions, r.depth.wide, measured against the netlist chosen of the others, #54; wide: false leaves it out), but for a design limited by its depth (#468:
 * deepDesign, its levels in r.depth.levels; r.depth.auto true), which gets High's mappings too, kept when deepRule.gain
 * (DEEP_RULE's) faster than Normal's own netlist (#611: r.depth.normal { ns, luts, kept: Normal's own kept }, r.depth.high { ns, luts }
 * of High's then), for a small design (SMALL_RULE: its usual mapping of SMALL_RULE.maxLuts LUTs at most), synthesized as at
 * High too, High's netlist kept when smallRule.gain (0: no slower) faster by the estimate than Normal's (r.depth.small { luts: the
 * usual mapping's, ns: [Normal's, High's], kept }; smallRule: SMALL_RULE, for tests), and for a design
 * with wide multiplexers (#511: their mapping onto MUXF5 … MUXF7, r.depth.muxf, at both efforts); a design
 * written as gates also has its adders' carry chains recovered (#77, #377), the faster netlist kept. At High a
 * design whose state machines of FSM_RULE.states states or more the init values keep out of Yosys's fsm is
 * synthesized once more with them one-hot (#539, synth-fsm.js), and at both efforts a design whose machines of as many
 * states fsm_detect refuses for their users alone (#652), that netlist kept when better by DEPTH_RULE:
 * r.depth.fsm { machines: [{ wire, states }], ns, luts, slices, kept } (fsm: false leaves it out, 'always' keeps it); at High
 * a design whose machines Yosys's fsm extracts itself (one-hot: a Verilog register without an initial value) once more with
 * them as written (#652), kept so too: r.depth.written { machines: [wire], ns, luts, slices, kept }. A design
 * whose usual run left memories written to in logic is synthesized once more with them as distributed RAM (#54, LUTRAM_COST),
 * High's mappings made from it (at Normal without them: its usual mapping and the one balanced onto LUT4s alone), its netlist
 * of fewest slices no slower than the one chosen kept: r.depth.lutram { memories, left (those still in logic), netlist (the
 * name of the candidate shown: usual, wide, depth, second, delays, third, lut4, abc9; null, the variant's own choice), ns,
 * luts, slices, kept } (lutram: false leaves it out). A design of DEPTH_RULE.maxLuts LUTs at most whose netlist has a carry chain of
 * CSEL_RULE.chain stages or more (longestCarryChain) is synthesized once more with its $alu cells that wide as carry-select
 * segments (#1361), kept when DEPTH_RULE.gain faster by the estimate with no more slices in proportion: r.depth.csel { chain, ns,
 * luts, slices, kept } (csel: false leaves it out). Last, the critical LUTs of the netlist chosen are made shallower once more,
 * their cones read through the MUXF5s (#652, muxf5Result): r.depth.muxf5 { rounds, changed, ns, luts, slices, kept }.
 */
export async function synthesizeVerilog(input, options = {}) {
  input = withBitStarts(input, options.family);
  if (input.recursive?.length) options = { ...options, run: tellRecursion(options.run, input.recursive) };
  const r = await chosenSynthesis(input, options);
  // the netlist chosen of all, its critical LUTs made shallower through its MUXF5s (#652): last, so that it changes no choice
  const { family = 'spartan3e', depth = true, speed = true, resynth = true } = options;
  // (then what reads a pin that a pad cell of the design drives on that cell's input buffer, #10882)
  return declaredPorts(await padsResult(depth && speed && resynth && LUT4_FAMILIES.has(YOSYS_FAMILY[family]) ? await muxf5Result(r, options) : r, input, options), input);
}

// synthesizeVerilog's synthesis, the choices between its candidates made
async function chosenSynthesis(input, options) {
  // (a top that Yosys's script cannot name: refused before any script, #3416)
  if (scriptTopError(input.top)) throw new Error(scriptTopError(input.top));
  // the comparisons with a constant to map as logic (#3097, synth-cmp.js): found once; the design synthesized with them so
  // and as before, side by side, the one cmpChoice keeps (cmp: false, none; a list, those, no choice)
  if (options.cmp !== undefined) return withCarrySelect(input, { ...options, cmp: options.cmp || null });
  const cmp = await cmpProbe(input.top, input.text, options.family || 'spartan3e', options.run);
  if (!cmp.length) return withCarrySelect(input, { ...options, cmp: null });
  const [base, cand] = await Promise.all([withCarrySelect(input, { ...options, cmp: null }), withCarrySelect(input, { ...options, cmp, onLine: () => {} }).catch(() => null)]);
  const measure = r => [criticalDelay(r.files[`${r.top}.json`], r.top), sliceCount(r.files[`${r.top}.json`], r.top)];
  return cmpChoice(base, cand, cmp.length, measure);
}

// synthesizeVerilog's synthesis but the choice of the comparisons as logic: the usual one, and the carry-select candidate
async function withCarrySelect(input, options) {
  const r = await synthesizeOnce(input, options);
  // a carry chain of CSEL_RULE.chain stages or more: synthesized again with carry-select segments (#1361), kept by DEPTH_RULE
  const { family = 'spartan3e', depth = true, csel = true } = options;
  const top = r.top, json = r.files[`${top}.json`];
  // (a design of DEPTH_RULE.maxLuts LUTs at most, as the depth-oriented mappings: a second synthesis of the largest takes minutes)
  const chain = csel && depth && LUT4_FAMILIES.has(YOSYS_FAMILY[family]) && json && r.util.luts <= DEPTH_RULE.maxLuts ? longestCarryChain(json, top) : 0;
  if (chain < CSEL_RULE.chain) return r;
  let c = null, failed = null;
  try { c = await synthesizeOnce(input, { ...options, onLine: () => {}, carrySelect: CSEL_RULE }); } catch (e) { failed = e.message; }
  const jc = c?.files[`${top}.json`];
  if (!jc) return { ...r, depth: { ...r.depth, csel: { chain, kept: false, ...(failed && { failed }) } } };
  const ns = [criticalDelay(json, top), criticalDelay(jc, top)], luts = [r.util.luts, c.util.luts], sl = [sliceCount(json, top), sliceCount(jc, top)];
  // (kept by its slices, the device's measure: DEPTH_RULE.gain faster, no more slices in proportion than it is faster; its
  // LUTs grow with the segments' second chains and multiplexers, more than keepDepth's LUT bound allows: the EPFL adder's
  // 171 -> 270 for 48 % faster by the estimate, 194 -> 231 slices)
  const info = { chain, ns: ns[1], luts: luts[1], slices: sl[1], kept: ns[1] <= ns[0] * (1 - DEPTH_RULE.gain) && sl.every(Number.isFinite) && sl[1] <= sl[0] * (2 - ns[1] / ns[0]) };
  return info.kept ? { ...c, depth: { ...c.depth, csel: info } } : { ...r, depth: { ...r.depth, csel: info } };
}

// synthesizeVerilog's synthesis but the carry-select candidate (carrySelect: CSEL_RULE when making it)
async function synthesizeOnce(input, { family = 'spartan3e', run, onLine = () => {}, depth = true, effort = 'high', abc9: withAbc9 = true, deepRule = DEEP_RULE, smallRule = SMALL_RULE, fsm: withFsm = true, speed: withSpeed = true, wide = true, resynth: withResynth = true, bdd: withBdd = true, lutram: withLutram = true, sopb: withSopb = false, carrySelect = null, cmp = null } = {}) {
  const { text, top, warnings = [], shiftArrays = [], gates: gateCount = 0 } = input;
  const lut4 = LUT4_FAMILIES.has(YOSYS_FAMILY[family]);
  const normal = effort === 'normal';
  const speed = withSpeed && depth && lut4;
  let tryDepth = !normal && depth && lut4;
  // (Normal: the design as it is before the LUT mapping written too, for High's mappings if it is deep)
  const opts = { ...((tryDepth || (normal && depth && lut4) || (withSopb !== false && lut4)) && { premap: PREMAP_FILE, ...(!depth && { muxCount: false }) }), ...(carrySelect && { csel: carrySelect }), ...(cmp?.length && { cmp }), ...(!lut4 && { roms: romsInLuts(text), starts: namesStarts(text) }) };
  const log = [];
  const quiet = l => QUIET.some(re => re.test(l));
  const line = l => { if (!quiet(l)) { log.push(l); onLine(l); } };
  // the usual mapping's run; at Normal made first, and given (its messages again) to whichever step needs it
  // (at High started beside the search for state machines, #539: a promise, its messages said when it is taken)
  let usual = null;
  const usualRun = (say) => {
    if (usual) {
      const u = usual;
      usual = null;
      return Promise.resolve(u.done).then(out => { for (const l of u.lines) say(l); return out; }, e => { for (const l of u.lines) say(l); throw e; });
    }
    return run(['-q', '-p', yosysScript(top, family, opts)], yosysFiles(top, text, opts), say);
  };
  // a design written as gates (#77): the first of its two runs, up to synth_xilinx's fine step (the coarse
  // netlist, its carry chains found there); at Normal started at once beside the usual run (#377)
  const gates = lut4 && gateCount >= GATE_MIN;
  const lines1 = [];
  const coarse = () => run(['-q', '-p', `read_verilog -lib ${SRL_CELLS_FILE}; read_verilog -sv ${top}_syn.v; ${splitCommands(top, family, opts)[0]}; ${TOP_ONLY}; write_json -selected ${CHAIN_FILE}`],
    yosysFiles(top, text, opts), l => { if (!quiet(l)) lines1.push(l); });
  const preRun = normal && gates ? coarse() : null;
  preRun?.catch(() => {});
  // High (#539): the state machines the init values keep out, found by a quiet run up to fsm (synth-fsm.js),
  // started at once, and, at both efforts, those fsm_detect refuses for their users alone, extracted by hand from its
  // netlist (#652); its failure leaves the design as it is
  const synth = `synth_xilinx -family ${YOSYS_FAMILY[family]} -ise -flatten -top ${top}`;
  const linesP = [];
  const probe = depth && lut4 && withFsm
    ? run(['-q', '-p', fsmProbeCommands(`read_verilog -lib ${SRL_CELLS_FILE}; read_verilog -sv ${top}_syn.v; `, synth)], yosysFiles(top, text, opts), l => { if (!quiet(l)) linesP.push(l); })
      .then(async out => {
        const pre = asText(out[FSM_PRE_FILE]);
        const forced = refusedForUsers(asText(out[FSM_DETECT_FILE]), top);
        // (the forced ones' codes from their own quiet run; when it fails, those of run 1 alone)
        const enc = forced.length
          ? await run(['-q', '-p', fsmForceCommands()], { [FSM_FORCED_FILE]: markWires(pre, forced, 'one-hot').il }, () => {})
            .then(o => asText(o[FSM_ENC_FILE]), () => null)
          : null;
        const all = enc === null ? fsmChosen(pre, asText(out[FSM_ENC_FILE])) : fsmChosen(pre, enc, undefined, forced);
        const machines = normal ? all.filter(m => forced.includes(m.wire)) : all;
        // (High: the machines the usual run makes one-hot itself, tried as written too, #652)
        const written = normal ? [] : fsmExtracted(pre, asText(out[FSM_DETECT_FILE]), top);
        return { out, machines, written, forced: machines.map(m => m.wire).filter(w => forced.includes(w)) };
      }, () => null)
    : null;
  if (probe && !normal) {
    const lines = [];
    usual = { lines, done: run(['-q', '-p', yosysScript(top, family, opts)], yosysFiles(top, text, opts), l => lines.push(l)) };
    usual.done.catch(() => {});
  }
  let deep = null;   // Normal: the usual mapping's levels of logic, and whether that is deep (#468)
  if (normal && depth && lut4) {
    const lines = [];
    const out = await run(['-q', '-p', yosysScript(top, family, opts)], yosysFiles(top, text, opts), l => lines.push(l));
    usual = { done: out, lines };
    const json = out[`${top}.json`];
    if (json) deep = { levels: logicLevels(json, top), deep: deepDesign(json, top, deepRule) };
    if (deep?.deep) tryDepth = true;
    // (a small design: synthesized as at Normal and as at High, the faster by the estimate kept, High's when no slower,
    // its messages said, #652)
    const luts = json ? utilization(cellCounts(json, top)).luts : Infinity;
    if (!deep?.deep && luts <= smallRule.maxLuts) {
      const both = { family, run, depth, abc9: withAbc9, deepRule, fsm: withFsm, speed: withSpeed, wide, resynth: withResynth, bdd: withBdd, lutram: withLutram, carrySelect, cmp };
      const linesN = [], linesH = [];
      // (side by side: Yosys runs in workers of their own)
      const [own, high] = await Promise.all([
        synthesizeOnce(input, { ...both, onLine: l => linesN.push(l), effort: 'normal', smallRule: { ...smallRule, maxLuts: -1 } }),
        synthesizeOnce(input, { ...both, onLine: l => linesH.push(l), effort: 'high' })]);
      const ns = [criticalDelay(own.files[`${top}.json`], top), criticalDelay(high.files[`${top}.json`], top)];
      const small = { luts, ns, kept: ns[1] <= ns[0] * (1 - (smallRule.gain ?? 0)) + 1e-9 };
      const pick = small.kept ? high : own;
      for (const l of small.kept ? linesH : linesN) onLine(l);
      return { ...pick, depth: { ...pick.depth, small } };
    }
  }
  const highMappings = !normal || !!deep?.deep;
  // a mapping (its run's output) and the depth-oriented ones, the faster kept (synth-open-depth.js)
  const { withDepth } = mountDepth({
    deepRule, depth, family, run, wide, withAbc9, withResynth, withSopb, log, normal, quiet, speed, top, tryDepth: () => tryDepth
  });

  // a design with logic written as gates: its carry chains (adders, comparators: carry-chain.js, #77)
  // made $alu cells between two runs of Yosys (up to synth_xilinx's fine step, the netlist rewritten, then on
  // from it); mapped both with and without them, the faster kept (as the depth-oriented mapping: a chain of
  // a comparator that then combines several bits at once, EPFL max, is slower). A design without such a
  // chain is synthesized as before, in one run. At effort Normal only an adder's chains of ADDER_MIN bits at
  // least (with their sums: the EPFL adder, 98 ns as gates, 17 ns on the carry chain), the usual run at once
  // beside the first one (#377): a design without them costs no more time (the EPFL multiplier's chains,
  // slower, kept out by the rule: 13 s more beside its usual run's 300).
  // (with machines to try one-hot, the usual netlist's messages are said once the choice is made)
  const fsmFound = probe && await probe;
  const machines = fsmFound?.machines.length ? fsmFound.machines : null;
  const written = fsmFound?.written.length ? fsmFound.written : null;
  // (the lines of the netlist kept, said once the encodings are chosen)
  const linesU = [];
  let said = linesU;
  const emit = machines || written ? l => { if (!quiet(l)) linesU.push(l); } : line;
  let res = null, chains = [];
  if (lut4 && gates) {
    // (Normal, not deep: an adder's chains only, its first run started beside the usual one, #377)
    const adders = !highMappings;
    const [, rest] = splitCommands(top, family, opts);
    // (at Normal, not deep, the usual run's netlist when the first one fails)
    const pre = await (preRun || coarse()).catch(e => { if (adders) return {}; throw e; });
    const rw = pre[CHAIN_FILE] ? rewriteCarryChains(asText(pre[CHAIN_FILE]), { top, ...(adders && { adders: true, minChain: ADDER_MIN }) }) : { chains: [] };
    if (rw.chains.length) {
      const linesC = [], linesN = [];
      // (both at once, #86)
      const [resC, resN] = await Promise.all([
        run(['-q', '-p', `read_verilog -lib -specify +/xilinx/cells_sim.v; read_verilog -lib +/xilinx/cells_xtra.v; read_verilog -lib ${SRL_CELLS_FILE}; read_json ${CHAIN_FILE}; hierarchy -top ${top}; ${rest}; ${outputs(top)}`],
          { ...yosysFiles(top, text, opts), [CHAIN_FILE]: JSON.stringify(rw.json) }, l => { if (!quiet(l)) linesC.push(l); }).then(outC => withDepth(outC, () => {}, linesC)),
        usualRun(l => { if (!quiet(l)) linesN.push(l); }).then(outN => withDepth(outN, () => {}, linesN)),
      ]);
      const measure = r => ({ ns: r.ns, luts: utilization(r.cells).luts, slices: r.slices() });
      const withChains = keepChains(measure(resN), measure(resC), { linesN, linesC });
      if (withChains) { chains = rw.chains; for (const l of [...lines1, ...linesC]) emit(l); res = resC; }
      else { for (const l of linesN) emit(l); res = resN; }
    }
  }
  if (!res) res = machines || written ? await withDepth(await usualRun(emit), () => {}, linesU) : await withDepth(await usualRun(line), line, [...log]);
  const memories = res.memories || 0;
  if (machines) {
    // the machines one-hot (#539): marked, extracted and re-encoded, their new power-up codes written back, the
    // rest of the script and High's mappings from that netlist; kept when better than the usual one by DEPTH_RULE
    const linesF = [...linesP];
    // (Yosys's warning on the machines marked by hand, #652, not said: the rule decides)
    const say = quietForced(l => { if (!quiet(l)) linesF.push(l); }, top, fsmFound.forced);
    let resF = null, failed = null;
    try {
      const { il } = markWires(asText(fsmFound.out[FSM_PRE_FILE]), machines.map(m => m.wire), 'one-hot');
      const out2 = await run(['-q', '-p', fsmExtractCommands()], { [FSM_MARKED_FILE]: il }, say);
      const inits = fsmInits(machines, asText(out2[FSM_ENC_FILE]));
      const cmds = synthCommands(top, family, opts), first = `${memorySteps(synth, memoryOpts(YOSYS_FAMILY[family], opts))}; `;
      if (inits && cmds.startsWith(first)) {
        const out3 = await run(['-q', '-p', `${cmpStep(fsmRestCommands(synth, cmds.slice(first.length)), opts.cmp)}; ${outputs(top)}`],
          { ...yosysFiles(top, text, opts), [FSM_POST_FILE]: setInits(asText(out2[FSM_POST_FILE]), { ...inits, ...oldStateInits(machines, asText(out2[FSM_POST_FILE])) }) }, say);
        resF = await withDepth(out3, () => {}, linesF);
      }
    } catch (e) { failed = e.message; }
    const lutsOf = r => utilization(r.cells).luts;
    const kept = !!resF && (withFsm === 'always' || keepDepth([res.ns, resF.ns], [lutsOf(res), lutsOf(resF)], DEPTH_RULE, [res.slices(), resF.slices()]));
    const fsmInfo = { machines: machines.map(({ wire, states }) => ({ wire, states })), ns: resF?.ns ?? null, luts: resF ? lutsOf(resF) : null, slices: resF ? resF.slices() : null, kept };
    if (kept) { res = resF; chains = []; said = linesF; }
    if (failed) {
      fsmInfo.failed = failed;
      said.push(`Warning: the one-hot encoding of the state machines failed (${failed}): the usual encoding is kept`);
    }
    res.info.fsm = fsmInfo;
  }
  if (written) {
    // the machines the usual run makes one-hot itself, as written (#652, synth-fsm.js fsmExtracted): marked
    // fsm_encoding "none", the rest of the script and High's mappings from that netlist; kept when better by DEPTH_RULE
    const linesW = [...linesP], say = l => { if (!quiet(l)) linesW.push(l); };
    try {
      const out2 = await run(['-q', '-p', fsmExtractCommands()], { [FSM_MARKED_FILE]: markWires(asText(fsmFound.out[FSM_PRE_FILE]), written, 'none').il }, say);
      const cmds = synthCommands(top, family, opts), first = `${memorySteps(synth, memoryOpts(YOSYS_FAMILY[family], opts))}; `;
      if (cmds.startsWith(first)) {
        const out3 = await run(['-q', '-p', `${cmpStep(fsmRestCommands(synth, cmds.slice(first.length)), opts.cmp)}; ${outputs(top)}`], { ...yosysFiles(top, text, opts), [FSM_POST_FILE]: asText(out2[FSM_POST_FILE]) }, say);
        const resW = await withDepth(out3, () => {}, linesW), luts = r => utilization(r.cells).luts;
        // (by DEPTH_RULE, and by its gain or its area at least: picorv32's, as fast by the estimate and 8 LUTs fewer, routed 8 % slower)
        const n = [res.ns, resW.ns], l = [luts(res), luts(resW)], k = [res.slices(), resW.slices()], less = x => x[1] <= x[0] * (1 - DEPTH_RULE.area);
        const kept = withFsm === 'always' || (keepDepth(n, l, DEPTH_RULE, k) && (n[1] <= n[0] * (1 - DEPTH_RULE.gain) || less(l) || less(k)));
        res.info.written = { machines: written, ns: resW.ns, luts: luts(resW), slices: resW.slices(), kept };
        if (kept) { res = { ...resW, info: { ...resW.info, fsm: res.info.fsm, written: res.info.written } }; chains = []; said = linesW; }
      }
    } catch { /* (an optional candidate: the netlist chosen above kept) */ }
  }
  if (machines || written) for (const l of said) line(l);
  if (withLutram && memories && (highMappings || (depth && lut4))) {
    // the memories as distributed RAM (#54, LUTRAM_COST), when the usual run left some to logic: the design synthesized
    // again so and, when that took some of them, High's mappings from its netlist (at Normal, a design that gets none
    // of them: its usual mapping and the one balanced onto LUT4s alone, High's smallest balancing, #370). A mapping for size: of its
    // netlists, those kept by DEPTH_RULE against the netlist chosen and no slower than it by the estimate (the rule's
    // slack), the one with the fewest slices; else its own choice, when better by DEPTH_RULE (the T80: the second
    // balancing chosen, 10 % faster by the estimate than the one onto LUT4s alone and 17 % more slices, routed
    // slower by trce, 21.10 ns against 20.36)
    const linesR = [];
    let resR = null, left = null, failed = null;
    try {
      const outR = await run(['-q', '-p', yosysScript(top, family, { ...opts, lutram: true })], yosysFiles(top, text, opts), l => { if (!quiet(l)) linesR.push(l); });
      left = logicMemories(outR);
      if (left !== null && left < memories && highMappings) resR = await withDepth(outR, () => {}, linesR, { measured: true });
      else if (left !== null && left < memories) {
        const linesB = [];
        const outB = await run(['-q', '-p', `${remapCommands(top, family, { luts: LUT4_ONLY })}; ${outputs(top)}`], { [PREMAP_FILE]: asText(outR[PREMAP_FILE]), [DEPTH_ABC_FILE]: DEPTH_ABC2 },
          l => { if (!quiet(l)) linesB.push(l); });
        const measure = (name, o, lines) => {
          const j = o[`${top}.json`], c = cellCounts(j, top);
          return { name, out: o, lines, cells: c, ns: criticalDelay(j, top), luts: utilization(c).luts, slices: sliceCount(j, top) };
        };
        const pool = [measure('usual', outR, []), ...(outB[`${top}.json`] ? [measure('lut4', outB, linesB)] : [])];
        resR = { chosen: outR, cells: pool[0].cells, info: res.info, ns: pool[0].ns, slices: () => pool[0].slices, pool };
      }
    } catch (e) { failed = e.message; }
    const lutsOf = r => utilization(r.cells).luts;
    const keeps = c => keepDepth([res.ns, c.ns], [lutsOf(res), c.luts], DEPTH_RULE, [res.slices(), c.slices]);
    const own = resR && { name: null, out: resR.chosen, lines: [], cells: resR.cells, ns: resR.ns, luts: lutsOf(resR), slices: resR.slices() };
    const pick = !resR ? null : resR.pool.filter(c => Number.isFinite(c.slices) && c.ns <= res.ns * (1 + DEPTH_RULE.slack) && keeps(c))
      .sort((x, y) => x.slices - y.slices)[0] || (keeps(own) ? own : null);
    const shown = pick || own;
    const lutram = { memories, left, netlist: shown?.name ?? null, ns: shown?.ns ?? null, luts: shown?.luts ?? null, slices: shown?.slices ?? null, kept: !!pick };
    if (pick) {
      if (res.info.fsm) resR.info.fsm = res.info.fsm;
      res = { ...resR, chosen: pick.out, cells: pick.cells, ns: pick.ns, slices: () => pick.slices };
      chains = [];
      for (const l of [...linesR, ...pick.lines]) if (/^Warning:/.test(l) && !log.includes(l)) line(l);
    }
    if (failed) {
      lutram.failed = failed;
      line(`Warning: the memories as distributed RAM could not be mapped (${failed}): the netlist chosen before is kept`);
    }
    res.info.lutram = lutram;
  }
  // the critical path's wide decodes of the netlist chosen of all collapsed and mapped again (#1360, synth-open-bdd.js):
  // the T80's register file in distributed RAM is only chosen above, after withDepth's candidates
  const sayOnce = l => { if (!log.includes(l)) line(l); };
  const b = await bddStage({ run, speed, top, withBdd }, { chosen: res.chosen, cells: res.cells, info: res.info, slices: j => sliceCount(j, top), sayNew: sayOnce });
  if (b.chosen !== res.chosen) res = { ...res, chosen: b.chosen, cells: b.cells };
  const { chosen, cells, info } = res;
  if (deep) Object.assign(info, { levels: deep.levels, auto: deep.deep });
  const files = { [`${top}_syn.v`]: text, [`${top}.json`]: chosen[`${top}.json`], [`${top}_yosys.v`]: chosen[`${top}_yosys.v`] || '', [`${top}_stat.txt`]: chosen[`${top}_stat.txt`] || '' };
  // (a shift-chain array read at a variable tap is made flip-flops on purpose, then SRL16Es: Yosys's
  // "Replacing memory \m with list of registers" says nothing to the user there, #5)
  const expected = l => shiftArrays.some(n => l.startsWith(`Warning: Replacing memory ${n} with list of registers.`));
  const result = { top, files, cells, util: utilization(cells), warnings: [...warnings, ...log.filter(l => /^Warning:/.test(l) && !expected(l))], log, depth: info, chains };
  // (Normal, a deep design: High's mappings kept only when DEEP_RULE.gain faster than Normal's own netlist, #611;
  // else that one, its levels and the time High's took said)
  if (deep?.deep) {
    const plain = await synthesizeOnce(input, { family, run, depth: false, effort, abc9: withAbc9, carrySelect, cmp });
    const ns = [criticalDelay(plain.files[`${top}.json`], top), criticalDelay(files[`${top}.json`], top)];
    info.normal = { ns: ns[0], luts: plain.util.luts, kept: !(ns[1] <= ns[0] * (1 - deepRule.gain)) };
    if (info.normal.kept) return { ...plain, depth: { ...plain.depth, levels: deep.levels, auto: true, high: { ns: ns[1], luts: result.util.luts }, normal: info.normal } };
  }
  return result;
}

