// What Check Syntax's lines say of a design (its size) and of its Verilog files' SystemVerilog: out of core/hdl-check.js
// (which exports them still), so that the page's start-up has them without the design checks (#9697).

/** An elaborated design's size, as its lines say it (#5222: one of each singular): "4 signals, 1 process". */
export const designSize = (design) => {
  const n = (k, w) => `${k} ${w}${k === 1 ? '' : (w === 'process' ? 'es' : 's')}`;
  return `${n(design.signals.length, 'signal')}, ${n(design.procs.length, 'process')}`;
};

/** A Verilog file's (.v) SystemVerilog constructs (#8034): a warning at the first of each, its file to be renamed .sv
 *  (the parser reads them, Yosys's read_verilog -sv too, but ISE, Vivado and other tools read a .v as Verilog-2001). */
export function svInVerilog(path, parsed) {
  if (!/\.v$/i.test(path) || !parsed?.sv) return [];
  return parsed.sv.map(({ what, line }) => ({ severity: 'warning', file: path, line, col: 1, tool: 'Silinx',
    message: `SystemVerilog construct '${what}' in a Verilog file: rename it .sv` }));
}

/** The Verilog files' SystemVerilog of a compiled library (#8034): Check Syntax's of a project (its sources'). */
export const svInVerilogFiles = (lib) => (lib?.parsed || []).flatMap(p => svInVerilog(p.file, p));
