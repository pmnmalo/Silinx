// silinx-pic24/pic16-cc - C's preprocessor (#10325): a source's tokens with its #includes, its macros and its #ifs done, and the
// #pragma config settings apart. The headers <xc.h>, <stdint.h>, <stddef.h>, <stdbool.h>, <string.h> and <stdio.h> have no text: their names are the compiler's (names.js, library.js).

import { tokens, charValue, intValue } from './lex.js';
import { CompileError, EndError } from './report.js';

const HEADERS = {
  // (the delays: a constant number of cycles, by the program's _XTAL_FREQ)
  'xc.h': `#define __delay_ms(x) __silinx_delay(x, _XTAL_FREQ, 4000)
#define __delay_us(x) __silinx_delay(x, _XTAL_FREQ, 4000000)
#define _delay(x) __silinx_delay(x, 1, 1)`,
  'stdint.h': '',
  'stddef.h': '#define NULL ((void *)0)',
  'string.h': '#define NULL ((void *)0)',
  'stdio.h': '#define NULL ((void *)0)',
  'stdbool.h': '#define bool _Bool\n#define true 1\n#define false 0',
};
// (a source's files one inside another, and its tokens with its #includes and its macros done: far more than any chip's program takes)
const MAX_DEPTH = 32, MAX_TOKENS = 200000, FILE = 100;   // (FILE: what a file counts for, an empty one too)

/** files: name → text; main: the source's name. { out (the tokens), headers (the compiler's own that it includes), configs
 *  ([{ name, value, at }]) }. */
