// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
//
// A Verilog source written as XST takes it (#6738), for the comparison with ISE's projects (run.mjs --sizes, built by
// both flows): the same design, in the Verilog-2001 XST knows. Each rewrite leaves a source that does not need it as
// it is:
// - $clog2(x) (Verilog-2005, HDLCompilers:26 "unexpected token") as a constant expression, x's ceiling log2 by
//   comparisons;
// - a macro with arguments (picorv32's `assert, HDLCompilers:26 "Macro reference is not defined") expanded, the
//   file's `ifdef / `else resolved by its own `defines;
// - a for loop whose step is not an addition or a subtraction (Xst:890: `m = m >> 1`) as a while loop;
// - an always @* that reads a memory (Xst:902 / Xst:1468 "Unexpected event in always block sensitivity list") with the
//   other signals it names as its list (a memory read is combinational to synthesis all the same);
// - a bit of a memory's word assigned (lfsr.v's lfsr_mask_state[i][i] = 1'b1, in a function), which XST drops with no
//   message (#6798: verilog-lfsr-prbs's LFSR masks all 0, the design constant, empty in ISE; lfsr-crc without its
//   state's feedback) as the whole word assigned, that bit changed;
// - a parameter's default divided by another parameter whose own default is 0 (serv_rf_ram's
//   depth = 32*(32+csr_regs)/width, width = 0: HDLCompilers:195 "Least significant bit of range specification is
//   undefined" on memory [0:depth-1]) with that divisor read as 1 when it is 0: XST evaluates the module's defaults
//   before its instance overrides them, and an instance's value (never 0, or the design would not elaborate) is the same.
import { maskComments, declareFirst } from './declare-first.mjs';

const KEYWORDS = new Set(`always and assign automatic begin buf case casex casez default defparam disable else end endcase
  endfunction endgenerate endmodule endtask for forever fork function generate genvar if initial inout input integer join
  localparam module nand negedge nor not or output parameter posedge real reg repeat signed task time unsigned while wire
  xnor xor`.split(/\s+/));

// the offset of the parenthesis closing the one at `open` (masked text), or -1
function closing(m, open) {
  for (let i = open, depth = 0; i < m.length; i++) {
    if (m[i] === '(') depth++;
    else if (m[i] === ')' && --depth === 0) return i;
  }
  return -1;
}
// the top-level parts of m[from, to) split at `sep` (offsets)
function split(m, from, to, sep) {
  const parts = [];
  let depth = 0, start = from;
  for (let i = from; i < to; i++) {
    if ('([{'.includes(m[i])) depth++;
    else if (')]}'.includes(m[i])) depth--;
    else if (m[i] === sep && depth === 0) { parts.push([start, i]); start = i + 1; }
  }
  parts.push([start, to]);
  return parts;
}
const apply = (text, edits) => edits.sort((a, b) => b[0] - a[0]).reduce((t, [s, e, r]) => t.slice(0, s) + r + t.slice(e), text);

