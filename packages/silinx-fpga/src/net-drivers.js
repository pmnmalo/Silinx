// A net that the netlist drives twice (#10415). Yosys warns, "multiple conflicting drivers for top.\y:", and goes on: of a net
// that a tri-state drives it is how its bus looks to Yosys; of another (#11344), or in a design with no tri-state, the netlist is
// not the design's, and the flow stops (open-flow-core.js). A signal driven twice in the source is refused before, with its lines
// (core/synth-front.js).

// a tri-state in the flat Verilog given to Yosys: a z constant, an inout, a cell with an enable of its output
const TRISTATE = /\binout\b|'s?[bhd][0-9a-fx_]*z|\b(?:[IO]*BUFT|BUFE|OBUFT?DS|IOBUF\w*|TBUF|BBUF?|OBZ\w*|SB_IO\w*|TRELLIS_IO|CC_TOBUF|CC_IOBUF|bufif[01]|notif[01])\b/i;
const Z = /'s?[bhdo]?[0-9a-fx_?]*z/i;
const NAME = /\\\S+|[A-Za-z_$][\w$]*/g, namesIn = s => (s.match(NAME) ?? []).map(n => n.replace(/^\\/, ''));
const DECLARATION = /^\s*(?:\(\*.*?\*\)\s*)*(?:module|input|output|wire|tri|reg|logic|integer|genvar|parameter|localparam|typedef|function|endmodule)\b/;

// where a statement's own assignment is in the text s (an escaped name's = is its name's): the first operator as deep in
// parentheses as its end, so not one of a condition before it, a for's header or an expression; or -1
function assignmentAt(s) {
  const at = [];
  let depth = 0;
  for (const m of s.matchAll(/\\\S+|"(?:[^"\\]|\\.)*"|[()]|[=!]==?|<=|>=|=/g)) {
    if (m[0] === '(') depth++; else if (m[0] === ')') depth--;
    else if (m[0] === '=' || m[0] === '<=') at.push([m.index, depth]);
  }
  return at.find(([, d]) => d === depth)?.[0] ?? -1;
}

/** The names of the nets in the flat Verilog `text` that a tri-state may drive, or that may be one net with such a net: an inout,
 *  one given a z, one on a cell, and a copy of one of these outside a clocked block. More than there are, never fewer. */
function tristateNets(text) {
  const nets = new Set(), copies = [];
  for (const m of text.matchAll(/\binout\b([^;)]*)/g)) for (const n of namesIn(m[1].split(/\b(?:input|output)\b/)[0])) nets.add(n);
  let clocked = false;
  for (const s of text.replace(/\/\/.*|\/\*[^]*?\*\//g, '').split(/;/)) {
    // (the clock of the block that the statement is in: an always's with an edge, till the next one)
    for (const m of s.matchAll(/\balways\w*\b\s*(?:@\s*(?:\(([^()]*)\)|\*))?|\b(?:assign|initial)\b/g)) clocked = /\b(?:pos|neg)edge\b/.test(m[1] ?? '');
    const at = assignmentAt(s);
    if (at < 0) { if (!DECLARATION.test(s)) for (const m of s.matchAll(/\.\s*(?:\\\S+\s|[\w$]+)\s*\(([^]*?)\)\s*(?=[,)]|$)/g)) for (const n of namesIn(m[1])) nets.add(n); continue; }
    const to = /(?:\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}|(?:\\\S+|[A-Za-z_$][\w$]*)\s*(?:\[[^[\]]*(?:\[[^[\]]*\][^[\]]*)*\]\s*)*)\s*$/.exec(s.slice(0, at))?.[0] ?? s.slice(0, at);
    const from = s.slice(at);
    if (Z.test(from)) for (const n of namesIn(to)) nets.add(n);
    else if (!clocked) copies.push([namesIn(to), namesIn(from)]);
  }
  for (let more = true; more;) {
    more = false;
    for (const [to, from] of copies) if (from.some(n => nets.has(n))) for (const n of to) if (!nets.has(n)) { nets.add(n); more = true; }
  }
  return nets;
}

/** The nets of the kept netlist driven twice by Yosys's warnings (`text`: the flat Verilog), their names as in the design, its own
 *  internal ones ($…) only when there is no other. In a design with a tri-state, those alone that none can drive: nets that the
 *  text assigns, by name. */
export function netsDrivenTwice(text, warnings) {
  const names = warnings.flatMap(w => /^Warning: multiple conflicting drivers for [^.]+\.(.+?):?$/.exec(w)?.[1] ?? []);
  if (!names.length) return [];
  const own = [...new Set(names.filter(n => n.startsWith('\\')).map(n => n.slice(1).replace(/ (?=\[)/, '')))];
  if (!TRISTATE.test(text)) return own.length ? own : [...new Set(names)];
  if (!own.length) return [];
  const nets = tristateNets(text), all = new Set(namesIn(text)), base = n => n.replace(/\[\d+(?::\d+)?\]$/, '');
  return own.filter(n => [n, base(n)].some(x => all.has(x)) && ![n, base(n)].some(x => nets.has(x)));
}

/** The error for these nets, the first three named; `text`: the flat Verilog, as netsDrivenTwice's. */
export const twiceMessage = (nets, text = '') => (nets.length === 1 ? `the net '${nets[0]}' of the netlist is driven twice`
  : `${nets.length} nets of the netlist are driven twice, ${nets.slice(0, 3).map(n => `'${n}'`).join(', ')}${nets.length > 3 ? '…' : ''}`)
  + (TRISTATE.test(text) ? ', by no tri-state: the netlist is not the design\'s' : ', in a design with no tri-state: the netlist is not the design\'s');