export function preprocess(files, main, report) {
  const macros = new Map(), out = [], headers = new Set(), configs = [];
  let count = 0;
  const grow = (n, at) => { count += n; if (count > MAX_TOKENS) throw new EndError(at, `this source grows past ${MAX_TOKENS} tokens with its #includes and its macros`); };

  const lineOf = (list, i) => { let j = i + 1; while (j < list.length && !list[j].first) j++; return j; };

  function source(name, text, depth, at) {
    if (depth > MAX_DEPTH) throw new EndError(at, `#include "${name}": over ${MAX_DEPTH} files deep, does it include itself?`);
    grow(FILE, at);
    const list = tokens(text, name, report), ifs = [];
    if (depth) grow(list.length, at);
    const on = (but = ifs.length) => ifs.slice(0, but).every((s) => s.on);   // (-1: around the last)
    let run = [];   // (the tokens between two directives: a macro's arguments may be on several lines)
    const flush = () => { for (const t of expand(run)) out.push(t); run = []; };
    for (let i = 0; i < list.length;) {
      const t = list[i];
      if (!(t.first && t.t === '#' && t.k === 'p')) { if (on()) run.push(t); i++; continue; }
      const end = lineOf(list, i), rest = list.slice(i + 1, end);
      i = end;
      flush();
      report.where = () => t;
      if (!rest.length) continue;
      try { directive(rest[0], rest.slice(1), { ifs, on, name, depth }); } catch (e) {
        if (!(e instanceof CompileError) || e instanceof EndError) throw e;
        report.error(e.at, e.message);
      }
    }
    flush();
    if (ifs.length) report.error(ifs.at(-1).at, `this #${ifs.at(-1).at.t} has no #endif`);
  }

  function directive(d, rest, { ifs, on, name, depth }) {
    const top = ifs.at(-1);
    switch (d.t) {
      case 'ifdef': case 'ifndef':
        if (rest[0]?.k !== 'id') throw new CompileError(d, `#${d.t} needs a name`);
        open(macros.has(rest[0].t) === (d.t === 'ifdef'));
        return;
      case 'if':
        // (one that cannot be read is open, and nothing in it is)
        ifs.push({ at: d, on: false, done: true, else: false });
        if (on(-1)) { const is = truth(d, rest); Object.assign(ifs.at(-1), { on: is, done: is }); }
        return;
      case 'elif':
        if (!top || top.else) throw new CompileError(d, '#elif without an #if');
        top.on = false;
        if (!top.done && on(-1)) { top.on = truth(d, rest); top.done = top.on; }
        return;
      case 'else':
        if (!top || top.else) throw new CompileError(d, '#else without an #if');
        top.on = !top.done; top.done = true; top.else = true;
        return;
      case 'endif':
        if (!ifs.pop()) throw new CompileError(d, '#endif without an #if');
        return;
      default:
    }
    if (!on()) return;
    switch (d.t) {
      case 'define': define(d, rest); return;
      case 'undef':
        if (rest[0]?.k !== 'id') throw new CompileError(d, '#undef needs a name');
        macros.delete(rest[0].t);
        return;
      case 'include': include(d, rest, name, depth); return;
      case 'pragma': pragma(d, rest); return;
      case 'error': throw new CompileError(d, `#error ${text(rest)}`);
      case 'warning': report.warning(d, `#warning ${text(rest)}`); return;
      default: throw new CompileError(d, `#${d.t} is no directive of C`);
    }
    function open(is) { ifs.push({ at: d, on: is, done: is, else: false }); }
  }

  const text = (list) => list.map((t, i) => (i && t.space ? ' ' : '') + t.t).join('');

  function define(d, rest) {
    const [id, ...after] = rest;
    if (id?.k !== 'id') throw new CompileError(d, '#define needs a name');
    let params = null, body = after;
    if (after[0]?.t === '(' && !after[0].space) {
      const close = after.findIndex((t) => t.t === ')'), inside = after.slice(1, close);
      if (close < 0 || inside.some((t, i) => (i % 2 ? t.t !== ',' : t.k !== 'id')) || (inside.length && inside.length % 2 === 0)) throw new CompileError(d, `#define ${id.t}: its parameters are names, with commas between them`);
      params = inside.filter((t) => t.k === 'id').map((t) => t.t);
      body = after.slice(close + 1);
    }
    if (params && body.some((t) => t.t === '#' || t.t === '##')) throw new CompileError(d, '# and ## in a macro are not supported yet');
    const old = macros.get(id.t), same = (m) => JSON.stringify([m.params, m.body.map((t) => t.t)]);
    const now = { name: id.t, params, body };
    if (old && same(old) !== same(now)) report.warning(d, `${id.t} is defined again, otherwise`);
    macros.set(id.t, now);
  }

  function include(d, rest, from, depth) {
    const list = rest[0]?.t === '<' || rest[0]?.k === 'str' ? rest : expand(rest);
    const system = list[0]?.t === '<';
    const name = system ? text(list.slice(1, list.findIndex((t) => t.t === '>'))) : list[0]?.k === 'str' ? list[0].t.slice(1, -1) : null;
    if (!name) throw new CompileError(d, '#include needs a file: <xc.h> or "name.h"');
    if (!system) {
      const folder = from.includes('/') ? from.slice(0, from.lastIndexOf('/') + 1) : '';
      const found = [folder + name, name].map(plain).find((n) => Object.hasOwn(files, n));
      if (found) { source(found, files[found], depth + 1, d); return; }
    }
    if (!Object.hasOwn(HEADERS, name)) throw new CompileError(d, system ? `<${name}> is not a header this compiler has: it has ${Object.keys(HEADERS).map((h) => `<${h}>`).join(', ')}` : `there is no file "${name}"`);
    if (headers.has(name)) return;
    headers.add(name);
    source(name, HEADERS[name], depth + 1, d);
  }

  function pragma(d, rest) {
    if (rest[0]?.t !== 'config') { report.warning(d, `#pragma ${rest[0]?.t ?? ''} is ignored`.replace('  ', ' ')); return; }
    // (as written, or in quotes; each part once)
    const parts = tokens(rest.slice(1).map((t) => ` ${t.k === 'str' || t.k === 'chr' ? t.t.slice(1, -1) : t.t}`).join(''), d.file, report);
    for (let i = 0; i < parts.length || i === 0; i += 4) {
      const [name, eq, value, comma] = parts.slice(i, i + 4);
      if (name?.k !== 'id' || eq?.t !== '=' || !['id', 'num'].includes(value?.k) || (comma && (comma.t !== ',' || i + 4 >= parts.length))) throw new CompileError(d, '#pragma config is written SETTING = VALUE, with commas between several');
      configs.push({ name: name.t, value: value.t, at: d });
    }
  }

  // ---- the macros: each token carries the names it came from (hide), which are not expanded again in it
  function expand(list) {
    const input = [...list].reverse(), res = [];
    while (input.length) {
      const t = input.pop(), m = t.k === 'id' && !t.hide?.has(t.t) ? macros.get(t.t) : null;
      if (!m) { res.push(t); continue; }
      report.where = () => t;
      const hide = new Set([...(t.hide ?? []), m.name]);
      let body = m.body;
      if (m.params) {
        if (input.at(-1)?.t !== '(') { res.push(t); continue; }
        const args = argumentsOf(input, t);
        if (args.length === 1 && !args[0].length && !m.params.length) args.pop();
        if (args.length !== m.params.length) throw new CompileError(t, `${m.name} takes ${m.params.length} argument(s), not ${args.length}`);
        const done = args.map((a) => expand(a));
        const given = m.body.map((b) => (b.k === 'id' ? done[m.params.indexOf(b.t)] : null) ?? [b]);
        grow(given.reduce((n, g) => n + g.length, 0), t);
        body = given.flat();
      } else grow(body.length, t);
      // (its tokens are on the line that uses it)
      for (const b of [...body].reverse()) input.push({ ...b, file: t.file, line: t.line, first: false, hide: new Set([...(b.hide ?? []), ...hide]) });
    }
    return res;
  }
  function argumentsOf(input, name) {
    const args = [[]];
    let depth = 0;
    input.pop();
    for (;;) {
      const t = input.pop();
      if (!t) throw new CompileError(name, `${name.t}: its ) is missing`);
      if (t.t === ')' && t.k === 'p' && depth-- === 0) return args;
      if (t.t === '(' && t.k === 'p') depth++;
      if (t.t === ',' && t.k === 'p' && depth === 0) args.push([]);
      else args.at(-1).push(t);
    }
  }

  // ---- #if's expression: integers of 32 bits, an unknown name 0
  function truth(d, rest) {
    const list = [];
    for (let i = 0; i < rest.length; i++) {
      if (rest[i].t !== 'defined') { list.push(rest[i]); continue; }
      const paren = rest[i + 1]?.t === '(', id = rest[i + (paren ? 2 : 1)];
      if (id?.k !== 'id' || (paren && rest[i + 3]?.t !== ')')) throw new CompileError(d, 'defined needs a name');
      list.push({ ...id, k: 'num', t: macros.has(id.t) ? '1' : '0' });
      i += paren ? 3 : 1;
    }
    const value = conditionValue(d, expand(list));
    return value !== 0n;
  }

  try { source(main, files[main], 0, { file: main, line: 1 }); } catch (e) {
    if (!(e instanceof CompileError)) throw e;
    report.error(e.at, e.message);
  }
  return { out, headers, configs };
}

