// Test helper (not a test file): a small RISC-V assembler for the emulator's tests (#9232, test/riscv-*.test.js), since
// no RISC-V toolchain is installed. It is written from the instruction listings of the RISC-V Instruction Set Manual
// (volume I), apart from the emulator, which it imports nothing of; test/riscv-encodings.test.js checks it against the
// encodings of LLVM's assembler. It takes GNU's syntax as far as riscv-tests uses it: the C preprocessor's macros and
// conditions, labels (1f, 1b), .align, .word, .rept…, the usual pseudo-instructions; a 16-bit instruction only when it
// is written as one (c.addi).
//
//   const { bytes, symbols } = assemble('start: li a0, 5\n ebreak', { base: 0x80000000 });

const ABI = ['zero', 'ra', 'sp', 'gp', 'tp', 't0', 't1', 't2', 's0', 's1', 'a0', 'a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7',
  's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10', 's11', 't3', 't4', 't5', 't6'];
const REGS = new Map([...ABI.map((n, i) => [n, i]), ...ABI.map((_, i) => [`x${i}`, i]), ['fp', 8]]);

const CSRS = { mvendorid: 0xf11, marchid: 0xf12, mimpid: 0xf13, mhartid: 0xf14, mstatus: 0x300, misa: 0x301, mie: 0x304,
  mtvec: 0x305, mcounteren: 0x306, mscratch: 0x340, mepc: 0x341, mcause: 0x342, mtval: 0x343, mip: 0x344, mcycle: 0xb00,
  minstret: 0xb02, mcycleh: 0xb80, minstreth: 0xb82, cycle: 0xc00, instret: 0xc02, cycleh: 0xc80, instreth: 0xc82, fflags: 1, frm: 2, fcsr: 3, sscratch: 0x140 };

// the 32-bit formats: opcode, funct3, funct7
const OP = { add: [0, 0], sub: [0, 32], sll: [1, 0], slt: [2, 0], sltu: [3, 0], xor: [4, 0], srl: [5, 0], sra: [5, 32], or: [6, 0], and: [7, 0],
  mul: [0, 1], mulh: [1, 1], mulhsu: [2, 1], mulhu: [3, 1], div: [4, 1], divu: [5, 1], rem: [6, 1], remu: [7, 1] };
const OP_IMM = { addi: 0, slti: 2, sltiu: 3, xori: 4, ori: 6, andi: 7 };
const SHIFT = { slli: [1, 0], srli: [5, 0], srai: [5, 32] };
const LOAD = { lb: 0, lh: 1, lw: 2, lbu: 4, lhu: 5 };
const STORE = { sb: 0, sh: 1, sw: 2 };
const BRANCH = { beq: 0, bne: 1, blt: 4, bge: 5, bltu: 6, bgeu: 7 };
const CSR = { csrrw: 1, csrrs: 2, csrrc: 3, csrrwi: 5, csrrsi: 6, csrrci: 7 };
const AMO = { 'lr.w': 2, 'sc.w': 3, 'amoswap.w': 1, 'amoadd.w': 0, 'amoxor.w': 4, 'amoand.w': 12, 'amoor.w': 8, 'amomin.w': 16, 'amomax.w': 20, 'amominu.w': 24, 'amomaxu.w': 28 };
const PLAIN = { ecall: 0x73, ebreak: 0x100073, mret: 0x30200073, wfi: 0x10500073, sret: 0x10200073, unimp: 0xc0001073, 'fence.i': 0x100f, 'fence.tso': 0x8330000f, nop: 0x13 };

/** The bits `spec` names of v, the first the highest, in the manual's notation ('12|10:5'). */
export function scatter(v, spec) {
  let out = 0;
  for (const part of spec.split('|')) {
    const [hi, lo = hi] = part.split(':').map(Number);
    out = (out * 2 ** (hi - lo + 1)) + ((v >> lo) & (2 ** (hi - lo + 1) - 1));
  }
  return out;
}

const pack = (...fields) => fields.reduce((w, [v, at]) => w + (v * 2 ** at), 0);
const word32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const half = (n) => [n & 255, (n >>> 8) & 255];

function range(v, lo, hi, step, what) {
  if (v < lo || v > hi || v % step) throw new Error(`${what} ${v}: from ${lo} to ${hi}${step > 1 ? `, a multiple of ${step}` : ''}`);
  return v;
}

