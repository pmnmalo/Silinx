// Which of the design's ports is the pin of a pad cell when several are one net (`output r, output io`, the cell on io, `assign r = io`): the
// netlist after Yosys has one net for all of them, so the design's text says it: the net at the cell's pin, then the plain copies of it, step
// by step, to the first that reaches one of the ports (#10899).
const NET = String.raw`(\\\S+(?=\s)|[A-Za-z_][\w$]*)\s*(?:\[(\d+)\])?`;
const COPY = new RegExp(String.raw`^\s*(?:assign\s+)?${NET}\s*<?=\s*${NET}\s*;`, 'gm');
const bare = n => n.replace(/^\\/, '');

/** The connections of the instances named `cell` in the text: what is between their parentheses. */
function* connections(text, cell) {
  for (let at = text.indexOf(cell); at >= 0; at = text.indexOf(cell, at + 1)) {
    const list = /\s*\(([^;]*)\)\s*;/y;
    list.lastIndex = at + cell.length;
    const m = (at === 0 || /[\s)\\]/.test(text[at - 1])) && list.exec(text);
    if (m) yield m[1];
  }
}

/** The port of `ports` ({ port, k: its bit }) nearest to the pin `pin` of the instance `cell` in the Verilog `text`; null: not known. */
export function padPort(text, cell, pin, ports) {
  const onPin = new RegExp(String.raw`\.${pin}\s*\(\s*${NET}\s*\)`);
  let net = null;
  for (const conns of connections(text, cell)) net ??= onPin.exec(conns);
  if (!net) return null;
  const copies = [...text.matchAll(COPY)].map(([, to, i, from, j]) => ({ to: bare(to), i, from: bare(from), j }));
  const seen = new Set();
  // (a net: its name and its bit, no bit for a whole one)
  for (let level = [{ n: bare(net[1]), i: net[2] }]; level.length;) {
    const found = ports.find(p => level.some(x => x.n === p.port && Number(x.i ?? 0) === p.k));
    if (found) return found;
    const next = [];
    for (const x of level) for (const c of copies) {
      if (c.from !== x.n || (c.j !== undefined && Number(c.j) !== Number(x.i ?? 0))) continue;
      // (a bit of the net copied: to the bit written; the whole net: bit for bit)
      const to = { n: c.to, i: c.j === undefined ? (x.i ?? c.i) : c.i }, key = `${to.n}[${to.i ?? 0}]`;
      if (!seen.has(key)) { seen.add(key); next.push(to); }
    }
    level = next;
  }
  return null;
}