const plain = (p) => { const out = []; for (const s of p.split('/')) { if (s === '..' && out.length) out.pop(); else if (s !== '.' && s !== '') out.push(s); } return out.join('/'); };

const LEVELS = [['||'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
function conditionValue(d, list) {
  let i = 0;
  const b = (x) => (x ? 1n : 0n), fail = (why) => { throw new CompileError(d, `#${d.t}: ${why}`); };
  const ops = {
    '||': (x, y) => b(x || y), '&&': (x, y) => b(x && y), '|': (x, y) => x | y, '^': (x, y) => x ^ y, '&': (x, y) => x & y,
    '==': (x, y) => b(x === y), '!=': (x, y) => b(x !== y), '<': (x, y) => b(x < y), '>': (x, y) => b(x > y), '<=': (x, y) => b(x <= y), '>=': (x, y) => b(x >= y),
    '<<': (x, y) => x << (y & 63n), '>>': (x, y) => x >> (y & 63n), '+': (x, y) => x + y, '-': (x, y) => x - y, '*': (x, y) => x * y,
    '/': (x, y) => (y ? x / y : fail('division by zero')), '%': (x, y) => (y ? x % y : fail('division by zero')),
  };
  function level(l) {
    if (l === LEVELS.length) return unary();
    let x = level(l + 1);
    while (list[i]?.k === 'p' && LEVELS[l].includes(list[i].t)) { const op = list[i++].t; x = ops[op](x, level(l + 1)); }
    return x;
  }
  function choice() {
    const c = level(0);
    if (list[i]?.t !== '?') return c;
    i++;
    const x = choice();
    if (list[i++]?.t !== ':') fail('its : is missing');
    const y = choice();
    return c ? x : y;
  }
  function unary() {
    const t = list[i++];
    if (!t) return fail('its expression is not complete');
    if (t.t === '(') { const x = choice(); if (list[i++]?.t !== ')') fail('its ) is missing'); return x; }
    if (t.t === '!') return b(!unary());
    if (t.t === '-') return -unary();
    if (t.t === '+') return unary();
    if (t.t === '~') return ~unary();
    if (t.k === 'id') return 0n;
    if (t.k === 'chr') return BigInt(charValue(t.t) ?? fail(`${t.t} is no character`));
    const n = t.k === 'num' ? intValue(t.t) : { wrong: `'${t.t}' cannot be in it` };
    return n.wrong ? fail(n.wrong) : BigInt(n.v);
  }
  const v = choice();
  if (i < list.length) fail(`'${list[i].t}' is not expected`);
  return v;
}