/** $clog2(x) as ((x) <= 1 ? 0 : (x) <= 2 ? 1 : … : 31), the text as it is with none. */
export function clog2ForXst(text) {
  const m = maskComments(text), edits = [];
  for (const at of m.matchAll(/\$clog2\s*\(/g)) {
    const open = at.index + at[0].length - 1, close = closing(m, open);
    if (close < 0) continue;
    const x = `(${text.slice(open + 1, close).trim()})`;
    let e = '31';
    for (let k = 30; k >= 0; k--) e = `${x} <= ${2 ** k} ? ${k} : ${e}`;
    edits.push([at.index, close + 1, `(${e})`]);
  }
  return edits.length ? apply(text, edits) : text;
}

/** The macros with arguments expanded and the `ifdef / `else resolved by the file's own `defines (none with arguments: as it is). */
export function expandMacrosForXst(text) {
  const m = maskComments(text);
  if (!/^[ \t]*`define[ \t]+\w+\(/m.test(m)) return text;
  const defines = new Map(), stack = [];   // stack: { on (this branch's), taken (a branch was), outer }
  const active = () => stack.every(s => s.on);
  let out = '', pos = 0;
  for (const line of m.split('\n')) {
    const orig = text.slice(pos, pos + line.length);
    pos += line.length + 1;
    const d = line.match(/^\s*`(ifdef|ifndef|elsif|else|endif|define|undef)\b\s*(\w*)(\(([^)]*)\))?(.*)$/);
    const blank = () => { out += `${orig.replace(/[^\n]/g, ' ')}\n`; };
    if (!d) { out += active() ? `${orig}\n` : `${orig.replace(/[^\n]/g, ' ')}\n`; continue; }
    const [, kw, name, args, params, body] = d;
    if (kw === 'ifdef' || kw === 'ifndef') { const on = defines.has(name) === (kw === 'ifdef'); stack.push({ on, taken: on }); blank(); }
    else if (kw === 'elsif') { const s = stack.at(-1); s.on = !s.taken && defines.has(name); s.taken ||= s.on; blank(); }
    else if (kw === 'else') { const s = stack.at(-1); s.on = !s.taken; s.taken = true; blank(); }
    else if (kw === 'endif') { stack.pop(); blank(); }
    else if (!active()) blank();
    else if (kw === 'undef') { defines.delete(name); out += `${orig}\n`; }
    else {
      // a define's body from the original text (its strings), from where the masked one's starts
      const bodyAt = line.length - body.length;
      defines.set(name, { params: args ? params.split(',').map(p => p.trim()).filter(Boolean) : null, body: orig.slice(bodyAt).replace(/\/\/.*$/, '').trim() });
      if (args) blank(); else out += `${orig}\n`;
    }
  }
  out = out.slice(0, -1);
  // the uses of a macro with arguments, expanded
  const om = maskComments(out), edits = [];
  for (const at of om.matchAll(/`(\w+)\s*\(/g)) {
    const def = defines.get(at[1]);
    if (!def?.params) continue;
    const open = at.index + at[0].length - 1, close = closing(om, open);
    if (close < 0) continue;
    const vals = split(om, open + 1, close, ',').map(([a, b]) => out.slice(a, b).trim());
    const body = def.params.reduce((b, p, i) => b.replace(new RegExp(`\\b${p}\\b`, 'g'), vals[i] ?? ''), def.body);
    edits.push([at.index, close + 1, body]);
  }
  return apply(out, edits);
}

/** A for loop whose step is not v = v ± …, with a begin … end body, as begin init; while (cond) begin … step; end end. */
export function forStepForXst(text) {
  const m = maskComments(text), edits = [];
  for (const at of m.matchAll(/\bfor\s*\(/g)) {
    const open = at.index + at[0].length - 1, close = closing(m, open);
    if (close < 0) continue;
    const [init, cond, step] = split(m, open + 1, close, ';').map(([a, b]) => text.slice(a, b).trim());
    if (step === undefined || /^(\w+)\s*=\s*\1\s*[-+]/.test(step)) continue;
    const b = m.slice(close + 1).match(/^\s*begin\b/);
    if (!b) continue;
    // the body's end: its begin's matching end
    const re = /\b(begin|end|case|casex|casez|endcase|fork|join)\b/g;
    re.lastIndex = close + 1;
    let depth = 0, end = -1;
    for (let t; (t = re.exec(m));) {
      if (['begin', 'case', 'casex', 'casez', 'fork'].includes(t[1])) depth++;
      else if (--depth === 0) { end = t.index; break; }
    }
    if (end < 0) continue;
    edits.push([at.index, close + 1, `begin ${init}; while (${cond})`], [end, end + 3, `${step}; end end`]);
  }
  return edits.length ? apply(text, edits) : text;
}

/** An always @* reading a module's memory (reg [w] mem [n]) with the other signals it names as its sensitivity list. */
export function memorySensitivityForXst(text) {
  const m = maskComments(text), edits = [];
  for (const mod of m.matchAll(/\bmodule\b[\s\S]*?\bendmodule\b/g)) {
    const src = mod[0], base = mod.index;
    const mems = new Set([...src.matchAll(/\breg\b[^;]*?\b(\w+)\s*\[[^\]]*\]\s*;/g)].map(x => x[1]));
    if (!mems.size) continue;
    const consts = new Set([...src.matchAll(/\b(?:parameter|localparam)\b([^;]*)/g)].flatMap(x => [...x[1].matchAll(/(\w+)\s*=/g)].map(y => y[1])));
    for (const al of src.matchAll(/\balways\s*@\s*(\*|\(\s*\*\s*\))/g)) {
      // the block: its begin's matching end (or the one statement up to its ;)
      const from = al.index + al[0].length;
      const re = /\b(begin|end|case|casex|casez|endcase|fork|join)\b|;/g;
      re.lastIndex = from;
      let depth = 0, to = -1;
      for (let t; (t = re.exec(src));) {
        if (t[0] === ';') { if (depth === 0) { to = t.index + 1; break; } continue; }
        if (['begin', 'case', 'casex', 'casez', 'fork'].includes(t[1])) depth++;
        else if (--depth === 0) { to = t.index + t[0].length; break; }
      }
      if (to < 0) continue;
      const block = src.slice(from, to);
      const names = [...block.matchAll(/(?<![\w$'`.])([A-Za-z_]\w*)\b(?!\s*\()/g)].map(x => x[1]);
      if (!names.some(n => mems.has(n))) continue;
      const label = block.match(/^\s*begin\s*:\s*(\w+)/)?.[1];
      const local = new Set([...block.matchAll(/\b(?:reg|integer)\b[^;]*?(\w+)\s*;/g)].map(x => x[1]));
      const list = [...new Set(names)].filter(n => !KEYWORDS.has(n) && !mems.has(n) && !consts.has(n) && n !== label && !local.has(n));
      edits.push([base + al.index, base + from, `always @(${list.join(' or ')})`]);
    }
  }
  return edits.length ? apply(text, edits) : text;
}

