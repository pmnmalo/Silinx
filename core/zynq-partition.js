// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A function of a Zynq's PS program moved into the PL through Silinx HLS, and moved back (#9246, step 1: the texts and
// their checks; no file written, no PL top yet). The function keeps its name, its signature and its place in the program;
// its body becomes a driver of the hardware's registers, so that its callers are the same: the arguments written, ap_start
// set, ap_done waited for, ap_return read. Its C is the HLS source's: the macros, typedefs and enums it uses, then the
// function as it was, with #pragma HLS INTERFACE s_axilite on its arguments and its return (core/c-axi-lite.js gives the
// registers their offsets, Vitis HLS's). Moved back, the function is the HLS source's, its other pragmas and edits kept.
//
// The program and the hardware give the same results where C defines them: the function's arguments and result are
// integers of 8 to 64 bits (or a bool) by value, and what the two sides see differently is refused: the program's memory
// (pointers, global and static variables, the registers), its other functions, long and size_t (32 bits on the
// Cortex-A9, 64 in Silinx HLS), plain char (unsigned on the Cortex-A9, signed in Silinx HLS), sizeof, an enum's type (its size the compiler's on the Cortex-A9; its constants, ints on
// both, may be used).
// Where C does not define the result they may differ: a division by zero or a shift by the width or more stops the program
// on the PS's model, said, and gives some value in the PL; a variable read before it is written is anything.
// Isomorphic ES module, no DOM.
//
//   const r = moveToPl(program, 'gcd', { file: 'main.c', base, lang });
//   r -> { errors: [{ line, message }] } or { errors: [], program, hls, base, regs, gen, warnings }
//   moveToPs(r.program, r.hls, 'gcd') -> { errors } or { errors: [], program }
//   unfinished(run.pl, { name: 'gcd', base: r.base }) -> the message of a call still waited for at the run's end, or null
import { checkC } from './c-check.js';
import { cToHdl } from './c-hdl.js';
import { PL_FUNCTION_BASE } from './zynq-pl-slaves.js';

export { unfinished } from './zynq-pl-slaves.js';

const beginMark = (name) => `/* silinx:pl ${name}: runs in the PL (Silinx HLS); this driver is generated, its C is the HLS source's */`;
const endMark = (name) => `/* silinx:pl ${name} end */`;
const lineAt = (text, i) => text.slice(0, i).split('\n').length;
// (a text made here, with the line ends of the file it goes in)
const endsAs = (text, like) => (/\r\n/.test(like) ? text.replace(/\r?\n/g, '\r\n') : text);
const squeeze = (s) => s.replace(/\s+/g, ' ').trim();
const escaped = (s) => s.replace(/[$]/g, '\\$&');
const says = (text, name) => new RegExp(`(?<![\\w$])${escaped(name)}(?![\\w$])`).test(text);

// the text with its comments, strings and characters blanked, its length and its lines kept
const masked = (src) => src.replace(/\/\*[\s\S]*?(?:\*\/|$)|\/\/(?:\\\r?\n|[^\n])*|"(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'/g, (m) => m.replace(/[^\n]/g, ' '));

/** The file's top-level items in order: { kind: 'pp' | 'func' | 'decl', start, end, cond (inside an #if), open (a
 *  function's `{`) }; and the masked text they were read from. */
function itemsOf(src) {
  const m = masked(src), items = [];
  let i = 0, start = -1, depth = 0, cond = 0, open = -1;
  while (i < m.length) {
    const c = m[i];
    if (c === '#' && /(^|\n)[ \t]*$/.test(m.slice(Math.max(0, i - 200), i))) {
      let e = i;
      while (e < m.length && !(m[e] === '\n' && !/\\\r?$/.test(m.slice(Math.max(0, e - 2), e)))) e++;
      const dir = /^#\s*(\w*)/.exec(m.slice(i, e))[1];
      if (dir === 'endif') cond--;
      if (start < 0) items.push({ kind: 'pp', dir, start: i, end: e, cond: cond > 0 });
      if (/^if/.test(dir)) cond++;
      i = e;
      continue;
    }
    if (start < 0 && /\S/.test(c)) start = i;
    if (c === '{' && depth++ === 0) open = /\)\s*$/.test(m.slice(start, i)) ? i : -1;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (c === '}' && --depth === 0 && open >= 0) { items.push({ kind: 'func', start, end: i + 1, open, cond: cond > 0 }); start = open = -1; }
    else if (c === ';' && depth === 0) { items.push({ kind: 'decl', start, end: i + 1, cond: cond > 0 }); start = -1; }
    i++;
  }
  return { m, items };
}

