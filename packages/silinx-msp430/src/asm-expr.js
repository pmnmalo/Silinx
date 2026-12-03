// silinx-msp430 - the assembler's expressions and operands (#6648): numbers (decimal, 0x…, …h, 0b…, 'c'), symbols, $
// (the instruction's address), the operators + - * / % << >> & | ^ ~ and parentheses; an operand's addressing mode as
// TI's and GNU's assemblers write it (SLAU144 table 3-3): Rn (PC, SP, SR, R0-R15), x(Rn), EDE (symbolic), &EDE,
// @Rn, @Rn+, #N.

const REGS = { PC: 0, SP: 1, SR: 2, CG: 3 };

/** A register's number, or null. */
export function register(s) {
  const t = s.trim().toUpperCase();
  if (t in REGS) return REGS[t];
  const m = /^R(\d{1,2})$/.exec(t);
  return m && +m[1] < 16 ? +m[1] : null;
}

/**
 * An expression's value. symbols: a Map name -> value; here: $. Returns { value, known } (known false when a symbol
 * is not defined yet, in the first pass: its value 0). Throws on a syntax error.
 */
export function evaluate(text, symbols, here = 0) {
  const toks = String(text).match(/0[xX][0-9A-Fa-f]+|0[bB][01]+|[0-9][0-9A-Fa-f]*[hH]?|'[^']'|[A-Za-z_.][\w.]*|\$|<<|>>|[-+*/%&|^~()]|\S/g) ?? [];
  let i = 0, known = true;
  const peek = () => toks[i];
  const next = () => toks[i++];
  const prim = () => {
    const t = next();
    if (t === undefined) throw new Error('an expression ends too soon');
    if (t === '(') { const v = expr(0); if (next() !== ')') throw new Error('a ( with no )'); return v; }
    if (t === '-') return -prim();
    if (t === '+') return prim();
    if (t === '~') return ~prim();
    if (t === '$') return here;
    if (/^0[xX]/.test(t)) return parseInt(t.slice(2), 16);
    if (/^0[bB]/.test(t)) return parseInt(t.slice(2), 2);
    if (/^[0-9][0-9A-Fa-f]*[hH]$/.test(t)) return parseInt(t.slice(0, -1), 16);
    if (/^[0-9]+$/.test(t)) return parseInt(t, 10);
    if (/^'.'$/.test(t)) return t.charCodeAt(1);
    if (/^[A-Za-z_.][\w.]*$/.test(t)) {
      if (symbols.has(t)) return symbols.get(t);
      known = false;
      return 0;
    }
    throw new Error(`unexpected ${t}`);
  };
  const BIN = { '|': 1, '^': 2, '&': 3, '<<': 4, '>>': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
  const expr = (min) => {
    let v = prim();
    while (peek() in BIN && BIN[peek()] > min) {
      const op = next(), r = expr(BIN[op]);
      if ((op === '/' || op === '%') && r === 0 && known) throw new Error('a division by zero');
      v = { '|': v | r, '^': v ^ r, '&': v & r, '<<': v << r, '>>': v >> r, '+': v + r, '-': v - r,
        '*': v * r, '/': r ? Math.trunc(v / r) : 0, '%': r ? v % r : 0 }[op];
    }
    return v;
  };
  const value = expr(0);
  if (i < toks.length) throw new Error(`unexpected ${toks[i]}`);
  return { value, known };
}

/**
 * An operand parsed: { mode: 'reg', reg } | { mode: 'idx', reg, expr } | { mode: 'sym', expr } | { mode: 'abs', expr }
 * | { mode: 'ind', reg } | { mode: 'inc', reg } | { mode: 'imm', expr }.
 */
export function parseOperand(text) {
  const s = text.trim();
  if (!s) throw new Error('an operand is missing');
  if (s[0] === '#') return { mode: 'imm', expr: s.slice(1) };
  if (s[0] === '&') return { mode: 'abs', expr: s.slice(1) };
  if (s[0] === '@') {
    const inc = s.endsWith('+');
    const reg = register(inc ? s.slice(1, -1) : s.slice(1));
    if (reg === null) throw new Error(`not a register, ${s}`);
    return { mode: inc ? 'inc' : 'ind', reg };
  }
  const reg = register(s);
  if (reg !== null) return { mode: 'reg', reg };
  const m = /^(.*)\(\s*([A-Za-z]\w*)\s*\)$/.exec(s);
  if (m && register(m[2]) !== null) return { mode: 'idx', reg: register(m[2]), expr: m[1].trim() || '0' };
  return { mode: 'sym', expr: s };
}

/** A line's operands split at its top-level commas (not inside parentheses or quotes). */
export function splitOperands(text) {
  const out = [];
  let depth = 0, cur = '', quote = false;
  for (const ch of text) {
    if (ch === "'") quote = !quote;
    if (!quote && ch === '(') depth++;
    if (!quote && ch === ')') depth--;
    if (!quote && ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  return out;
}
