// Silinx - the VHDL parser's PSL liveness properties (#8774): VHDL-2008's PSL directive, or VHDL-93's in a comment
// (-- psl, the lexer's), assert always ([a ->] [next] eventually! b) [abort r] @ clock; — after each a, b comes at a's
// clock cycle or later (next: after it); with no a, b comes again and again; abort r clears every obligation while r.
// Lowered to its monitor, as the Verilog front end's s_eventually (verilog/parser-assert.js): a signal of its own,
// silinx$live<N> (true while an a has had no b yet), its register silinx$pending<N> (at the cycle before), and for
// next a's register silinx$past<N>; the simulation runs them and checks nothing, Verify's liveness proof
// (core/verify-live.js) proves them. Written as VHDL from the directive's own text and read by this parser (a module the
// start-up loads: kept small, #5093), every place the directive's. Any other PSL property: not checked, a warning.

// the directive's parts: a, next, b, its abort r (inside the parenthesis or after it), its clock
const FORM = /^assert\s+always\s*\(\s*(?:([^]+?)\s*->\s*)?(next\s+)?eventually\s*!\s*([^]+?)(?:\s+abort\s+([^]+?))?\s*\)\s*(?:abort\s+([^]+?)\s*)?(?:@\s*([^]*?))?\s*;$/i;

export const pslMethods = {
  /** A PSL directive at `assert`: assert always (…). */
  isPslAssert() {
    const a = this.peek(1);
    return a.value === 'always' && this.isOp('(', 2);
  },

  /** assert always ([a ->] [next] eventually! b) [abort r] @ clock; — its monitor's declarations (into decls) and items. */
  parsePslAssert(decls, label, loc) {
    const t = this.t, first = this.peek();
    while (!this.atEof() && !this.isOp(';')) this.next();
    const m = FORM.exec(t.src.slice(first.at, this.next().at + 1));
    const skip = why => { this.warn(`PSL ${why}: not checked by the simulation nor by Verify`, first); return []; };
    if (!m) return skip('property other than always ([a ->] [next] eventually! b)');
    const [, A, next, B, R1, R2, clock] = m, R = R1 || R2;
    // (its process's sensitivity: the clock's signals, not its functions)
    const sens = [...new Set((clock || '').match(/(?<!')\b[a-z]\w*\b(?!\s*\()/gi) || [])].filter(w => !/^(n?and|n?or|x?n?or|not)$/i.test(w));
    if (!sens.length) return skip('property with no clock (@ rising_edge(clk))');
    if (next && !A) return skip('property always (next eventually! b) with no antecedent');
    const n = this.liveN = (this.liveN || 0) + 1;
    const [live, pending, past] = ['live', 'pending', 'past'].map(s => `\\silinx$${s}${n}\\`);
    const trigger = !A ? 'true' : `true when ${next ? past : `(${A}\n)`} else ${pending}`;
    // (each part on its own line: a part may end in a comment)
    return this.parseMonitor(`architecture m of m is
  signal ${pending}, ${past} : boolean := false;
  signal ${live} : boolean;
begin
  ${live} <= ${R ? `false when (${R}\n) else ` : ''}false when (${B}\n) else ${trigger};
  process (${sens.join(', ')}) begin
    if ${clock}
    then
      ${pending} <= ${live};
      ${next ? `if ${R ? `not (${R}\n) and ` : ''}(${A}\n) then ${past} <= true; else ${past} <= false; end if;` : ''}
    end if;
  end process;
end;
`, decls, loc);
  },
};

// (the parser's method that reads the monitor's text; the Parser class's, given by parser.js to keep this module
// free of an import cycle)
export function pslReader(Parser, lex) {
  return function parseMonitor(src, decls, loc) {
    const { tokens, errors } = lex(src);
    const p = new Parser(tokens, this.file, []);
    for (let i = 0; i < 5; i++) p.next();
    const own = p.parseDeclarativePart([]);
    p.expectKw('begin');
    const items = p.parseConcurrentItems(own);
    const bad = [...errors, ...p.errors.filter(e => e.severity === 'error')];
    if (bad.length) { this.warn(`PSL property not checked by the simulation nor by Verify: ${bad[0].message}`); return []; }
    // (every place the directive's; its signals named as the Verilog front end's, silinx$live<N>: no VHDL can name them)
    const at = o => {
      if (!o || typeof o !== 'object') return;
      if (o.loc) o.loc = { ...loc };
      for (const [k, v] of Object.entries(o)) {
        if (typeof v === 'string' && /^\\silinx\$\w+\\$/.test(v)) o[k] = v.slice(1, -1);
        else at(v);
      }
    };
    at(own); at(items);
    decls.push(...own);
    return items;
  };
}
