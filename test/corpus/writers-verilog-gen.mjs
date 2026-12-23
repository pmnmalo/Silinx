// Random Verilog modules for the writers' comparisons (#9760): one output, given by an assignment, by a combinational
// block or by a register (if, case, casez, a loop, bits and parts of the output written), over inputs of several widths
// and signs. VlogHammer's own families (test/corpus/vloghammer-gen.mjs), which have expressions alone, are the other half
// of the Verilog designs. A generator of choices (test/corpus/writers-lib.mjs): verilogModule(d) -> { text, … }.
import { generate, moduleText, reductions, moduleSize, exprText } from './vloghammer-gen.mjs';
import { designOfDraws } from './writers-lib.mjs';

const INS = [['a', 8, 0], ['b', 8, 0], ['c', 5, 1], ['d', 13, 1], ['e', 1, 0], ['f', 33, 0], ['g', 16, 1], ['h', 3, 0]];
const range = (w) => (w === 1 ? '' : `[${w - 1}:0] `);

/** An expression: at most `depth` operators deep. d.tame (three designs of four): no condition, reduction or ?: as an
 *  operand of arithmetic, which the translator to VHDL refuses: most designs would be refused for one of them. */
function expr(d, depth) {
  const ex = () => expr(d, depth - 1);
  return d.span(() => {
    const k = depth <= 0 ? 0 : d(d.tame ? 17 : 24);
    if (k < 3) return atom(d);
    if (k < 9) return `(${ex()} ${d.pick(['+', '-', '*'])} ${ex()})`;
    // (a divisor that is never 0: the simulator's x)
    if (k < 10) return `(${ex()} ${d.pick(['/', '%'])} ${d.tame ? d.pick(["3'd5", "4'd8", '7']) : `(${ex()} | 1'b1)`})`;
    if (k < 12) return `(${ex()} ${d.pick(['<<', '>>', '<<<', '>>>'])} ${d.pick(['h', '2', '(h + 1)', ...(d.tame ? [] : ['e', 'c[2:0]'])])})`;
    if (k < 14) return `(${ex()} ${d.pick(['&', '|', '^', '~^'])} ${ex()})`;
    if (k < 15) return `(${d.pick(['~', '-'])}(${ex()}))`;
    if (k < 16) return `$${d.pick(['unsigned', 'signed'])}(${ex()})`;
    if (k < 17) return d(2) ? `{${d.pick(['a', 'b[3:0]', 'c', 'e', "3'd5"])}, ${d.pick(['h', 'd', 'f[32:30]', 'g'])}}` : `{${1 + d(3)}{${d.pick(['e', 'c', 'h', "2'b10"])}}}`;
    if (k < 19) return cond(d, depth);
    if (k < 21) return `(${cond(d, depth - 1)} ? ${ex()} : ${ex()})`;
    return `(${d.pick(['!', '&', '|', '^', '~&', '~|', '~^'])}(${ex()}))`;
  });
}
function cond(d, depth) {
  return d.span(() => {
    const k = depth <= 0 ? 0 : d(d.tame ? 5 : 6);
    if (k < 4) return `(${expr(d, depth - 1)} ${d.pick(['==', '!=', '<', '<=', '>', '>='])} ${expr(d, depth - 1)})`;
    if (k < 5) return `(${cond(d, depth - 1)} ${d.pick(['&&', '||'])} ${cond(d, depth - 1)})`;
    return expr(d, depth - 1);
  });
}
/** A whole right-hand side: an expression, or a ?: of two. */
const value = (d, depth) => (d(5) < 4 ? expr(d, depth) : `${cond(d, depth - 1)} ? ${expr(d, depth - 1)} : ${expr(d, depth - 1)}`);

function atom(d) {
  const [name, w] = d.pick(INS), k = d(12);
  if (k === 6 && w > 1) { const lo = d(w), hi = lo + d(w - lo); return `${name}[${hi}:${lo}]`; }
  if (k === 7 && w >= 8) return `${name}[h]`;
  if (k === 8 && w > 8 && !d.tame) return `${name}[h +: ${1 + d(4)}]`;
  if (k === 9) return `${1 + d(9)}'${d.pick(['', 's'])}h${d(2)}`;
  if (k >= 10) return d.pick(['1', '0', '5', "'d3", "4'sb1000", "8'shff", "3'd7", "16'hbeef", "'h1ff"]);
  return name;
}

/** A statement that writes v (12 bits), blocking. */
function stmt(d, depth, v) {
  const st = () => stmt(d, depth - 1, v);
  return d.span(() => {
    const k = depth <= 0 ? 0 : d(16);
    if (k < 6) {
      const at = d.pick(['', '', '[7:4]', '[2]', '[h]', ...(d.tame ? [] : ['[h +: 4]'])]);
      // (one bit given one bit, for the translator to VHDL)
      return `${v}${at} = ${d.tame && (at === '[2]' || at === '[h]') ? d.pick(['e', 'a[0]', 'b[h]', '~e']) : value(d, 2)};`;
    }
    if (k < 10) return `if (${cond(d, 2)}) begin ${st()} end else begin ${st()} end`;
    if (k < 14) {
      const z = d.pick(d.tame ? ['case'] : ['case', 'casez']);
      const items = d.many(1, 3, () => `${z === 'casez' ? d.pick(["3'b1??", "3'b?01", "3'b01z", "3'b11?"]) : d.pick(["3'd1", '2', "4'd5", '-1', "3'sd3", 'h[1:0]'])}: ${st()}`);
      return `${z} (${d.pick(['h', 'c', 'a[2:0]', '{e, h[1:0]}', 'c[3:0]'])}) ${items.join(' ')} default: ${st()} endcase`;
    }
    if (k < 15) return `for (i = 0; i < ${2 + d(4)}; i = i + 1) begin ${v}[i] = ${v}[7 - i] ^ a[i]; end`;
    return `begin ${st()} ${v} = ${v} ${d.pick(['+', '-', '^', '*'])} ${expr(d, 1)}; end`;
  });
}

/** A module t of one output, y. */
export function verilogModule(d) {
  d.tame = d(4) < 3;
  const kind = d(3), signed = d(2) ? 'signed ' : '';
  const w = kind ? 12 : d.pick([1, 4, 8, 9, 16, 20, 33, 40]);
  // (the clocked one's value worked out in a block of its own, t, then registered: the way both translators read)
  const v = kind === 2 ? 't' : 'y';
  const comb = () => `  always @* begin\n    ${v} = ${expr(d, 1)};\n${d.many(1, 3, () => `    ${stmt(d, 3, v)}`).join('\n')}\n  end`;
  const main = kind === 0 ? `  assign y = ${value(d, 3)};` : comb();
  const register = kind === 2 ? `\n  always @(posedge clk)\n    if (rst) y <= 0; else if (e) y <= t; else y <= y + ${expr(d, 1)};` : '';
  const body = `${/\bi\b/.test(main) ? '  integer i;\n' : ''}${kind === 2 ? '  reg [11:0] t;\n' : ''}${main}${register}`;
  const ins = [...(kind === 2 ? [['clk', 1, 0], ['rst', 1, 0]] : []), ...INS].filter(([n]) => new RegExp(`\\b${n}\\b`).test(body));
  const text = `module t(\n${ins.map(([n, k, s]) => `  input ${s ? 'signed ' : ''}${range(k)}${n},\n`).join('')}  output ${kind ? 'reg ' : ''}${signed}${range(w)}y\n);\n${body}\nendmodule\n`;
  return { lang: 'verilog', path: 't.v', top: 't', text, clock: kind === 2 ? 'clk' : null, reset: kind === 2 ? 'rst' : null };
}

// VlogHammer's modules, one output of a module of many at a time (a fault found in one hides no other's)
export const FAMILIES = ['expression', 'wideexpr', 'binary', 'unary', 'ternary', 'concat', 'repeat', 'partsel'];
const ofModule = (m) => ({
  lang: 'verilog', path: 't.v', top: m.name, text: moduleText(m), clock: null, reset: null,
  smaller: function* () { for (const r of reductions(m)) if (moduleSize(r) <= moduleSize(m)) yield ofModule(r); },
});
export function vlogHammerDesign(k, families = FAMILIES) {
  const index = Math.floor(k / families.length);
  const m = generate(families[k % families.length], index);
  // ({0{b}} by itself, which VlogHammer writes, is not legal: IEEE 1364-2005 5.1.14)
  for (const a of m.assigns) if (a.e.k === 'rep' && a.e.n === 0) a.e = { ...a.e, n: 1 };
  const outs = m.assigns.filter((a) => !a.inner);
  if (outs.length < 2) return ofModule(m);
  // (its own port, y3 for y = {y0, y1, …}: at most 40 bits, where View C Model takes 64)
  const keep = outs[index % outs.length], used = exprText(keep.e);
  const wire = m.decls.find((l) => new RegExp(`^  wire .*\\b${keep.lhs};`).test(l));
  return ofModule({ ...m, ports: m.ports.map((p) => (p === 'y' ? keep.lhs : p)),
    decls: [...m.decls.filter((l) => l && !/^ {2}(output .*\by;|assign y = |wire .*\by\d+;)/.test(l)), wire.replace('wire', 'output')],
    assigns: m.assigns.filter((a) => a.inner || a === keep),
    params: m.params.filter((p) => new RegExp(`\\b${/(\w+)$/.exec(p.decl)[1]}\\b`).test(used)) });
}

/** The Verilog design of a seed: one of VlogHammer's in three, the ones here the others. */
export const verilogDesign = (seed, families) => (seed % 3 ? designOfDraws(verilogModule, { seed }) : vlogHammerDesign(seed / 3, families));
