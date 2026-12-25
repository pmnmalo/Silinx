// A net that the netlist drives twice (#10415). Yosys warns, "multiple conflicting drivers for top.\y:", and goes on: in a
// design with a tri-state it is how its bus looks to Yosys; in one with none the netlist is not the design's, and the flow
// stops (open-flow-core.js). A signal driven twice in the source is refused before, with its lines (core/synth-front.js).

// a tri-state in the flat Verilog given to Yosys: a z constant, an inout, a cell with an enable of its output
const TRISTATE = /\binout\b|'s?[bhd][0-9a-fx_]*z|\b(?:[IO]*BUFT|BUFE|OBUFT?DS|IOBUF\w*|TBUF|BBUF?|OBZ\w*|SB_IO\w*|TRELLIS_IO|CC_TOBUF|CC_IOBUF|bufif[01]|notif[01])\b/i;

/** The nets of the kept netlist driven twice by Yosys's warnings (`text`: the flat Verilog), their names as in the design,
 *  its own internal ones ($…) only when there is no other; [] when the design has a tri-state. */
export function netsDrivenTwice(text, warnings) {
  if (TRISTATE.test(text)) return [];
  const names = warnings.flatMap(w => /^Warning: multiple conflicting drivers for [^.]+\.(.+?):?$/.exec(w)?.[1] ?? []);
  const own = names.filter(n => n.startsWith('\\')).map(n => n.slice(1).replace(/ (?=\[)/, ''));
  return [...new Set(own.length ? own : names)];
}

/** The error for these nets, the first three named. */
export const twiceMessage = nets => (nets.length === 1 ? `the net '${nets[0]}' of the netlist is driven twice`
  : `${nets.length} nets of the netlist are driven twice, ${nets.slice(0, 3).map(n => `'${n}'`).join(', ')}${nets.length > 3 ? '…' : ''}`) + ', in a design with no tri-state: the netlist is not the design\'s';
