// Silinx - the Verilog parser's assertions (#3177): immediate assertions (assert / assume (e) [pass] [else fail]) and
// SystemVerilog's concurrent ones, written as what the simulator and the formal verification (core/verify.js) both run.
// A concurrent assertion with no clocking event, assert property (e) or (a |-> b), is checked at all times, as an
// always @* block's immediate assertion (as Yosys's read_verilog -formal reads it, #3177).
// A concurrent assertion of one clock,
//   [label:] assert | assume property (@(posedge | negedge clk) [disable iff (r)] p) [pass] [else fail];
//   p:  e  |  a |-> b  (b in the same clock cycle as a)  |  a |=> b  (b in the next one)
//       |  [a |-> | a |=>] s_eventually b  (b some clock cycle later: a liveness property, #8774, Verify's alone)
// becomes a process on that edge with an immediate assertion in it (a |=> b: a register holding a, its initial value 0,
// as the FPGA's); the values seen are those before the edge, as SystemVerilog samples them. Sequences (##, [*…]),
// $past and the like, cover and restrict, and |=> with no clocking event are not checked: a warning says so.
import { ASSERTIONS } from './parser-defs.js';

const not = a => ({ op: 'unary', o: '!', a });

/** An immediate assertion's statement: the simulator's check, and its pass and fail actions (form: assert | assume). */
export function assertStmt(form, cond, pass, fail, loc) {
  const check = { kind: 'assert', form, cond, message: null, severity: 'error', loc };
  // (an else action reports the failure itself: the check is then quiet, only the formal verification's)
  if (fail) return { kind: 'block', label: null, decls: [], stmts: [{ ...check, quiet: true }, { kind: 'if', cond, then: pass || { kind: 'null' }, else: fail }] };
  return pass && pass.kind !== 'null' ? { kind: 'block', label: null, decls: [], stmts: [check, { kind: 'if', cond, then: pass, else: null }] } : check;
}

