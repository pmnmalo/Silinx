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