/** A bit of a memory's word assigned, m[a][b] = v (or <=), as m[a] = (m[a] & ~(1'b1 << (b))) | (((v) & 1'b1) << (b)): the
 *  memories are a module's or its functions' and tasks' (reg [w] m [n]); a part select ([a][h:l]) stays as it is. */
export function memoryBitWritesForXst(text) {
  const m = maskComments(text), edits = [];
  for (const mod of m.matchAll(/\bmodule\b[\s\S]*?\bendmodule\b/g)) {
    const src = mod[0], base = mod.index;
    const mems = new Set([...src.matchAll(/\breg\b[^;]*?\b(\w+)\s*\[[^\]]*\]\s*;/g)].map(x => x[1]));
    if (!mems.size) continue;
    for (const at of src.matchAll(/(?<![\w$.])([A-Za-z_]\w*)\s*\[/g)) {
      if (!mems.has(at[1])) continue;
      // m[a][b] then = or <= (not ==), up to the statement's ;
      const bracket = from => { for (let i = from, d = 0; i < src.length; i++) { if (src[i] === '[') d++; else if (src[i] === ']' && --d === 0) return i; } return -1; };
      const a0 = at.index + at[0].length - 1, a1 = bracket(a0);
      if (a1 < 0) continue;
      const b0 = src.slice(a1 + 1).search(/\S/) + a1 + 1;
      if (src[b0] !== '[') continue;
      const b1 = bracket(b0);
      if (b1 < 0 || split(src, b0 + 1, b1, ':').length > 1) continue;
      const op = src.slice(b1 + 1).match(/^\s*(<=|=)(?!=)/);
      if (!op) continue;
      // (a statement, not a condition: what is before is a statement's start)
      if (!/(^|[;{}]|\b(?:begin|else|end)|\)|:)\s*$/.test(src.slice(0, at.index))) continue;
      const v0 = b1 + 1 + op[0].length, v1 = src.indexOf(';', v0);
      if (v1 < 0) continue;
      const t = k => text.slice(base + k[0], base + k[1]).trim();
      const word = `${at[1]}[${t([a0 + 1, a1])}]`, bit = t([b0 + 1, b1]), val = t([v0, v1]);
      edits.push([base + at.index, base + v1, `${word} ${op[1]} (${word} & ~(1'b1 << (${bit}))) | (((${val}) & 1'b1) << (${bit}))`]);
    }
  }
  return edits.length ? apply(text, edits) : text;
}

/** In a parameter's default, a division (or a remainder) by an identifier or a parenthesized expression, x / d, as
 *  x / ((d) == 0 ? 1 : (d)); the text as it is with none. */
export function divisorsForXst(text) {
  const m = maskComments(text), edits = [];
  for (const at of m.matchAll(/\b(?:parameter|localparam)\b/g)) {
    // the declaration: up to its ; or the ) closing the #( … ) it is in
    let end = at.index + at[0].length;
    for (let depth = 0; end < m.length; end++) {
      if ('([{'.includes(m[end])) depth++;
      else if (')]}'.includes(m[end]) && --depth < 0) break;
      else if (m[end] === ';' && depth === 0) break;
      // (the next parameter keyword starts its own)
      else if (depth === 0 && /^\b(?:parameter|localparam)\b/.test(m.slice(end, end + 10)) && end > at.index && /\W/.test(m[end - 1])) break;
    }
    for (const d of m.slice(at.index, end).matchAll(/[/%]\s*(?=([A-Za-z_]\w*|\())/g)) {
      const from = at.index + d.index + d[0].length;
      const to = d[1] === '(' ? closing(m, from) + 1 : from + d[1].length;
      if (to <= from) continue;
      const x = d[1] === '(' ? text.slice(from, to) : `(${text.slice(from, to)})`;
      edits.push([from, to, `(${x} == 0 ? 1 : ${x})`]);
    }
  }
  return edits.length ? apply(text, edits) : text;
}

/** Every rewrite of a Verilog source for XST: the ones above, then the declarations first (#6720). */
export const verilogForXst = text => declareFirst(memoryBitWritesForXst(divisorsForXst(memorySensitivityForXst(forStepForXst(clog2ForXst(expandMacrosForXst(text)))))));