/** Parser's methods of this part, assigned to its prototype by parser.js. */
export const assertMethods = {
  // a concurrent assertion at the module's level (its label, if any, not yet read): its process(es) in items, its
  // register in decls; or skipped, with a warning
  concurrentAssertion(items, decls) {
    const start = this.tok;
    if (this.tok.t === 'id' && this.is(':', this.peek())) { this.next(); this.next(); }
    const form = this.next().v;
    this.svUse(`${form} property`, start);
    const skip = why => {
      let depth = 0;
      while (this.tok.t !== 'eof' && !(depth === 0 && this.is(';'))) {
        if (this.is('(')) depth++;
        else if (this.is(')')) depth--;
        this.next();
      }
      this.expect(';');
      this.error(`${why}: not checked by the simulation nor by Verify`, start, 'warning');
    };
    if (form === 'cover' || form === 'restrict') return skip(`${form} property`);
    if (!this.isWord('property') || !this.is('(', this.peek())) return skip(`a concurrent ${form} that is not '${form} property (…)'`);
    const loc = this.loc(start);
    this.next(); this.next();
    const back = this.i - 2;   // ('property': where a property not checked is skipped from)
    // (no clocking event: checked at all times, combinationally, as Yosys's read_verilog -formal reads it)
    let ev = 'all';
    if (this.accept('@')) {
      ev = this.eventList();
      if (ev === 'all' || ev.length !== 1 || ev[0].edge === 'any') { this.i = back; return skip(`${form} property clocked by something other than one clock edge`); }
    }
    let disable = null;
    if (this.accept('disable')) {
      if (!this.isWord('iff')) { this.i = back; return skip(`${form} property with 'disable' not followed by 'iff'`); }
      this.next(); this.expect('('); disable = this.expr(); this.expect(')');
    }
    // the implication: '|' '->' (|->) or '|=' '>' (|=>) at the property's own level, its antecedent read up to it
    let j = this.i, depth = 0, imp = null;
    for (; this.toks[j].t !== 'eof'; j++) {
      const t = this.toks[j];
      if (this.is('(', t) || this.is('[', t) || this.is('{', t)) depth++;
      else if (this.is(')', t) || this.is(']', t) || this.is('}', t)) { if (depth-- === 0) break; }
      else if (depth === 0 && this.is('|', t) && this.is('->', this.toks[j + 1])) { imp = 'same'; break; }
      else if (depth === 0 && this.is('|=', t) && this.is('>', this.toks[j + 1])) { imp = 'next'; break; }
      else if (depth === 0 && (this.is('#', t) || (t.t === 'sys' && /^(\$past|\$rose|\$fell|\$stable|\$changed)$/.test(t.v)))) { this.i = back; return skip(`${form} property with a sequence or a sampled-value function`); }
    }
    if (imp === 'next' && ev === 'all') { this.i = back; return skip(`${form} property with |=> and no clocking event (@(posedge clk))`); }
    let ante = null, cons;
    if (imp) {
      const saved = this.toks[j];
      this.toks[j] = { ...saved, t: 'op', v: ')' };   // (the antecedent ends there)
      ante = this.expr();
      this.toks[j] = saved;
      this.next(); this.next();
    }
    // a liveness property (#8774): [a |-> | a |=>] s_eventually b, of one clock
    if (this.isWord('s_eventually')) return this.liveness(form, ev, disable, imp, ante, back, start, loc, items, decls, skip);
    cons = this.expr();
    this.expect(')');
    const pass = this.is('else') || this.is(';') ? null : this.stmt();
    const fail = this.accept('else') ? this.stmt() : null;
    if (!pass && !fail) this.expect(';');
    const sens = ev;
    const proc = body => ({ kind: 'process', label: null, sens, initial: false, decls: [], body: [body], loc });
    const guard = (c, then) => (c ? { kind: 'if', cond: c, then, else: null } : then);
    const enabled = s => (disable ? { kind: 'if', cond: disable, then: { kind: 'null' }, else: s } : s);
    let check = assertStmt(form, cons, pass, fail, loc);
    if (imp === 'next') {
      // a |=> b: the antecedent of the cycle before, in a register of its own
      const past = `silinx$past${this.pastN = (this.pastN || 0) + 1}`;
      decls.push({ kind: 'signal', name: past, type: { kind: 'logic', range: null, signed: false }, init: { op: 'lit', bits: '0', signed: false, sized: true }, net: 'reg', loc });
      const ref = { op: 'ref', name: past };
      items.push(proc({ kind: 'assign', target: ref, value: disable ? { op: 'binary', o: '&&', a: not(disable), b: ante } : ante, nonblocking: true, delay: null }));
      items.push(proc(enabled(guard(ref, check))));
      return;
    }
    items.push(proc(enabled(guard(ante, check))));
  },
  // a liveness property (#8774): b comes some clock cycle after a (at a's or later; a |=> b: after a's), whatever the
  // inputs do. Neither the simulation (a run ends) nor Verify's safety proof can check it: its obligation outstanding,
  // open, is a wire of its own, silinx$live<N> (1 while an a has had no b yet), its register silinx$pending<N> (open
  // at the cycle before; 0 at first, cleared by disable iff); Verify's liveness proof (core/verify-live.js) finds a loop
  // of the design's states along which it stays open
  liveness(form, ev, disable, imp, ante, back, start, loc, items, decls, skip) {
    if (form !== 'assert') { this.i = back; return skip(`${form} property with s_eventually (a fairness assumption)`); }
    if (ev === 'all') { this.i = back; return skip('assert property with s_eventually and no clocking event (@(posedge clk))'); }
    this.next();
    const goal = this.expr();
    this.expect(')');
    if (!this.is(';')) { this.i = back; return skip('assert property with s_eventually and a pass or else action'); }
    this.next();
    const n = this.liveN = (this.liveN || 0) + 1;
    const bit = { kind: 'logic', range: null, signed: false };
    const zero = { op: 'lit', bits: '0', signed: false, sized: true };
    const pending = { op: 'ref', name: `silinx$pending${n}` }, live = { op: 'ref', name: `silinx$live${n}` };
    decls.push({ kind: 'signal', name: pending.name, type: bit, init: zero, net: 'reg', loc }, { kind: 'signal', name: live.name, type: bit, init: null, net: 'wire', loc });
    const proc = body => ({ kind: 'process', label: null, sens: ev, initial: false, decls: [], body: [body], loc });
    let trigger = ante;
    if (ante && imp === 'next') {
      // (a |=> s_eventually b: a's obligation from the next cycle on, a held in a register as |=>'s)
      const past = { op: 'ref', name: `silinx$past${this.pastN = (this.pastN || 0) + 1}` };
      decls.push({ kind: 'signal', name: past.name, type: bit, init: zero, net: 'reg', loc });
      items.push(proc({ kind: 'assign', target: past, value: disable ? { op: 'binary', o: '&&', a: not(disable), b: ante } : ante, nonblocking: true, delay: null }));
      trigger = past;
    }
    // open = (pending || a) && !b (no a: every cycle's obligation), never while disabled
    let open = { op: 'binary', o: '&&', a: trigger ? { op: 'binary', o: '||', a: pending, b: trigger } : { op: 'lit', bits: '1', signed: false, sized: true }, b: not(goal) };
    if (disable) open = { op: 'binary', o: '&&', a: not(disable), b: open };
    items.push({ kind: 'assign', target: live, value: open, delay: null, loc });
    items.push(proc({ kind: 'assign', target: pending, value: live, nonblocking: true, delay: null }));
  },
  isConcurrentAssertion() {
    const t = this.tok;
    return (t.t === 'id' && ASSERTIONS.has(t.v)) || (t.t === 'id' && this.is(':', this.peek()) && this.peek(2).t === 'id' && ASSERTIONS.has(this.peek(2).v));
  },
};
