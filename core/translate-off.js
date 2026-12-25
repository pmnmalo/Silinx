// What synthesis does not read (#3901): the lines between `synthesis translate_off` and `synthesis translate_on` (also
// `pragma` and `synopsys`, in a VHDL `--` or a Verilog `//` comment), as XST skips them; the simulation reads them. The
// Silinx toolchain's front end (core/synth-front.js flowFrontEnd, web/js/implement.js) compiles the sources so: each
// such line blanked, the others kept where they are (the messages' line numbers the file's). A digital circuit's HDL
// (core/circuit-hdl.js) keeps its simulation's model there. Verify reads them so too (#9837). Isomorphic module.

const PRAGMA = /(?:--|\/\/)\s*(?:synthesis|pragma|synopsys)\s+translate_(off|on)\b/i;

/** The text as synthesis reads it: the lines from a translate_off to its translate_on (both included) blanked. */
export function synthesisText(text) {
  const lines = String(text ?? '').split('\n');
  let off = false;
  return lines.map((l) => {
    const m = PRAGMA.exec(l);
    if (m) { const was = off; off = m[1].toLowerCase() === 'off'; return was || off ? '' : l; }
    return off ? '' : l;
  }).join('\n');
}

/** The HDL sources ([{ path, lang, text, … }]) as synthesis reads them: those with a translate_off, blanked so. */
export const synthesisSources = (srcs) => srcs.map((s) => (PRAGMA.test(String(s.text ?? '')) ? { ...s, text: synthesisText(s.text) } : s));

/** Whether a line (1-based) of the text is one that synthesis does not read (#9692: its processes, no design check's). */
export function synthesisSkips(text) {
  if (!PRAGMA.test(String(text ?? ''))) return () => false;
  const lines = String(text).split('\n'), kept = synthesisText(text).split('\n');
  return (line) => !!lines[line - 1]?.trim() && !kept[line - 1];
}

/** Whether a line (1-based) of a Verilog text is in a branch that only the simulation compiles (#10415): that of an `ifdef
 *  whose macro is defined between translate_off and translate_on alone, as a digital circuit's model. */
export function simulationBranch(text) {
  if (!PRAGMA.test(String(text ?? ''))) return () => false;
  const names = (s) => new Set([...s.matchAll(/^\s*`define\s+(\w+)/gm)].map((m) => m[1]));
  const kept = names(synthesisText(text)), only = new Set([...names(String(text))].filter((n) => !kept.has(n)));
  if (!only.size) return () => false;
  const open = [], sim = new Set();   // open: { own: the macro is the simulation's, on: this branch is where it is defined }
  String(text).split('\n').forEach((l, i) => {
    const m = /^\s*`(ifdef|ifndef|elsif|else|endif)\b\s*(\w*)/.exec(l), top = open[open.length - 1];
    if (!m) { if (open.some((o) => o.own && o.on)) sim.add(i + 1); return; }
    if (m[1] === 'endif') open.pop();
    else if (m[1] === 'else') { if (top) top.on = !top.on; }
    else if (m[1] === 'elsif') { if (top) Object.assign(top, { own: only.has(m[2]), on: true }); }
    else open.push({ own: only.has(m[2]), on: m[1] === 'ifdef' });
  });
  return (line) => sim.has(line);
}