const rType = (op, f3, f7, rd, rs1, rs2) => pack([f7, 25], [rs2, 20], [rs1, 15], [f3, 12], [rd, 7], [op, 0]);
const iType = (op, f3, rd, rs1, imm) => pack([scatter(range(imm, -2048, 2047, 1, 'immediate'), '11:0'), 20], [rs1, 15], [f3, 12], [rd, 7], [op, 0]);
const sType = (f3, rs1, rs2, imm) => { range(imm, -2048, 2047, 1, 'offset'); return pack([scatter(imm, '11:5'), 25], [rs2, 20], [rs1, 15], [f3, 12], [scatter(imm, '4:0'), 7], [0x23, 0]); };
const bType = (f3, rs1, rs2, imm) => { range(imm, -4096, 4094, 2, 'branch'); return pack([scatter(imm, '12|10:5'), 25], [rs2, 20], [rs1, 15], [f3, 12], [scatter(imm, '4:1|11'), 7], [0x63, 0]); };
const uType = (op, rd, imm) => pack([imm & 0xfffff, 12], [rd, 7], [op, 0]);
const jType = (rd, imm) => { range(imm, -1048576, 1048574, 2, 'jump'); return pack([scatter(imm, '20|10:1|11|19:12'), 12], [rd, 7], [0x6f, 0]); };

/** A register of x8 to x15, as a 16-bit instruction's three bits. */
const prime = (r) => range(r, 8, 15, 1, 'register x') - 8;

// the 16-bit instructions: (operands' values) -> halfword; the immediates' bits in the manual's order
const C = {
  'c.addi4spn': (rd, sp, u) => pack([scatter(range(u, 4, 1020, 4, 'immediate'), '5:4|9:6|2|3'), 5], [prime(rd), 2]),
  'c.lw': (rd, u, rs1) => cl(2, rd, u, rs1),
  'c.sw': (rs2, u, rs1) => cl(6, rs2, u, rs1),
  'c.nop': () => 1,
  'c.addi': (rd, i) => ci(1, 0, rd, i),
  'c.li': (rd, i) => ci(1, 2, rd, i),
  'c.lui': (rd, i) => ci(1, 3, rd, i > 31 ? i - 0x100000 : i),
  'c.addi16sp': (sp, i) => pack([3, 13], [scatter(range(i, -512, 496, 16, 'immediate'), '9'), 12], [2, 7], [scatter(i, '4|6|8:7|5'), 2], [1, 0]),
  'c.srli': (rd, i) => pack([4, 13], [0, 10], [prime(rd), 7], [range(i, 1, 31, 1, 'shift'), 2], [1, 0]),
  'c.srai': (rd, i) => pack([4, 13], [1, 10], [prime(rd), 7], [range(i, 1, 31, 1, 'shift'), 2], [1, 0]),
  'c.andi': (rd, i) => pack([4, 13], [scatter(range(i, -32, 31, 1, 'immediate'), '5'), 12], [2, 10], [prime(rd), 7], [scatter(i, '4:0'), 2], [1, 0]),
  'c.sub': (rd, rs2) => ca(0, rd, rs2),
  'c.xor': (rd, rs2) => ca(1, rd, rs2),
  'c.or': (rd, rs2) => ca(2, rd, rs2),
  'c.and': (rd, rs2) => ca(3, rd, rs2),
  'c.j': (o) => cj(5, o),
  'c.jal': (o) => cj(1, o),
  'c.beqz': (rs1, o) => cb(6, rs1, o),
  'c.bnez': (rs1, o) => cb(7, rs1, o),
  'c.slli': (rd, i) => pack([rd, 7], [range(i, 1, 31, 1, 'shift'), 2], [2, 0]),
  'c.lwsp': (rd, u) => pack([2, 13], [scatter(range(u, 0, 252, 4, 'offset'), '5'), 12], [rd, 7], [scatter(u, '4:2|7:6'), 2], [2, 0]),
  'c.swsp': (rs2, u) => pack([6, 13], [scatter(range(u, 0, 252, 4, 'offset'), '5:2|7:6'), 7], [rs2, 2], [2, 0]),
  'c.jr': (rs1) => pack([4, 13], [rs1, 7], [2, 0]),
  'c.jalr': (rs1) => pack([4, 13], [1, 12], [rs1, 7], [2, 0]),
  'c.mv': (rd, rs2) => pack([4, 13], [rd, 7], [rs2, 2], [2, 0]),
  'c.add': (rd, rs2) => pack([4, 13], [1, 12], [rd, 7], [rs2, 2], [2, 0]),
  'c.ebreak': () => 0x9002,
  'c.unimp': () => 0,
};
function cl(f3, r, u, rs1) { range(u, 0, 124, 4, 'offset'); return pack([f3, 13], [scatter(u, '5:3'), 10], [prime(rs1), 7], [scatter(u, '2|6'), 5], [prime(r), 2]); }
function ci(q, f3, rd, i) { range(i, -32, 31, 1, 'immediate'); return pack([f3, 13], [scatter(i, '5'), 12], [rd, 7], [scatter(i, '4:0'), 2], [q, 0]); }
function ca(f2, rd, rs2) { return pack([4, 13], [3, 10], [prime(rd), 7], [f2, 5], [prime(rs2), 2], [1, 0]); }
function cj(f3, o) { return pack([f3, 13], [scatter(range(o, -2048, 2046, 2, 'jump'), '11|4|9:8|10|6|7|3:1|5'), 2], [1, 0]); }
function cb(f3, rs1, o) { range(o, -256, 254, 2, 'branch'); return pack([f3, 13], [scatter(o, '8|4:3'), 10], [prime(rs1), 7], [scatter(o, '7:6|2:1|5'), 2], [1, 0]); }

