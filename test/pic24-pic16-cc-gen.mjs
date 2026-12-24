// Test helper (not a test file): random C programs for the PIC16 compiler's comparison with avr-gcc (#10325): from a seed, so
// one that fails is made again. Everything the compiler takes in integers of 8 and 16 bits, and nothing whose result C
// leaves open: shifts are by less than the width, a function called inside an expression changes nothing outside it, a
// variable is changed once in an expression that reads it nowhere else, every loop ends.

export function random(seed) {
  let s = seed >>> 0;
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { below: (n) => Math.floor(next() * n), pick: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
}
const TYPES = ['unsigned char', 'signed char', 'unsigned int', 'int'];
const EDGES = ['0', '1', '2', '3', '7', '8', '15', '16', '100', '127', '128', '129', '200', '254', '255', '256', '257', '300', '1000', '32767', '32768U', '65535U', '0x8000', '0xff00', '0x00f0', '0x0100', '40000U', '(-1)', '(-2)', '(-128)', '(-129)', '(-32767)', '\'A\''];

/** { source (main1() and its functions), names (its variables) }: size its statements; wide: variables enough for every
 *  bank; long: functions enough for more than a page. */
export function program(seed, { size = 8, wide = false, long = false } = {}) {
  const r = random(seed), globals = Array.from({ length: (wide ? 110 : 8) + r.below(5) }, (_, i) => ({ name: `g${i}`, type: r.pick(TYPES), volatile: r.chance(0.2) }));
  const functions = [];
  let loops = 0;

  function expr(vars, depth, calls = true) {
    if (depth <= 0 || r.chance(0.15)) return r.chance(0.35) ? r.pick(EDGES) : r.pick(vars).name;
    const e = (d = 1) => expr(vars, depth - d, calls);
    switch (r.below(14)) {
      case 0: case 1: case 2: case 3: return `(${e()} ${r.pick(['+', '-', '+', '-', '&', '|', '^'])} ${e()})`;
      case 4: return `(${e()} ${r.pick(['==', '!=', '<', '>', '<=', '>='])} ${e()})`;
      case 5: return `(${e()} ${r.pick(['&&', '||'])} ${e()})`;
      case 6: return `(${r.pick(['-', '~', '!', '+'])}${e()})`;
      case 7: return `((${r.pick(TYPES)})${e()})`;
      case 8: return `(${e()} ? ${e()} : ${e()})`;
      // (what is shifted to the left is made unsigned: of a negative value C does not say it)
      case 9: return r.chance(0.5) ? `((unsigned int)${e()} << ${r.below(16)})` : `((${r.pick(TYPES)})${e()} >> ${r.below(16)})`;
      case 10: return r.chance(0.5) ? `((unsigned int)${e()} << (${e()} & 15))` : `(((${r.pick(['int', 'unsigned int'])})${e()}) >> (${e()} & 15))`;
      case 11: return `(${e()} & ${1 << r.below(15)})`;
      case 12: { const f = calls && functions.filter((x) => x.pure); return f && f.length ? callOf(r.pick(f), vars, depth) : e(); }
      default: return `(${e()} ${r.pick(['+', '-', '^', '<', '=='])} ${r.pick(EDGES)})`;
    }
  }
  const callOf = (f, vars, depth) => `${f.name}(${f.params.map(() => expr(vars, depth - 1)).join(', ')})`;

  function statements(vars, set, n, depth, pure) {
    const out = [], pad = '  '.repeat(4 - depth);
    for (let i = 0; i < n; i++) {
      const x = r.pick(set).name, block = (m) => `{\n${statements(vars, set, m, depth - 1, pure)}${pad}}`;
      switch (r.below(depth > 0 ? 12 : 7)) {
        case 0: case 1: case 2: out.push(`${x} = ${expr(vars, 3)};`); break;
        case 3: out.push(`${x} ${r.pick(['+=', '-=', '&=', '|=', '^='])} ${expr(vars, 2)};`); break;
        case 4: out.push(r.chance(0.5) ? `${x} ${r.pick(['<<=', '>>='])} ${r.below(8)};`.replace(/^(\w+) <<= /, (m, v) => (/unsigned/.test(vars.find((y) => y.name === v).type) ? m : `${v} >>= `)) : `${r.pick([`${x}++`, `${x}--`, `++${x}`, `--${x}`])};`); break;
        case 5: { const other = vars.filter((y) => y.name !== x), y = r.pick(set.filter((z) => z.name !== x)).name; out.push(`${x} = ${r.pick([`${y}++`, `--${y}`, `(${y}++, ${expr(vars.filter((z) => z.name !== x), 1)})`, `(${y} = ${expr(other.filter((z) => z.name !== y), 2)})`, `(${y} ^= ${expr(other.filter((z) => z.name !== y), 1)})`])};`); break; }
        case 6: {
          const f = functions.filter((g) => pure ? g.pure : true);
          if (f.length) { const g = r.pick(f); out.push(`${r.chance(0.5) ? `${x} = ` : ''}${callOf(g, vars, 2)};`); }
          break;
        }
        case 7: case 8: out.push(`if (${expr(vars, 3)}) ${block(1 + r.below(2))}${r.chance(0.5) ? ` else ${block(1 + r.below(2))}` : ''}`); break;
        case 9: { const v = `i${loops++}`; out.push(`{ ${r.pick(TYPES)} ${v}; for (${v} = 0; ${v} < ${1 + r.below(6)}; ${v}++) {\n${statements([...vars, { name: v, type: 'int' }], set, 2, depth - 1, pure)}${r.chance(0.3) ? `${pad}  if (${expr(vars, 1)}) ${r.pick(['break', 'continue'])};\n` : ''}${pad}} }`); break; }
        case 10: { const v = `i${loops++}`; out.push(`{ unsigned char ${v} = ${1 + r.below(5)}; ${r.chance(0.5) ? `while (${v}--) ${block(1)}` : `do ${block(1)} while (--${v});`} }`); break; }
        default: out.push(block(2));
      }
    }
    return out.map((l) => `${pad}${l}\n`).join('');
  }

  for (let i = 0, n = long ? 9 + r.below(4) : r.below(5); i < n; i++) {
    const pure = r.chance(0.6), params = Array.from({ length: r.below(4) }, (_, k) => ({ name: `p${k}`, type: r.pick(TYPES) }));
    const locals = Array.from({ length: 2 + r.below(2) }, (_, k) => ({ name: `v${k}`, type: r.pick(TYPES) })), type = r.pick(TYPES), mine = [...params, ...locals];
    const text = `${r.chance(0.5) ? 'static ' : ''}${type} f${i}(${params.map((p) => `${p.type} ${p.name}`).join(', ') || 'void'}) {\n${locals.map((v) => `  ${v.type} ${v.name} = ${expr([...params, ...globals], 1)};\n`).join('')}${statements([...mine, ...globals], pure ? mine : [...mine, ...globals], (long ? 5 : 1) + r.below(4), 2, pure)}  return ${expr([...mine, ...globals], 2)};\n}\n`;
    functions.push({ name: `f${i}`, pure, params, text });
  }
  const body = statements(globals, globals, size, 3, false);
  const first = (t) => (t === 'signed char' ? r.below(256) - 128 : t === 'unsigned char' ? r.below(256) : t === 'int' ? r.below(65535) - 32767 : `${r.below(65536)}U`);
  const source = `${globals.map((g) => `${g.volatile ? 'volatile ' : ''}${g.type} ${g.name}${r.chance(0.8) ? ` = ${first(g.type)}` : ''};\n`).join('')}${functions.map((f) => f.text).join('')}static void main1(void) {\n${body}}\n`;
  return { source, names: globals.map((g) => g.name) };
}

// ---- the rest of the language: 32 bits, * / %, switch, arrays in both memories, pointers, structs
const WIDE = [...TYPES, 'unsigned long', 'long'];
const EDGES_32 = [...EDGES, '65536UL', '0x7fffffffL', '0x80000000UL', '0xffffffffUL', '100000L', '(-100000L)', '1000000UL', '0x00ff00ffUL'];

/** As program(): { source, names (what is compared: expressions of 16 bits) }. An index is a variable's low bits, a pointer
 *  goes to an array's first half and is read in the four elements from there, a divisor is never 0 (nor -1), and what a pointer may
 *  reach is changed by itself, never inside an expression. */
export function rich(seed, { size = 8 } = {}) {
  const r = random(seed ^ 0x5eed), first = (t) => (t === 'signed char' ? r.below(256) - 128 : t === 'unsigned char' ? r.below(256) : t === 'int' ? r.below(65535) - 32767 : t === 'unsigned int' ? `${r.below(65536)}U` : t === 'long' ? `${r.below(4e9) - 2e9}L` : `${r.below(4294967296)}UL`);
  const list = (t, n) => `{ ${Array.from({ length: n }, () => first(t)).join(', ')} }`;
  const plain = Array.from({ length: 6 + r.below(4) }, (_, i) => ({ name: `g${i}`, type: r.pick(WIDE), volatile: r.chance(0.15) }));
  const arrays = Array.from({ length: 2 + r.below(2) }, (_, i) => ({ name: `a${i}`, type: r.pick(i ? WIDE : TYPES), volatile: r.chance(0.1) })).map((a) => ({ ...a, p: `p${a.name.slice(1)}` }));
  const tables = Array.from({ length: 1 + r.below(2) }, (_, i) => ({ name: `t${i}`, type: r.pick(WIDE), count: r.pick([8, 8, 16, 256]) }));
  // (a pointer to a const of the first array's type: to it or to a table)
  tables.push({ name: 'tc', type: arrays[0].type, count: 8 });
  const members = [{ name: 'b', type: 'unsigned char' }, { name: 'i', type: r.pick(TYPES) }, { name: 'l', type: r.pick(WIDE) }];
  const index = (n) => (r.chance(0.3) ? `${r.below(n)}` : `${r.pick(plain).name} & ${n - 1}`);
  const elements = () => [
    ...arrays.flatMap((a) => [{ name: `${a.name}[${index(8)}]`, type: a.type }, { name: `${a.p}[${index(4)}]`, type: a.type }, { name: `*${a.p}`, type: a.type }]),
    { name: `m[${index(2)}][${index(4)}]`, type: 'int' }, ...members.flatMap((x) => [{ name: `s0.${x.name}`, type: x.type }, { name: `sa[${index(4)}].${x.name}`, type: x.type }, { name: `ps->${x.name}`, type: x.type }]), { name: `sa[${index(4)}].v[${index(2)}]`, type: 'unsigned int' }];
  const constants = () => [...tables.map((t) => ({ name: `${t.name}[${index(t.count)}]`, type: t.type })), { name: `cp[${index(4)}]`, type: arrays[0].type }, { name: `sc[${index(2)}].i`, type: members[1].type }];
  const leaf = (vars) => (r.chance(0.25) ? r.pick(EDGES_32) : r.pick([...vars, ...vars, ...elements(), ...constants()]).name);

  function expr(vars, depth) {
    if (depth <= 0 || r.chance(0.12)) return leaf(vars);
    const e = (d = 1) => expr(vars, depth - d);
    switch (r.below(16)) {
      case 0: case 1: case 2: return `(${e()} ${r.pick(['+', '-', '&', '|', '^'])} ${e()})`;
      case 3: case 4: return `(${e()} * ${r.chance(0.5) ? r.pick(EDGES_32) : e()})`;
      case 5: return `(${e()} ${r.pick(['/', '%'])} ${r.pick(['2', '8', '10', '7U', '100L', '16UL', '255', '1000'])})`;
      case 6: return `(${e()} ${r.pick(['/', '%'])} ((${e()} & ${r.pick(['15', '0x7f', '0x3fff', '0xfffffUL'])}) | 1))`;
      case 7: return `(${e()} ${r.pick(['/', '%'])} -((int)(${e()} & 63) | 3))`;
      case 8: return `(${e()} ${r.pick(['==', '!=', '<', '>', '<=', '>='])} ${e()})`;
      case 9: return `(${e()} ${r.pick(['&&', '||'])} ${e()})`;
      case 10: return `(${r.pick(['-', '~', '!'])}${e()})`;
      case 11: return `((${r.pick(WIDE)})${e()})`;
      case 12: return `(${e()} ? ${e()} : ${e()})`;
      case 13: return `((unsigned long)${e()} << ${r.chance(0.5) ? r.below(32) : `(${e()} & 31)`})`;
      case 14: return `((${r.pick(['long', 'unsigned long'])})${e()} >> ${r.chance(0.5) ? r.below(32) : `(${e()} & 31)`})`;
      default: { const a = r.pick(arrays); return `f${a.name}(${r.pick([a.name, `&${a.name}[${index(4)}]`, a.p, `${a.name} + (${r.pick(plain).name} & 3)`])}, ${r.below(4) + 1})`; }
    }
  }
  function statements(vars, n, depth) {
    const out = [], pad = '  '.repeat(4 - depth), block = (m) => `{\n${statements(vars, m, depth - 1)}${pad}}`, target = () => (r.chance(0.5) ? r.pick(plain) : r.pick(elements())).name;
    for (let i = 0; i < n; i++) {
      const x = target(), a = r.pick(arrays);
      switch (r.below(depth > 0 ? 16 : 11)) {
        case 0: case 1: case 2: out.push(`${x} = ${expr(vars, 3)};`); break;
        case 3: out.push(`${x} ${r.pick(['+=', '-=', '&=', '|=', '^=', '*='])} ${expr(vars, 2)};`); break;
        case 4: out.push(`${x} ${r.pick(['/=', '%='])} ${r.pick(['3', '10U', '16', '1000L'])};`); break;
        case 5: { const y = x.startsWith('*') ? `(${x})` : x; out.push(`${r.pick([`${y}++`, `${y}--`, `++${x}`, `--${x}`])};`); break; }
        case 6: { const y = r.pick(plain), other = r.pick(elements()).name; if (!other.includes(y.name)) out.push(`${r.chance(0.5) ? `${y.name} = ${other.startsWith('*') ? `(${other})` : other}${r.pick(['++', '--'])}` : `${other} = ${r.pick([`${y.name}++`, `--${y.name}`])}`};`); break; }
        case 7: out.push(`${a.p} = ${r.pick([`${a.name}`, `&${a.name}[${index(4)}]`, `${a.name} + (${r.pick(plain).name} & 3)`])};`); break;
        case 8: out.push(r.pick([`ps = &sa[${index(4)}];`, 'ps = &s0;', `s0 = sa[${index(4)}];`, `sa[${index(4)}] = s0;`, `*ps = ${r.pick(['s0', `sc[${index(2)}]`, `sf(${expr(vars, 1)})`])};`, `s0 = sc[${index(2)}];`, `${r.pick(plain).name} = ps - sa == 2;`])); break;
        case 9: out.push(`cp = ${r.pick(['tc', arrays[0].name, `&tc[${index(4)}]`, arrays[0].p, `${r.pick(plain).name} & 1 ? tc : ${arrays[0].name}`])};`); break;
        case 10: { const o = r.pick(tables); out.push(`${x} ${r.pick(['=', '^=', '+='])} ${o.name}[${index(o.count)}];`); break; }
        case 11: out.push(`if (${expr(vars, 3)}) ${block(1 + r.below(2))}${r.chance(0.5) ? ` else ${block(1)}` : ''}`); break;
        case 12: { const v = `i${seq++}`; out.push(`{ ${r.pick(WIDE)} ${v}; for (${v} = 0; ${v} < ${1 + r.below(8)}; ${v}++) {\n${statements([...vars, { name: v }], 2, depth - 1)}${pad}  ${a.name}[${v}] ${r.pick(['=', '+=', '^='])} ${expr([...vars, { name: v }], 1)};\n${pad}} }`); break; }
        case 13: { const v = `i${seq++}`, q = `q${v}`; out.push(`{ unsigned char ${v} = ${1 + r.below(8)}; ${a.volatile ? 'volatile ' : ''}${a.type} *${q} = ${a.name}; ${r.pick([`while (${v}--) *${q}++ += ${expr(vars, 1)};`, `do ${r.pick(plain).name} ^= *${q}++; while (--${v});`, `for (${q} = ${a.name} + 7; ${q} != ${a.name}; ${q}--) ${q}[0] = ${q}[-1];`])} }`); break; }
        case 14: {
          const all = [...new Set(Array.from({ length: 2 + r.below(4) }, () => r.pick([0, 1, 2, 3, 5, 7, 100, 200, 255, -1, 300])))];
          out.push(`switch (${r.chance(0.6) ? `${expr(vars, 1)} & 7` : expr(vars, 2)}) {\n${all.map((k) => `${pad}  case ${k}: ${block(1)}${r.chance(0.7) ? ' break;' : ''}\n`).join('')}${r.chance(0.6) ? `${pad}  default: ${block(1)}\n` : ''}${pad}}`);
          break;
        }
        default: { const v = `b${seq++}`; out.push(`{ unsigned char ${v}[] = "${r.pick(['a', 'hello', 'x\\n\\x41'])}"; int ${v}n = 0; const char *${v}p = ${r.pick([v, '"PIC16"', '"hello"'])}; while (*${v}p) ${v}n = ${v}n * 3 + *${v}p++; ${r.pick(plain).name} += ${v}n + sizeof ${v}; }`); }
      }
    }
    return out.map((l) => `${pad}${l}\n`).join('');
  }
  let seq = 0;
  const vol = (x) => (x.volatile ? 'volatile ' : ''), struct = () => `{ ${first('unsigned char')}, ${first(members[1].type)}, ${first(members[2].type)}, { ${first('unsigned int')}, ${first('unsigned int')} } }`;
  const source = `struct s { ${members.map((m) => `${m.type} ${m.name};`).join(' ')} unsigned int v[2]; };
${plain.map((g) => `${vol(g)}${g.type} ${g.name} = ${first(g.type)};\n`).join('')}${arrays.map((a) => `${vol(a)}${a.type} ${a.name}[8]${r.chance(0.7) ? ` = ${list(a.type, 1 + r.below(8))}` : ''};\n${vol(a)}${a.type} *${a.p} = ${a.name};\n`).join('')}${tables.map((t) => `const ${t.type} ${t.name}[${r.chance(0.5) ? t.count : ''}] = ${list(t.type, t.count)};\n`).join('')}const ${vol(arrays[0])}${arrays[0].type} *cp = tc;
int m[2][4] = { { 1, -2 }, ${list('int', 4)} };
struct s s0 = ${struct()}, sa[4] = { ${struct()}, ${struct()} }, *ps = sa;
const struct s sc[2] = { ${struct()}, ${struct()} };
${arrays.map((a) => `${r.pick(WIDE)} f${a.name}(const ${vol(a)}${a.type} *p, unsigned char n) { long t = 0; while (n--) t = t * 2 + *p++; return t; }\n`).join('')}struct s sf(int x) { struct s t = { 1, 2, 3, { 4, x } }; t.i = x; return t; }
static void main1(void) {\n${statements(plain, size, 3)}}\n`;
  const halves = ({ name, type }) => (/long/.test(type) ? [name, `(${name} >> 16)`] : [name]);
  return { source, names: [...plain.flatMap(halves), ...arrays.flatMap((a) => Array.from({ length: 8 }, (_, i) => halves({ name: `${a.name}[${i}]`, type: a.type })).flat()), ...Array.from({ length: 8 }, (_, i) => `m[${i >> 2}][${i & 3}]`),
    ...['s0', 'sa[0]', 'sa[1]', 'sa[2]', 'sa[3]'].flatMap((s) => [...members.flatMap((x) => halves({ name: `${s}.${x.name}`, type: x.type })), `${s}.v[0]`, `${s}.v[1]`]), '(ps - sa)', ...arrays.map((a) => `(${a.p} - ${a.name})`)].filter((n) => n !== '(ps - sa)') };
}

/** rich()'s program with an interrupt that calls the program's own functions and uses all that the compiler shares: its bytes, FSR and
 *  IRP, the reading of a const, products and divisions. It works out the same each time and counts in ibad the times that it
 *  does not. */
export function interrupted(seed, size) {
  const p = rich(seed, size), f = /(\w+\*?) *(f\w+)\(const (?:volatile )?([\w ]+?) \*p, unsigned char n\)/.exec(p.source);
  return { ...p, source: `#include <xc.h>
${p.source}
const ${f[3]} itable[4] = { 3, 1, 4, 5 };
unsigned char iwhere, ifar[36];
volatile unsigned int icount, ibad;
unsigned long ifirst;
static unsigned long iwork(unsigned long a, unsigned char b) { return a * b / 7 + (a % 1000) * 3 + ((long)a - 70000L) / 9; }
void __interrupt() isr(void) {
  unsigned long r = iwork(123456UL + iwhere, 77);
  unsigned char own[5], i;
  for (i = 0; i < 5; i++) own[i] = i * 3;
  ifar[iwhere + 30] = own[4]; ifar[iwhere + 3] = 5;
  r += ${f[2]}(itable, 4) + ifar[iwhere + 30] + own[iwhere + 2] + sf(9).i;
  if (!icount) ifirst = r; else if (r != ifirst) ibad++;
  icount++;
}
` };
}