const functionName = (m, it) => /([A-Za-z_]\w*)\s*\([^{]*$/.exec(m.slice(it.start, it.open).replace(/\([\s\S]*$/, '('))?.[1];
const functionsNamed = ({ m, items }, name) => items.filter((it) => it.kind === 'func' && functionName(m, it) === name);

// what the function's text needs of the file's: its #include <…>, the macros, typedefs and enums it names, and theirs
function preambleOf(src, file, text) {
  const { m, items } = file, errors = [], taken = new Set();
  const names = (it) => {
    const t = m.slice(it.start, it.end);
    if (it.kind === 'pp') return it.dir === 'define' ? [/^#\s*define\s+(\w+)/.exec(t)?.[1]] : it.dir === 'undef' ? [/^#\s*undef\s+(\w+)/.exec(t)?.[1]] : [];
    if (it.kind !== 'decl' || !/^(typedef|enum)\b/.test(t)) return [];
    const last = /([A-Za-z_]\w*)\s*;$/.exec(t)?.[1], tag = /\benum\s+(\w+)/.exec(t)?.[1];
    const body = /\benum\b[^{;]*\{([^}]*)\}/.exec(t)?.[1] ?? '';
    return [last, tag, ...body.split(',').map((x) => /^\s*(\w+)/.exec(x)?.[1])].filter(Boolean);
  };
  const of = items.map((it) => ({ it, names: names(it) }));
  let all = text;
  for (let more = true; more;) {
    more = false;
    for (const x of of) {
      const n = !taken.has(x) && x.names.find((k) => says(all, k));
      if (!n) continue;
      taken.add(x);
      all += `\n${m.slice(x.it.start, x.it.end)}`;
      more = true;
      if (x.it.cond) errors.push({ line: lineAt(src, x.it.start), message: `'${n}' is defined inside an #if: write it outside to move the function that uses it` });
      else if (x.it.dir === 'undef' || (x.it.kind === 'pp' && of.some((y) => y !== x && y.names.includes(n)))) errors.push({ line: lineAt(src, x.it.start), message: `the macro '${n}' is defined more than once: the function that uses it cannot be moved` });
    }
  }
  const kept = of.filter((x) => taken.has(x) || (x.it.dir === 'include' && /<[^>]+>/.test(src.slice(x.it.start, x.it.end)) && !x.it.cond));
  const constants = new Set(of.filter((x) => x.it.kind === 'decl' && /\benum\b/.test(m.slice(x.it.start, x.it.end))).flatMap((x) => x.names));
  return { errors, all, constants, text: kept.map((x) => src.slice(x.it.start, x.it.end)).join('\n') };
}

// an enum's type used (all: the masked text): more than its definition, which gives its constants, and its typedef's
function enumType(all) {
  const names = new Set();
  let t = all.replace(/\btypedef\s+enum\b\s*\w*\s*(?:\{[^}]*\})?\s*(\w+)\s*;/g, (_, n) => { names.add(n); return ' '; });
  t = t.replace(/\benum\b\s*\w*\s*\{[^}]*\}\s*;/g, ' ');
  return /\benum\b/.test(t) || [...names].some((n) => says(t, n));
}

// the words whose width or sign the two sides do not share (all: the masked text)
function widthErrors(all) {
  const t = all.replace(/\blong(\s+(?:int|signed|unsigned))*\s+long\b/g, ' ').replace(/\b(?:un)?signed\s+char\b/g, ' ').replace(/\bchar\s+(?:un)?signed\b/g, ' ');
  const out = [];
  if (/\blong\b/.test(t) || /(?<![\w.])(?:0[xX][\da-fA-F]+|\d+)(?:[uU][lL]|[lL][uU]?)(?![\w])/.test(t)) out.push('uses long, 32 bits on the Cortex-A9 and 64 in Silinx HLS: write int32_t or int64_t (a constant\'s L: LL)');
  if (/\bchar\b/.test(t)) out.push('uses plain char, unsigned on the Cortex-A9 and signed in Silinx HLS: write int8_t or uint8_t');
  if (/\b(?:s?size_t|u?intptr_t|ptrdiff_t|u?int_fast\d+_t|sizeof)\b/.test(t)) out.push('uses size_t, sizeof or a type as wide as an address, not the same on the Cortex-A9 and in Silinx HLS');
  if (enumType(all)) out.push('uses an enum type, whose size is the compiler\'s choice on the Cortex-A9 and 32 bits in Silinx HLS: write int32_t (the enum\'s constants may be used)');
  if (/\b(?:struct|union)\b/.test(t)) out.push('uses a struct or a union: only integers are moved');
  return out;
}

const FIXED = (t) => t?.kind === 'int' && !t.ap && [1, 8, 16, 32, 64].includes(t.bits);
const walk = (n, fn) => {
  if (!n || typeof n !== 'object') return;
  if (Array.isArray(n)) { for (const x of n) walk(x, fn); return; }
  fn(n);
  for (const [k, v] of Object.entries(n)) if (k !== 'loc') walk(v, fn);
};

// why the function cannot leave the program: its arguments, its result, what its body reaches
function bodyErrors(f, globals) {
  const out = [], said = new Set();
  const err = (loc, message) => { if (!said.has(message)) { said.add(message); out.push({ line: loc?.line ?? f.loc.line, message: `${f.name} ${message}` }); } };
  const params = new Set(f.params.map((p) => p.name));
  for (const p of f.params) {
    if (!p.name) err(p.loc, 'has an argument with no name');
    else if (!FIXED(p.type)) err(p.loc, `takes '${p.name}', ${p.type.kind === 'ptr' ? 'a pointer' : p.type.kind === 'array' ? 'an array' : `a ${p.type.name}`}: only integers of 8 to 64 bits by value are moved`);
  }
  if (f.ret.kind !== 'void' && !FIXED(f.ret)) err(f.loc, `returns ${f.ret.kind === 'ptr' ? 'a pointer' : `a ${f.ret.name}`}: only an integer of 8 to 64 bits, or void`);
  let at = f.loc;
  walk(f.body, (n) => {
    if (n.loc) at = n.loc;
    if (n.kind === 'call') err(at, `calls ${n.callee.name ?? 'a function'}: a function moved to the PL calls no other`);
    if (n.kind === 'cast' && n.type?.kind === 'ptr') err(at, 'reads or writes an address (a pointer, a memory-mapped register), which the PL does not reach');
    else if (n.kind === 'ptr' || (n.kind === 'unary' && (n.op === '*' || n.op === '&'))) err(at, 'uses a pointer: the PL does not reach the program\'s memory');
    if (n.kind === 'float') err(at, `uses ${n.name}: only integers are moved`);
    if (n.kind === 'var' && n.static) err(n.loc, `has a static variable, '${n.name}': its value would stay in the PL`);
    if (n.kind === 'id' && globals.has(n.name) && !params.has(n.name)) err(n.loc, `uses the global variable '${n.name}', in the program's memory`);
  });
  return out;
}

const hex = (v, n) => `0x${v.toString(16).toUpperCase().padStart(n, '0')}`;

// the driver's body: the registers' accesses (unsigned int is 32 bits and unsigned long long 64 on the Cortex-A9; no
// header asked of the program)
function driver(f, map, base) {
  const R = (off) => `*(volatile unsigned int *)${hex(base + off, 8)}u`;
  const L = ['{'];
  for (const p of f.params) {
    const r = map.regs.find((x) => x.param === p.name && x.dir === 'in');
    if (!r) { L.push(`  (void)${p.name};`); continue; }
    L.push(`  ${R(r.off)} = (unsigned int)${p.name};`);
    if (r.words === 2) L.push(`  ${R(r.off + 4)} = (unsigned int)((unsigned long long)${p.name} >> 32);`);
  }
  L.push(`  ${R(0)} = 1u;                      /* ap_start */`, `  while (!(${R(0)} & 2u)) { }        /* ap_done */`);
  const ret = map.regs.find((x) => x.ret);
  const low = ret && R(ret.off);
  if (ret) L.push(`  return (${f.ret.name})${ret.words === 2 ? `(((unsigned long long)${R(ret.off + 4)} << 32) | ${low})` : low};`);
  L.push('}');
  return L.join('\n');
}

/** The function of the program `source` whose text holds line `line` (from 1): { name, pl (its driver: it is in the PL) }, its
 *  driver's two comments its own lines too; null on a line of no function. */
export function functionAt(source, line) {
  const file = itemsOf(source), marked = (name) => source.indexOf(beginMark(name));
  for (const it of file.items.filter((x) => x.kind === 'func')) {
    const name = functionName(file.m, it), at = marked(name), pl = at >= 0 && at < it.start;
    const end = pl ? source.indexOf(endMark(name), it.end) : -1;
    if (line >= lineAt(source, pl ? at : it.start) && line <= lineAt(source, end < 0 ? it.end - 1 : end)) return { name, pl };
  }
  return null;
}

/** Where the function `name` is in the program `source`: 'ps' (defined there), 'pl' (its driver) or null. */
export const functionPlace = (source, name) => (!functionsNamed(itemsOf(source), name).length ? null : source.includes(beginMark(name)) ? 'pl' : 'ps');

const pragmasOf = (f) => `\n${[...f.params.map((p) => p.name), 'return'].map((p) => `#pragma HLS INTERFACE s_axilite port=${p}`).join('\n')}\n`;
const problems = (c) => c.diagnostics.filter((d) => d.severity === 'error').map((d) => ({ line: d.line, message: d.message }));

/** The function `name` of `source` moved into the PL: the program with its driver, its HLS source, its hardware. */
export function moveToPl(source, name, { file = 'main.c', base = PL_FUNCTION_BASE, lang = 'vhdl' } = {}) {
  const fail = (line, message) => ({ errors: [{ line, message }] });
  const checked = checkC(source, file, { program: true });
  if (!checked.ok) return { errors: problems(checked) };
  if (name === 'main') return fail(checked.funcs.get('main')?.loc.line ?? 1, 'main is the program itself: it stays in the PS');
  const parts = itemsOf(source), defs = functionsNamed(parts, name), f = checked.funcs.get(name);
  if (!f?.body || !defs.length) return fail(1, `no function ${name} is defined in ${file}`);
  const [d] = defs, line = lineAt(source, d.start);
  if (source.includes(beginMark(name))) return fail(line, `${name} is in the PL already`);
  if (d.cond || defs.length > 1) return fail(line, `${name} is defined inside an #if: write it outside to move it`);
  const own = parts.m.slice(d.start, d.end);
  if (/^[ \t]*#\s*(define|undef)\b/m.test(own)) return fail(line, `${name} defines a macro in its body: write it before the function to move it`);
  const pre = preambleOf(source, parts, own);
  const globals = new Set(checked.ast.items.filter((it) => it.kind === 'var' && !pre.constants.has(it.name)).map((it) => it.name));
  const errors = [...pre.errors, ...widthErrors(pre.all).map((w) => ({ line, message: `${name} ${w}` })), ...bodyErrors(f, globals)];
  if (errors.length) return { errors };
  const head = endsAs(`// ${name}: a function of ${file.split('/').pop()}, in the PL by Silinx HLS (its registers on AXI4-Lite)\n${pre.text ? `${pre.text}\n` : ''}\n`, source);
  const pragmas = endsAs(pragmasOf(f), source);
  const hls = `${head}${source.slice(d.start, d.open + 1)}${pragmas}${source.slice(d.open + 1, d.end)}${endsAs('\n', source)}`;
  const gen = cToHdl(hls, { file: `${name}.c`, lang, top: name });
  // (a line of the HLS source as the program's: the function's, its pragmas' its first)
  const openLine = lineAt(source, d.open), hlsOpen = lineAt(hls, head.length + d.open - d.start), added = pragmas.split('\n').length - 1;
  const back = (n) => Math.min(lineAt(source, d.end), n <= hlsOpen ? openLine - (hlsOpen - n) : Math.max(openLine, openLine + n - hlsOpen - added));
  const said = gen.diagnostics.map((x) => ({ line: Math.max(line, back(x.line)), severity: x.severity, message: x.message }));
  if (!gen.ok) return { errors: said.filter((x) => x.severity === 'error').map(({ line: l, message }) => ({ line: l, message: `Silinx HLS: ${message}` })) };
  const map = gen.axi.lite[0];
  const moved = endsAs(`${beginMark(name)}\n${source.slice(d.start, d.open)}${driver(f, map, base)}\n${endMark(name)}`, source);
  return { errors: [], program: source.slice(0, d.start) + moved + source.slice(d.end), hls, base, regs: map.regs, gen, warnings: said.filter((x) => x.severity === 'warning') };
}

/** The function `name` moved back: the program with the HLS source's function in its driver's place. */
export function moveToPs(program, hls, name, { file = 'main.c' } = {}) {
  const fail = (message, line = 1) => ({ errors: [{ line, message }] });
  const a = program.indexOf(beginMark(name)), z = program.indexOf(endMark(name), a);
  if (a < 0 || z < 0) return fail(`${file} has no driver of ${name}: it is not in the PL, or its silinx:pl comments were changed`);
  const line = lineAt(program, a), src = itemsOf(hls), [d] = functionsNamed(src, name);
  if (!d) return fail(`the HLS source defines no function ${name}`, line);
  const parts = itemsOf(program), [drv] = functionsNamed(parts, name);
  if (!drv || squeeze(parts.m.slice(drv.start, drv.open)) !== squeeze(src.m.slice(d.start, d.open))) return fail(`${name}'s arguments or result were changed in its HLS source: the program calls it as it was`, line);
  // (the pragmas moveToPl wrote taken out as they are, else line by line)
  const text = hls.slice(d.open + 1, d.end), f = checkC(hls, `${name}.c`, { top: name }).funcs.get(name);
  const made = f ? endsAs(pragmasOf(f), hls) : '';
  const body = made && text.startsWith(made) ? text.slice(made.length) : text.replace(/\r?\n[ \t]*#pragma HLS INTERFACE s_axilite port=\w+[ \t]*(?=\r?\n)/g, '');
  const own = hls.slice(d.start, d.open + 1) + body;
  // (a macro or a type of its own the program has otherwise: its meaning would change)
  const need = masked(own), mine = preambleOf(hls, src, need), theirs = preambleOf(program, parts, need);
  const bare = (p) => squeeze(masked(p.text).replace(/^#\s*include.*$/gm, ''));
  if (bare(mine) !== bare(theirs)) return fail(`the macros or types ${name} uses are not the same in its HLS source and in ${file}: write them the same in both`, line);
  const back = program.slice(0, a) + own + program.slice(z + endMark(name).length);
  const checked = checkC(back, file, { program: true });
  return checked.ok ? { errors: [], program: back } : { errors: problems(checked) };
}