// the expressions: 64-bit integers as GNU's assembler has them; its operators' precedence (<< and * before & and |, then + and -)
const LEVELS = [['==', '!=', '<', '>', '<=', '>='], ['+', '-'], ['|', '&', '^'], ['*', '/', '%', '<<', '>>']];
const RUN = { '+': (a, b) => a + b, '-': (a, b) => a - b, '|': (a, b) => a | b, '&': (a, b) => a & b, '^': (a, b) => a ^ b, '*': (a, b) => a * b, '/': (a, b) => a / b,
  '%': (a, b) => a % b, '<<': (a, b) => a << b, '>>': (a, b) => a >> b, '==': (a, b) => (a === b ? 1n : 0n), '!=': (a, b) => (a !== b ? 1n : 0n),
  '<': (a, b) => (a < b ? 1n : 0n), '>': (a, b) => (a > b ? 1n : 0n), '<=': (a, b) => (a <= b ? 1n : 0n), '>=': (a, b) => (a >= b ? 1n : 0n) };

/** The value of expression `text` (a BigInt of 64 bits, signed), its names given by lookup(name). */
export function evaluate(text, lookup = (n) => { throw new Error(`no symbol ${n}`); }) {
  const tokens = text.match(/0[xX][0-9a-fA-F]+|\d+[fb]\b|\d+|[A-Za-z_.$][\w.$]*|<<|>>|==|!=|<=|>=|[-+*/%&|^~()<>]/g) ?? [];
  if (tokens.join('') !== text.replace(/\s+/g, '')) throw new Error(`expression '${text}'`);
  let i = 0;
  const level = (n) => {
    if (n === LEVELS.length) return unary();
    let v = level(n + 1);
    while (LEVELS[n].includes(tokens[i])) { const f = RUN[tokens[i++]]; v = BigInt.asIntN(64, f(v, level(n + 1))); }
    return v;
  };
  const unary = () => {
    const t = tokens[i++];
    if (t === '-') return -unary();
    if (t === '+') return unary();
    if (t === '~') return ~unary();
    if (t === '(') { const v = level(0); if (tokens[i++] !== ')') throw new Error(`expression '${text}': no )`); return v; }
    if (t === undefined || !/^[\w.$]/.test(t)) throw new Error(`expression '${text}'`);
    return /^(0[xX][0-9a-fA-F]+|\d+)$/.test(t) ? BigInt.asIntN(64, BigInt(t)) : BigInt(lookup(t));
  };
  const v = level(0);
  if (i < tokens.length) throw new Error(`expression '${text}'`);
  return v;
}

