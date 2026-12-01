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
// - a memory written in a clocked block among its other registers, under several conditions (axis_fifo's
//   mem[wr_ptr] <= s_axis, four times; Xst:738 "576 flip-flops were inferred for signal <mem>", #6835) as XST's RAM
//   template: its writes in a block of their own, `if (we) mem[a] <= d`, the write enable from a combinational copy
//   of the block's conditions;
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

// a module's memories (masked text): name → the declaration's words before its name (its range, signed)
const memories = src => new Map([...src.matchAll(/\breg\b([^;=]*?)\b(\w+)\s*\[[^\]]*\]\s*;/g)].map(x => [x[2], x[1].trim()]));

// the end (the offset of its `end`) of the begin at `from` (masked text), or -1
function blockEnd(m, from) {
  const re = /\b(begin|end|case|casex|casez|endcase|fork|join)\b/g;
  re.lastIndex = from;
  for (let t, depth = 0; (t = re.exec(m));) {
    if (['begin', 'case', 'casex', 'casez', 'fork'].includes(t[1])) depth++;
    else if (--depth === 0) return t.index;
  }
  return -1;
}

// a module's clocked always blocks, always @(posedge c) begin … end: { at, head (`@(posedge c)`), from (its begin), to }
const clockedBlocks = src => [...src.matchAll(/\balways\s*(@\s*\(\s*(?:posedge|negedge)\s+[\w$]+\s*\))\s*begin\b/g)].map(al => {
  const from = al.index + al[0].length - 5, end = blockEnd(src, from);
  return end < 0 ? null : { at: al.index, head: al[0].slice(al[0].indexOf('@'), -5).trim(), from, to: end + 3 };
}).filter(Boolean);

// the assignments (op '<=' or '=') in m[from, to): { start, lhs, rhs, end (after its ;), name (the target's) }
function assignments(m, from, to, op) {
  const out = [];
  for (let i = m.indexOf(op, from); i >= 0 && i < to; i = m.indexOf(op, i + op.length)) {
    if (m[i + op.length] === '=' || (op === '=' && '<>=!'.includes(m[i - 1]))) continue;
    // its target: a name with its selects, or a concatenation
    let j = i - 1;
    while (/\s/.test(m[j])) j--;
    const lend = j + 1;
    for (let more = true; more;) {
      more = false;
      if (m[j] === ']' || m[j] === '}') {
        const [o, c] = m[j] === ']' ? ['[', ']'] : ['{', '}'];
        for (let d = 0; j >= from; j--) { if (m[j] === c) d++; else if (m[j] === o && --d === 0) break; }
        if (o === '{') { j--; break; }
        j--;
        while (/\s/.test(m[j])) j--;
        more = true;
      }
    }
    while (j >= from && /[\w$.]/.test(m[j])) j--;
    const start = j + 1;
    if (start >= lend || !/(?:^|;|\bbegin(?:\s*:\s*[\w$]+)?|\belse|\bend|\bendcase|\)|:|\bfor\s*\()\s*$/.test(m.slice(from, start))) continue;
    const semi = op === '=' && /\bfor\s*\(\s*$/.test(m.slice(from, start)) ? m.indexOf(';', i) : split(m, i, to, ';')[0][1];
    out.push({ start, lhs: m.slice(start, lend), rhs: [i + op.length, semi], end: semi + 1, name: m.slice(start, lend).match(/^[\w$.]+/)?.[0] });
  }
  return out;
}
const norm = s => s.replace(/\s+/g, ' ').trim();

/** A memory written only in one clocked block (always @(posedge c) begin … end), always at the same address with the
 *  same data, m[a] <= d, under the block's conditions, in XST's RAM template: those writes out of the block
 *  (`begin end` in their place), a combinational copy of the block computing their write enable (xst_we_<n>: 1 where
 *  the block writes, its other assignments `begin end`), and `always @(posedge c) if (xst_we_<n>) m[a] <= d` after it.
 *  As it is when the block has a blocking assignment or a loop (the copy would assign them too). */
export function memoryWritesForXst(text) {
  const m = maskComments(text), edits = [];
  let n = 0;
  for (const mod of m.matchAll(/\bmodule\b[\s\S]*?\bendmodule\b/g)) {
    const src = mod[0], base = mod.index, mems = memories(src);
    if (!mems.size) continue;
    const all = [...assignments(src, 0, src.length, '<='), ...assignments(src, 0, src.length, '=')];
    for (const b of clockedBlocks(src)) {
      if (assignments(src, b.from, b.to, '=').length || /\b(for|while|repeat|forever|disable|fork)\b|#/.test(src.slice(b.from, b.to))) continue;
      const nba = assignments(src, b.from, b.to, '<=');
      for (const [name] of mems) {
        const writes = nba.filter(a => a.name === name);
        if (!writes.length || all.some(a => a.name === name && !writes.some(w => w.start === a.start))) continue;
        // m[a] <= d, the same a and d each time
        const parts = writes.map(w => {
          const open = w.lhs.indexOf('['), close = w.lhs.lastIndexOf(']');
          const inner = w.lhs.slice(open + 1, close);
          return w.lhs.slice(0, open).trim() === name && closingBracket(w.lhs, open) === close
            ? [text.slice(base + w.start + open + 1, base + w.start + close), text.slice(base + w.rhs[0], base + w.rhs[1])].map(norm) : null;
        });
        if (parts.some(p => !p || p[0] !== parts[0][0] || p[1] !== parts[0][1])) continue;
        const we = `xst_we_${n++}`, [addr, data] = parts[0];
        // the copy: the block's text, its writes we = 1, its other assignments begin end
        const local = [...nba.map(a => [a.start, a.end, writes.includes(a) ? `${we} = 1'b1;` : 'begin end'])];
        const copy = apply(text.slice(base + b.from, base + b.to), local.map(([s, e, r]) => [s - b.from, e - b.from, r]));
        for (const w of writes) edits.push([base + w.start, base + w.end, 'begin end']);
        edits.push([base + b.to, base + b.to,
          `\nreg ${we};\nalways @* begin\n${we} = 1'b0;\n${copy}\nend\nalways ${b.head} if (${we}) ${name}[${addr}] <= ${data};`]);
      }
    }
  }
  return edits.length ? apply(text, edits) : text;
}
// the offset of the bracket closing the one at `open` in s, or -1
function closingBracket(s, open) {
  for (let i = open, d = 0; i < s.length; i++) { if (s[i] === '[') d++; else if (s[i] === ']' && --d === 0) return i; }
  return -1;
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
export const verilogForXst = text => declareFirst(memoryBitWritesForXst(divisorsForXst(memorySensitivityForXst(memoryWritesForXst(forStepForXst(clog2ForXst(expandMacrosForXst(text))))))));
