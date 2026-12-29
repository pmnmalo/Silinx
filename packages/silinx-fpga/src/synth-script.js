// Silinx toolchain - a family's synthesis by a Yosys script of its own (#2386): the flat Verilog read, the family's
// commands (its synth_*, its cells' library), the netlist written as synth-open.js writes it (outputs: the JSON, the
// Verilog, the statistics). A back end without a synthesis of its own (synth-open.js synthesizeVerilog for the Xilinx
// families) is given one: scriptSynthesis({ script }) is synthesizeVerilog's signature and result, without its mappings.
import { cellCounts, outputs } from './synth-open.js';
import { asText } from './synth-open-yosys.js';
import { scriptTopError } from './top-name.js';
import { padsScripted } from './pad-readers.js';
import { declaredPorts } from './nextpnr-ports.js';

/** Yosys's generic cells counted as the Design Summary's resources: its LUTs ($lut), flip-flops, latches and the rest. */
export function genericUtilization(counts) {
  const sum = re => Object.entries(counts).reduce((n, [t, k]) => n + (re.test(t) ? k : 0), 0);
  return { luts: sum(/^\$lut$/), flipFlops: sum(/^\$_(S?DFFE?|DFFSRE?|ALDFFE?)_/), latches: sum(/^\$_(DLATCH|SR)_/), ios: 0, cells: sum(/./) };
}

// (a black box to the synthesis, which leaves its net alone, and Yosys's three-state buffer after it)
const OFF = 'silinx_off_buffer';
const withOffBuffers = (text, idle) => `${text.replace(/\nendmodule\s*$/, () => `\n${idle.map(({ port, bit }, i) => `  ${OFF} ${OFF}_${i} (.A(1'b0), .E(1'b0), .Y(\\${port} [${bit}]));`).join('\n')}\nendmodule\n`)}
(* blackbox *) module ${OFF}(input A, input E, output Y); endmodule
`;

/**
 * The synthesis of a script: script(top, opts) -> the Yosys commands after the flat module is read (e.g. `synth -flatten -top
 * ${top}`; opts: the synthesis's options, and text: the flat Verilog); files: what the script reads besides ({ name: text }); utilization(counts): the resources of the netlist's
 * cells (genericUtilization); quiet: the RegExps of Yosys's messages that say nothing about the design; pads: the family's pad cells (pad-cells.js), what
 * reads a pin beside its pad cell read through it (#10899); offBuffers: its synthesis drops the bits of an inout bus that nothing drives (abc9 gives them 0):
 * each of the input's `idle` gets a three-state buffer that is always off (#11647). Returns
 * async (input, { run, onLine }) -> { top, files, cells, util, warnings, log }.
 */
export function scriptSynthesis({ script, files = {}, utilization = genericUtilization, quiet = [], pads = null, offBuffers = false }) {
  if (typeof script !== 'function') throw new Error('a synthesis script needs script(top)');
  return async (input, opts = {}) => {
    const { run, onLine = () => {} } = opts;
    const { text, top, warnings = [] } = input;
    if (scriptTopError(top)) throw new Error(scriptTopError(top));   // (#3416)
    const log = [], off = offBuffers && input.idle?.length;
    const out = await run(['-q', '-p', `read_verilog -sv ${top}_syn.v; ${script(top, { ...opts, text })}; ${off ? `chtype -set $_TBUF_ t:${OFF}; ` : ''}${outputs(top)}`], { ...files, [`${top}_syn.v`]: off ? withOffBuffers(text, input.idle) : text },
      l => { if (!quiet.some(re => re.test(l))) { log.push(l); onLine(l); } });
    const json = asText(out[`${top}.json`]);
    const cells = cellCounts(json, top);
    const r = {
      top, cells, util: utilization(cells), log, warnings: [...warnings, ...log.filter(l => /^Warning:/.test(l))],
      files: { [`${top}_syn.v`]: text, [`${top}.json`]: json, [`${top}_yosys.v`]: asText(out[`${top}_yosys.v`]), [`${top}_stat.txt`]: asText(out[`${top}_stat.txt`]) },
    };
    return declaredPorts(pads ? await padsScripted(r, input, opts, pads, utilization) : r, input);
  };
}