/** `text` split at `sep` outside brackets. */
function split(text, sep = ',') {
  const out = [''];
  let depth = 0;
  for (const c of text) {
    if (c === '(') depth++; else if (c === ')') depth--;
    if (c === sep && !depth) out.push(''); else out[out.length - 1] += c;
  }
  return out.map((s) => s.trim());
}

/** The C preprocessor as riscv-tests needs it: #define (with parameters, ##, a last one taking the rest: code...),
 *  #undef, #if, #ifdef, #ifndef, #else, #endif; #include and a line of another # (a comment) dropped. */
export function preprocess(source, defines = {}) {
  const macros = new Map(Object.entries(defines).map(([n, body]) => [n, { body: String(body) }]));
  const lines = source.replace(/\\[ \t]*\r?\n/g, ' ').replace(/\/\*[\s\S]*?\*\//g, ' ').split(/\r?\n/);
  const out = [], on = [];
  let open = '';   // (a macro's call goes on over the lines until its bracket closes)
  for (const raw of lines) {
    const m = /^\s*#\s*(define|undef|if|ifdef|ifndef|else|endif|include)\b\s*(.*)$/.exec(raw);
    const live = on.every(Boolean);
    if (!m) {
      if (!live || /^\s*#/.test(raw)) continue;
      const code = `${open}${raw.replace(/\/\/.*$|#.*$/, '')}`;
      const depth = code.split('(').length - code.split(')').length;
      open = depth > 0 ? `${code} ` : '';
      if (!open) out.push(expandMacros(code, macros));
      continue;
    }
    const [, d, rest] = m;
    if (d === 'if') on.push(live && evaluate(expandMacros(rest, macros), () => 0n) !== 0n);
    else if (d === 'ifdef') on.push(macros.has(rest.trim()));
    else if (d === 'ifndef') on.push(!macros.has(rest.trim()));
    else if (d === 'else') on.push(!on.pop());
    else if (d === 'endif') on.pop();
    else if (live && d === 'undef') macros.delete(rest.trim());
    else if (live && d === 'define') {
      const [, name, params, body] = /^(\w+)(\([^)]*\))?\s*([\s\S]*)$/.exec(rest);
      macros.set(name, { params: params ? params.slice(1, -1).split(',').map((p) => p.trim()) : null, body });
    }
  }
  if (open) throw new Error(`no ) for: ${open.trim()}`);
  return out.join('\n');
}

function expandMacros(text, macros) {
  let out = '';
  for (let i = 0; i < text.length;) {
    const id = /^[A-Za-z_]\w*/.exec(text.slice(i))?.[0];
    if (!id) { const n = /^\d\w*/.exec(text.slice(i))?.[0] ?? text[i]; out += n; i += n.length; continue; }
    i += id.length;
    const m = macros.get(id);
    if (!m) { out += id; continue; }
    if (!m.params) { out += expandMacros(m.body, macros); continue; }
    const open = /^\s*\(/.exec(text.slice(i));
    if (!open) { out += id; continue; }
    let end = i + open[0].length, depth = 1;
    for (; end < text.length && depth; end++) depth += text[end] === '(' ? 1 : text[end] === ')' ? -1 : 0;
    const args = split(text.slice(i + open[0].length, end - 1));
    i = end;
    out += expandMacros(substitute(m, args, macros), macros);
  }
  return out;
}

function substitute({ params, body }, args, macros) {
  const value = new Map(params.map((p, k) => (p.endsWith('...') ? [p.slice(0, -3), args.slice(k).join(', ')] : [p, args[k] ?? ''])));
  const pasted = body.replace(/(\w+)\s*##\s*(\w+)/g, (_, a, b) => (value.get(a) ?? a) + (value.get(b) ?? b));
  return pasted.replace(/[A-Za-z_]\w*/g, (n) => (value.has(n) ? expandMacros(value.get(n), macros) : n));
}

/**
 * The program `source` assembled at `base`: { bytes, symbols (Map name -> address), base }. `defines`: macros
 * of the preprocessor; `externs`: a linker script's symbols ({ name: address }). Its sections (.text, .data, .bss)
 * follow one another, a .section of one of them (.text.start) a part of it, in the source's order.
 */
export function assemble(source, { base = 0, defines = {}, externs = {} } = {}) {
  const sections = { '.text': [], '.data': [], '.bss': [] };
  let section = '.text', repeat = null;
  for (const line of preprocess(source, defines).split('\n')) {
    for (let s of split(line.replace(/#.*$/, ''), ';')) {
      let m;
      while ((m = /^([\w.$]+)\s*:\s*/.exec(s))) { sections[section].push({ label: m[1] }); s = s.slice(m[0].length); }
      if (!s) continue;
      const [, op, rest] = /^(\S+)\s*([\s\S]*)$/.exec(s);
      if (sections[op]) { section = op; continue; }
      if (op === '.section') {
        section = Object.keys(sections).find((n) => split(rest)[0] === n || rest.startsWith(`${n}.`));
        if (!section) throw new Error(`no section ${rest}`);
        continue;
      }
      if (op === '.rept') { repeat = { n: Number(evaluate(rest)), at: sections[section].length }; continue; }
      if (op === '.endr') {
        const body = sections[section].splice(repeat.at);
        for (let k = 0; k < repeat.n; k++) sections[section].push(...body.map((x) => ({ ...x })));
        continue;
      }
      sections[section].push({ op, args: rest ? split(rest) : [], text: s });
    }
  }
  const items = [...sections['.text'], { op: '.align', args: ['3'] }, ...sections['.data'], { op: '.align', args: ['3'] }, ...sections['.bss']];
  // laid out again until the sizes settle (a branch too far is made of two instructions)
  let bytes = null, before = '';
  for (let pass = 0; pass < 10; pass++) {
    const symbols = new Map(Object.entries(externs)), locals = [];
    let at = base;
    for (const it of items) {
      it.at = at;
      if (it.label) { if (/^\d+$/.test(it.label)) locals.push([it.label, at]); else symbols.set(it.label, at); continue; }
      it.size = sizeOf(it, at);
      at += it.size;
    }
    // (.set name, symbol: a weak name's, unless the program has its own)
    for (const it of items) if (it.op === '.set' && !symbols.has(it.args[0])) symbols.set(it.args[0], symbols.get(it.args[1]));
    bytes = [];
    for (const it of items) {
      if (it.label) continue;
      const lookup = (n) => {
        const l = /^(\d+)([fb])$/.exec(n);
        if (l) {
          const all = locals.filter(([k]) => k === l[1]).map(([, a]) => a);
          const found = l[2] === 'f' ? all.find((a) => a > it.at) : all.findLast((a) => a <= it.at);
          if (found === undefined) throw new Error(`no label ${n}`);
          return found;
        }
        if (n === '.') return it.at;
        if (!symbols.has(n)) throw new Error(`no symbol ${n}`);
        return symbols.get(n);
      };
      try {
        const b = encode(it, lookup);
        if (b.length !== it.size) throw new Error(`${b.length} bytes, not ${it.size}`);
        bytes.push(...b);
      } catch (e) { throw new Error(`${it.text ?? it.op}: ${e.message}`); }
    }
    const now = items.map((it) => `${it.at}${it.far ? 'f' : ''}`).join();
    if (now === before) return { bytes: Uint8Array.from(bytes), symbols, base };
    before = now;
  }
  throw new Error('the layout does not settle');
}

const DATA = { '.byte': 1, '.half': 2, '.short': 2, '.word': 4, '.dword': 8 };
const IGNORED = new Set(['.option', '.global', '.globl', '.weak', '.set', '.type', '.size']);

function sizeOf(it, at) {
  const { op, args } = it;
  if (IGNORED.has(op)) return 0;
  if (DATA[op]) return DATA[op] * args.length;
  if (op === '.align') { const n = 2 ** Number(evaluate(args[0])); return (n - (at % n)) % n; }
  if (op === '.skip') return Number(evaluate(args[0]));
  if (op === '.fill') return Number(evaluate(args[0])) * Number(evaluate(args[1]));
  if (op.startsWith('c.')) return 2;
  if (op === 'li' || op === 'la' || op === 'lla' || it.far) return 8;
  if ((LOAD[op] !== undefined || STORE[op] !== undefined) && !/\)$/.test(args[1])) return 8;   // (of a symbol)
  return 4;
}

function encode(it, lookup) {
  const { op, args } = it;
  if (IGNORED.has(op)) return [];
  const value = (s) => evaluate(s, lookup);
  if (DATA[op]) return args.flatMap((a) => { const v = BigInt.asUintN(64, value(a)); return Array.from({ length: DATA[op] }, (_, k) => Number((v >> BigInt(8 * k)) & 255n)); });
  // (a gap in the code: c.nop, so that the program may run through it)
  if (op === '.align') return Array.from({ length: it.size }, (_, k) => (k % 2 ? 0 : 1));
  if (op === '.skip') return new Array(it.size).fill(0);
  if (op === '.fill') return new Array(it.size).fill(Number(value(args[2] ?? '0')) & 255);
  return instruction(it, args, value);
}

/** A 32-bit value split for lui or auipc and the 12-bit signed immediate after it. */
const hiLo = (v) => { const lo = (v << 20) >> 20; return [((v - lo) >>> 12) & 0xfffff, lo]; };

function instruction(it, args, value) {
  // (sra x1, x1, 20: srai, as GNU's assembler takes it)
  const op = OP[it.op] && !REGS.has(args[2]) ? `${it.op}i` : it.op;
  // (an immediate of 32 bits or of 64, the same: 0xfffff800 is -2048)
  const imm = (s) => Number(BigInt.asIntN(32, value(s)));
  const reg = (s) => { const r = REGS.get(s); if (r === undefined) throw new Error(`no register ${s}`); return r; };
  const from = (s) => (imm(s) - it.at) | 0;   // (a symbol from here)
  const target = (s) => (/^[-+(\d]/.test(s) && !/^\d+[fb]$/.test(s) ? imm(s) : from(s));
  // off(rs1), (rs1)
  const mem = (s) => { const m = /^(.*)\((\w+)\)$/.exec(s); if (!m) throw new Error(`address ${s}`); return [m[1].trim() ? imm(m[1]) : 0, reg(m[2])]; };
  if (op.startsWith('c.')) return half(compressed(op, args, { imm, reg, target, mem }));
  const w = (...words) => words.flatMap(word32);
  if (op in PLAIN) return w(PLAIN[op]);
  if (OP[op]) return w(rType(0x33, ...OP[op], reg(args[0]), reg(args[1]), reg(args[2])));
  if (op in OP_IMM) return w(iType(0x13, OP_IMM[op], reg(args[0]), reg(args[1]), imm(args[2])));
  if (SHIFT[op]) return w(rType(0x13, ...SHIFT[op], reg(args[0]), reg(args[1]), range(imm(args[2]), 0, 31, 1, 'shift')));
  if (op in LOAD) {
    if (it.size === 8) { const [hi, lo] = hiLo(from(args[1])); return w(uType(0x17, reg(args[0]), hi), iType(0x03, LOAD[op], reg(args[0]), reg(args[0]), lo)); }
    const [o, rs1] = mem(args[1]);
    return w(iType(0x03, LOAD[op], reg(args[0]), rs1, o));
  }
  if (op in STORE) {
    if (it.size === 8) { const [hi, lo] = hiLo(from(args[1])), t = reg(args[2]); return w(uType(0x17, t, hi), sType(STORE[op], t, reg(args[0]), lo)); }
    const [o, rs1] = mem(args[1]);
    return w(sType(STORE[op], rs1, reg(args[0]), o));
  }
  const b = branchOf(op, args);
  if (b) {
    const [f3, rs1, rs2] = [BRANCH[b[0]], reg(b[1]), reg(b[2])];
    const o = target(b[3]);
    // (too far: the opposite branch over a jump)
    if (it.far) return w(bType(f3 ^ 1, rs1, rs2, 8), jType(0, o - 4));
    if (o < -4096 || o > 4094) { it.far = true; return w(0); }
    return w(bType(f3, rs1, rs2, o));
  }
  if (op in CSR) {
    const n = CSRS[args[1]] ?? imm(args[1]), src = op.endsWith('i') ? range(imm(args[2]), 0, 31, 1, 'immediate') : reg(args[2]);
    return w(pack([n, 20], [src, 15], [CSR[op], 12], [reg(args[0]), 7], [0x73, 0]));
  }
  const a = /^(.*\.w)(?:\.(aqrl|aq|rl))?$/.exec(op);
  if (a && a[1] in AMO) {
    const lr = a[1] === 'lr.w', [, rs1] = mem(args[lr ? 1 : 2]);
    return w(pack([AMO[a[1]], 27], [a[2]?.startsWith('aq') ? 1 : 0, 26], [a[2]?.endsWith('rl') ? 1 : 0, 25], [lr ? 0 : reg(args[1]), 20], [rs1, 15], [2, 12], [reg(args[0]), 7], [0x2f, 0]));
  }
  switch (op) {
    case 'lui': return w(uType(0x37, reg(args[0]), imm(args[1])));
    case 'auipc': return w(uType(0x17, reg(args[0]), imm(args[1])));
    case 'jal': return args.length > 1 ? w(jType(reg(args[0]), target(args[1]))) : w(jType(1, target(args[0])));
    case 'j': return w(jType(0, target(args[0])));
    case 'jalr': {
      if (args.length === 1) return w(iType(0x67, 0, 1, reg(args[0]), 0));
      const [o, rs1] = /\)$/.test(args[1]) ? mem(args[1]) : [args[2] ? imm(args[2]) : 0, reg(args[1])];
      return w(iType(0x67, 0, reg(args[0]), rs1, o));
    }
    case 'jr': return w(iType(0x67, 0, 0, reg(args[0]), args[1] ? imm(args[1]) : 0));
    case 'ret': return w(iType(0x67, 0, 0, 1, 0));
    case 'mv': return w(iType(0x13, 0, reg(args[0]), reg(args[1]), 0));
    case 'li': { const [hi, lo] = hiLo(imm(args[1])), rd = reg(args[0]); return w(uType(0x37, rd, hi), iType(0x13, 0, rd, rd, lo)); }
    case 'la': case 'lla': { const [hi, lo] = hiLo(from(args[1])), rd = reg(args[0]); return w(uType(0x17, rd, hi), iType(0x13, 0, rd, rd, lo)); }
    case 'csrr': return w(pack([CSRS[args[1]] ?? imm(args[1]), 20], [2, 12], [reg(args[0]), 7], [0x73, 0]));
    case 'csrw': return w(pack([CSRS[args[0]] ?? imm(args[0]), 20], [reg(args[1]), 15], [1, 12], [0x73, 0]));
    case 'csrwi': return w(pack([CSRS[args[0]] ?? imm(args[0]), 20], [range(imm(args[1]), 0, 31, 1, 'immediate'), 15], [5, 12], [0x73, 0]));
    case 'csrs': return w(pack([CSRS[args[0]] ?? imm(args[0]), 20], [reg(args[1]), 15], [2, 12], [0x73, 0]));
    case 'fence': {
      const set = (s) => (s ?? 'iorw').split('').reduce((v, c) => v | { i: 8, o: 4, r: 2, w: 1 }[c], 0);
      return w(pack([set(args[0]), 24], [set(args[1]), 20], [0x0f, 0]));
    }
    default: throw new Error('no such instruction');
  }
}

/** A branch and its pseudo-instructions as [branch, rs1, rs2, target], or null. */
function branchOf(op, a) {
  if (op in BRANCH) return [op, ...a];
  switch (op) {
    case 'beqz': return ['beq', a[0], 'zero', a[1]];
    case 'bnez': return ['bne', a[0], 'zero', a[1]];
    case 'bgez': return ['bge', a[0], 'zero', a[1]];
    case 'bltz': return ['blt', a[0], 'zero', a[1]];
    case 'blez': return ['bge', 'zero', a[0], a[1]];
    case 'bgtz': return ['blt', 'zero', a[0], a[1]];
    case 'bgt': return ['blt', a[1], a[0], a[2]];
    case 'ble': return ['bge', a[1], a[0], a[2]];
    default: return null;
  }
}

function compressed(op, args, { imm, reg, target, mem }) {
  const f = C[op];
  if (!f) throw new Error('no such instruction');
  if (op === 'c.lw' || op === 'c.sw' || op === 'c.lwsp' || op === 'c.swsp') return f(reg(args[0]), ...mem(args[1]));
  if (op === 'c.j' || op === 'c.jal') return f(target(args[0]));
  if (op === 'c.beqz' || op === 'c.bnez') return f(reg(args[0]), target(args[1]));
  return f(...args.map((a) => (REGS.has(a) ? reg(a) : imm(a))));
}
