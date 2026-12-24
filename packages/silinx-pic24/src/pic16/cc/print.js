// silinx-pic24/pic16-cc - <stdio.h>'s printf and sprintf (#10325), of whole numbers and text (C11 7.21.6): the format is read here,
// not on the chip. Each format becomes a function of its own, in C, that is given the values and writes the format's texts and its
// values in turn; what writes a number or a string is there once, with only what the program's formats ask of it. printf
// sends each character by the program's putch; sprintf writes them in its array, with the 0 at the end.
//
// A value is what its conversion says, or an error: C leaves printf("%d", a long) undefined, and most chips print nonsense.

import { preprocess } from './pre.js';
import { Parser } from './parse.js';
import { CompileError } from './report.js';
import { cast, chain, value } from './tree.js';
import { I16, STDINT, U8, VOID, isNumber, pointerTo, promoted } from './types.js';

export const PRINT_FUNCTIONS = ['printf', 'sprintf'];

/** The most a width or a precision is: its count is a byte, with the sign and the 0x. */
const MOST = 200, NONE = 255;
const TEXT = pointerTo(U8, { const: true }), PLACE = pointerTo(U8), FILE = '<stdio.h>';
const BASE = { d: 10, i: 10, u: 10, x: 16, X: 16, o: 8 };
const HOW = { signed: 1, '+': 2, ' ': 4, '-': 8, 0: 16, '#': 32, upper: 64 };

/** A format's parts: { text (its characters' codes) } and its conversions { said, c, flags, width, digits (its precision, null: none), size (bytes) }. */
export function partsOf(codes, fail) {
  const format = String.fromCharCode(...codes), parts = [];
  const text = (c) => { if (!parts.at(-1)?.text) parts.push({ text: [] }); parts.at(-1).text.push(c); };
  for (let i = 0; i < codes.length && codes[i] !== 0;) {
    if (format[i] !== '%') { text(codes[i++]); continue; }
    const m = /^%([-+ 0#]*)(\*|\d*)(?:\.(\*|\d*))?(hh|h|ll|l|[jztL])?([^\0]?)/.exec(format.slice(i)), [said, flags, width, digits, long = '', c] = m;
    i += said.length;
    if (said === '%%') { text(37); continue; }
    const seen = said.replace(/[^ -~]/g, '?');
    if (!c) fail(`the format ends in the middle of a conversion, ${seen}: a % alone is written %%`);
    if (/[fFeEgGaA]/.test(c)) fail(`${seen} is not supported: there is no float; print the whole part and the rest, each a %d`);
    if (!/[diuxXocs]/.test(c)) fail(`${seen} is not supported: there are %d %i %u %x %X %o %c %s and %%`);
    if (width === '*' || digits === '*') fail(`${seen}: a width that is a value is not supported: write it as a number`);
    if (/^(ll|[jztL])$/.test(long) || (long && /[cs]/.test(c))) fail(`${seen}: ${long} is not supported there: h, hh and l are, before d i u x X o`);
    const wrong = [...flags].find((f) => (/[+ ]/.test(f) ? !/[di]/.test(c) : f === '#' ? !/[xXo]/.test(c) : f === '0' && /[cs]/.test(c)));
    if (wrong) fail(`${seen}: the flag '${wrong}' does nothing with %${c}`);
    if (c === 'c' && digits !== undefined) fail(`${seen}: a character has no precision`);
    for (const n of [width, digits]) if (Number(n) > MOST) fail(`${seen}: ${n} is over ${MOST}, the most here`);
    // (a character's width is spaces that are known here)
    const spaces = c === 'c' ? Math.max(0, width - 1) : 0, left = flags.includes('-');
    if (!left) for (let k = 0; k < spaces; k++) text(32);
    parts.push({ said: seen, c, flags: new Set(flags), width: Number(width), digits: digits === undefined ? null : Number(digits), size: { hh: 1, l: 4 }[long] ?? 2 });
    if (left) for (let k = 0; k < spaces; k++) text(32);
  }
  return parts;
}

/** The type a conversion's value is given to. */
const typeOf = ({ c, size }) => (c === 's' ? TEXT : c === 'c' ? U8 : STDINT[`${/[di]/.test(c) ? '' : 'u'}int${8 * size}_t`]);
/** The least that a conversion writes. */
const leastOf = (p) => (p.text ? p.text.length : Math.max(p.width, p.c === 's' ? 0 : p.c === 'c' ? 1 : p.digits ?? 1));

// a value for its conversion: what C's rules make of it (a char is an int) has to be what the conversion takes
function given(e, p, fail) {
  const v = value(e), { type } = v, text = p.c === 's';
  if (text ? !(type.pointer && isNumber(type.to) && type.to.size === 1) : !isNumber(type)) fail(`${p.said} takes ${text ? 'a string' : 'a number'}, not ${type.name}${type.pointer && !text ? ': a string is %s' : text && isNumber(type) ? ': a character is %c' : ''}`, e.at);
  if (text) return cast(v, TEXT, e.at, true);
  const long = promoted(type).size === 4;
  if (long !== (p.size === 4)) fail(`${p.said} takes ${p.size === 4 ? 'a long' : 'an int'}, not ${type.name}${p.c === 'c' ? '' : `: that is %${long ? 'l' : ''}${p.c}`}`, e.at);
  return cast(v, typeOf(p), e.at);
}

/** The program's printf and sprintf: call() at each of them, then finish() when the whole program is read. */
export class Prints {
  constructor(names) { this.names = names; this.made = new Map(); }

  /** A call's function and its values: { fn, args, warning (a text, or null) }. */
  call(name, list, t) {
    const fail = (text, at = t) => { throw new CompileError(at, text); }, memory = name === 'sprintf', [format, ...values] = memory ? list.slice(1) : list;
    if (!format) fail(`${name} takes ${memory ? 'an array and a format' : 'a format'}: ${memory ? 'sprintf(text, "%d", n)' : 'printf("%d\\n", n)'}`);
    if (!format.sym?.string) fail(`${name}'s format is a string written there${value(format).type.pointer ? `: a text of the program's is ${memory ? 'sprintf(to, "%s", text)' : 'printf("%s", text)'}` : ''}`, format.at);
    const codes = format.sym.init.map((x) => x.v).slice(0, -1), parts = partsOf(codes, (text) => fail(text, format.at)), wanted = parts.filter((p) => p.c);
    if (wanted.length !== values.length) fail(`the format takes ${wanted.length} value(s), and ${values.length} ${values.length === 1 ? 'is' : 'are'} given`);
    const args = values.map((e, i) => given(e, wanted[i], fail));
    if (memory) args.unshift(cast(list[0], PLACE));
    const key = `${name} ${codes}`;
    if (!this.made.has(key)) this.made.set(key, { kind: 'function', name, type: I16, params: args.map((a) => ({ type: a.type })), static: false, defined: false, at: null, header: 'stdio.h', print: { memory, parts, calls: 0, alone: 0, at: t } });
    const fn = this.made.get(key);
    fn.print.calls++;
    return { fn, args, warning: memory ? tooShort(args[0], parts) : null };
  }

  /** Each of them written in C and read; putch: the program's, or undefined. An error is a CompileError. */
  finish(putch) {
    if (!this.made.size) return [];
    const { here, named } = putch ?? {}, fns = [...this.made.values()], shared = { names: new Map(), structs: new Map(), strings: new Map() }, helpers = [];
    for (const memory of [false, true]) {
      const its = fns.filter((f) => f.print.memory === memory);
      if (!its.length) continue;
      if (!memory) shared.names.set('putch', outOf(putch, its[0].print.at));
      const wanted = its.flatMap((f) => f.print.parts), counted = memory || its.some((f) => f.print.calls > f.print.alone), kind = { memory, counted, id: memory ? 'sprint' : 'print' };
      const number = numberOf(wanted.filter((p) => BASE[p.c]), kind), string = stringOf(wanted, kind);
      const source = [memory ? '' : `${putch.type.name} putch(${putch.params[0].type.name});`, number.source, string.source].join('\n');
      helpers.push(...this.read(source, shared));
      its.forEach((f, i) => { const id = `${kind.id}${i}`; shared.names.set(id, f); this.read(`${source.replace(/ \{[^]*?\n\}/g, ';')}\n${formatOf(f, id, kind, number, string)}`, shared); });
    }
    if (putch) Object.assign(putch, { here, named });   // (its prototype here is not where the program has it)
    for (const f of helpers) f.name = f.name.replace(/^(s?print)_/, '$1f\'s ').replace('_', ' ');
    return [...helpers, ...fns].map((f) => Object.assign(f, { at: null, called: f.print?.at ?? fns[0].print.at }));
  }
  read(source, shared) {
    const report = { error: (at, said) => { throw new Error(`pic16-cc: ${FILE}: ${said}\n${source}`); }, warning: () => {} };
    return new Parser(preprocess({ [FILE]: source }, FILE, report), { names: this.names, shared, report, file: FILE, own: true }).read();
  }
}

// (an array of the program's that the shortest text does not fit in, with its 0)
function tooShort(to, parts) {
  const { base, off, indexes } = chain(to), least = parts.reduce((n, p) => n + leastOf(p), 1);
  if (base?.op !== 'var' || !base.type.array || indexes.length || base.type.size - off >= least) return null;
  return `sprintf writes ${least} bytes at least, its 0 too, and ${base.sym.name} has ${Math.max(0, base.type.size - off)}${off ? ' from there' : ''}`;
}
function outOf(putch, at) {
  if (!putch?.defined || putch.kind !== 'function') throw new CompileError(at, 'printf sends its characters by the program\'s putch, and there is none: void putch(char c) { … }, which sends one');
  const { params, type } = putch;
  if (params.length !== 1 || !isNumber(params[0].type) || params[0].type.bit || params[0].type.bool || (type !== VOID && !isNumber(type))) throw new CompileError(putch.named, 'printf\'s putch takes a character and returns nothing: void putch(char c)');
  return putch;
}

// ---- in C. A character goes to putch, counted where a result is used; or to the array, by a pointer that is given back.
const writing = ({ memory, counted }) => ({
  put: memory ? (c) => `*to = ${c}; to++;` : (c) => `putch(${c});${counted ? ' k++;' : ''}`,
  type: memory ? 'char *' : counted ? 'unsigned int ' : 'void ',
  first: memory ? 'char *to, ' : '',
  start: !memory && counted ? 'unsigned int k = 0; ' : '',
  end: memory ? ' return to;' : counted ? ' return k;' : '',
});

/** What writes a number, for these conversions: { source, call(p, value) }. Its digits come last first, by a division of a bit at a time. */
function numberOf(list, kind) {
  if (!list.length) return { source: '' };
  const { put, type, first, start, end } = writing(kind), has = (f) => list.some((p) => p.flags.has(f)), bases = [...new Set(list.map((p) => BASE[p.c]))];
  const zero = (p) => p.flags.has('0') && !p.flags.has('-') && p.digits === null, zeros = list.some((p) => zero(p) && p.width);
  const long = list.some((p) => p.size === 4), signed = list.some((p) => /[di]/.test(p.c)), upper = list.some((p) => p.c === 'X'), lower = list.some((p) => p.c === 'x');
  const width = list.some((p) => p.width), left = width && has('-'), hash = has('#'), digits = zeros || (hash && has8(list)) || list.some((p) => p.digits !== null);
  const howOf = (p) => (/[di]/.test(p.c) ? HOW.signed : 0) | (p.c === 'X' ? HOW.upper : 0) | [...p.flags].reduce((n, f) => n | (f === '0' ? (zero(p) && p.width ? HOW[0] : 0) : f === ' ' && p.flags.has('+') ? 0 : HOW[f]), 0);
  const same = new Set(list.map(howOf)).size === 1, how = (f) => (same ? (howOf(list[0]) & HOW[f] ? '1' : '0') : `(how & ${HOW[f]})`), base = bases.length > 1 ? 'base' : bases[0];
  const bits = long ? 32 : 16, top = long ? '0x80000000' : '0x8000', sign = signed || has('+') || has(' '), letters = upper && lower ? `(${how('upper')} ? 'A' - 10 : 'a' - 10)` : upper ? '(\'A\' - 10)' : '(\'a\' - 10)';
  const params = [`${first}unsigned ${long ? 'long' : 'int'} v`, !same && 'unsigned char how', bases.length > 1 && 'unsigned char base', width && 'unsigned char width', digits && 'unsigned char digits'].filter(Boolean);
  const spaces = `while (width > all) { ${put('\' \'')} width--; }`, id = `${kind.id}_number`, hex = bases.length > 1 ? ' && base == 16' : '';
  const source = [`${type}${id}(${params.join(', ')}) {`,
    `  char text[${bases.includes(8) ? (long ? 11 : 6) : long ? 10 : 5}]; unsigned char n = 0, i, r${sign ? ', sign = 0' : ''}${hash ? ', hex = 0' : ''}${width || digits ? ', all = 0' : ''}; ${start}`,
    signed && `  if (${how('signed')}) { if (v & ${top}) { v = -v; sign = '-'; }${has('+') ? ` else if (${how('+')}) sign = '+';` : ''}${has(' ') ? ` else if (${how(' ')}) sign = ' ';` : ''} }`,
    `  ${digits ? 'while (v)' : 'do'} {`,
    `    r = 0; i = ${bits};`,
    `    do { r <<= 1; if (v & ${top}) r |= 1; v <<= 1; if (r >= ${base}) { r -= ${base}; v |= 1; } } while (--i);`,
    `    ${bases.includes(16) ? `if (r > 9) r += ${letters}; else r += '0';` : 'r += \'0\';'}`,
    '    text[n] = r; n++;',
    `  }${digits ? '' : ' while (v);'}`,
    // (a 0 has no 0x)
    hash && bases.includes(16) && `  if (${how('#')}${hex} && ${digits ? 'n' : '(n != 1 || text[0] != \'0\')'}) { hex = 1; all = 2; }`.replace(' all = 2;', width || digits ? ' all = 2;' : ''),
    (width || digits) && sign && '  if (sign) all++;',
    zeros && `  if (${how(0)} && width > all) digits = width - all;`,
    hash && has8(list) && `  if (${how('#')}${bases.length > 1 ? ' && base == 8' : ''} && digits <= n) digits = n + 1;`,
    digits && '  if (digits < n) digits = n;',
    width && `  all += ${digits ? 'digits' : 'n'};`,
    width && `  ${left ? `if (!${how('-')}) ` : ''}${spaces}`,
    sign && `  if (sign) { ${put('sign')} }`,
    hash && bases.includes(16) && `  if (hex) { ${put('\'0\'')} ${put(upper && lower ? `${how('upper')} ? 'X' : 'x'` : upper ? '\'X\'' : '\'x\'')} }`,
    digits && `  while (digits > n) { ${put('\'0\'')} digits--; }`,
    `  while (n) { n--; ${put('text[n]')} }`,
    left && `  ${spaces}`,
    `  ${end}`, '}'].filter(Boolean).join('\n');
  // (a signed value goes with its sign to the size that the function takes)
  const call = (p, v) => `${id}(${[`${kind.memory ? 'p, ' : ''}${v}`, !same && howOf(p), bases.length > 1 && BASE[p.c], width && String(p.width), digits && String(p.digits ?? 1)].filter((x) => x !== false).join(', ')})`;
  return { source, call };
}
const has8 = (list) => list.some((p) => p.c === 'o' && p.flags.has('#'));

/** What writes a string, whole, and one in a width or with a precision, where the formats ask for them: { source, call(p, value) }. */
function stringOf(wanted, kind) {
  const { put, type, first, start, end } = writing(kind), isField = (p) => p.c === 's' && Boolean(p.width || p.digits !== null), fields = wanted.filter(isField), left = fields.some((p) => p.flags.has('-'));
  const plain = wanted.some((p) => (p.text ? p.text.length > 1 : p.c === 's' && !isField(p))), to = kind.memory ? 'p, ' : '';
  const spaces = `while (n < width) { ${put('\' \'')} width--; }`;
  const source = [plain && `${type}${kind.id}_text(${first}const char *s) {\n  char c; ${start}while (c = *s) { ${put('c')} s++; }${end}\n}`,
    fields.length && `${type}${kind.id}_field_text(${first}const char *s, unsigned char width, unsigned char most${left ? ', unsigned char left' : ''}) {
  char c; const char *q = s; unsigned char n = 0; ${start}
  while (n < width && n < most && *q) { q++; n++; }
  ${left ? 'if (!left) ' : ''}${spaces}
  while (most && (c = *s)) { ${put('c')} s++; if (most != ${NONE}) most--; }
  ${left ? spaces : ''}${end}\n}`].filter(Boolean).join('\n');
  const call = (p, v) => (isField(p) ? `${kind.id}_field_text(${to}${v}, ${p.width}, ${p.digits ?? NONE}${left ? `, ${p.flags.has('-') ? 1 : 0}` : ''})` : `${kind.id}_text(${to}${v})`);
  return { source, call };
}

// a format's own function
function formatOf({ params, print: { memory, parts, calls, alone } }, id, kind, number, string) {
  const used = calls > alone, add = (x) => (memory ? `p = ${x};` : kind.counted ? `k += ${x};` : `${x};`), one = (c) => (memory ? `*p = ${c}; p++;` : `putch(${c});${kind.counted ? ' k++;' : ''}`);
  const text = (codes) => (codes.length === 1 ? one(codes[0]) : add(string.call({ c: 's', width: 0, digits: null, flags: new Set() }, `"${codes.map((c) => `\\${c.toString(8).padStart(3, '0')}`).join('')}"`)));
  let i = memory ? 1 : 0;
  const lines = parts.map((p) => {
    if (p.text) return text(p.text);
    const v = `a${i++}`;
    return p.c === 'c' ? one(v) : add((p.c === 's' ? string : number).call(p, v));
  });
  return `int ${id}(${params.map((p, n) => (p.type === TEXT ? `const char *a${n}` : p.type === PLACE ? `char *a${n}` : `${p.type.name} a${n}`)).join(', ') || 'void'}) {
  ${memory ? 'char *p = a0;' : kind.counted ? 'unsigned int k = 0;' : ''}
  ${lines.join('\n  ')}
  ${memory ? '*p = 0; ' : ''}return ${!used ? '0' : memory ? 'p - a0' : 'k'};\n}`;
}
