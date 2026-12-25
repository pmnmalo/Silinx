// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A program's loop that waits, `while (SR & TXFULL) { }`, `for (;;) { }`, `for (;;) if (IN & 1) OUT |= 1; else OUT &= ~1;`, passed without
// running each of its turns by the C interpreter (#10589): one that touches nothing but registers at constant addresses. When a
// turn left every register as it was and those it read hold their value, the next turn does the same in the same steps, and so on
// for as long as they hold. As the loop that counts (core/c-interp-count.js, whose countPass() has both), only a Zynq PS's engine
// asks for it.
//
// Which loops: a `for` or a `while` whose condition, step and body are made of ifs and expressions, their values of numbers,
// variables read and registers, `*(volatile uint32_t *)0xE000102C`, and what they write such registers alone: no variable
// changed, no call. What the registers do is the PS's model's to say (`watch`: core/zynq-ps-sim.js modelWatch).
//
// It holds because the PS's model has no interrupts: nothing but its registers can change what the next turn does. A model with
// interrupts must end a wait at the next one, as `watch` ends it at a register's next change: a handler changes variables the loop reads.
//
// Isomorphic ES module, no DOM.

// a value made of numbers alone: a register's address
const constant = (e) => {
  switch (e?.kind) {
    case 'num': return true;
    case 'cast': case 'unary': return (e.kind === 'cast' || ['-', '+', '~'].includes(e.op)) && constant(e.e);
    case 'binary': return ['+', '-', '*', '&', '|', '^', '<<', '>>'].includes(e.op) && constant(e.l) && constant(e.r);
    default: return false;
  }
};
const register = (e) => e?.kind === 'unary' && e.op === '*' && e.e.kind === 'cast' && e.e.type.kind === 'ptr' && constant(e.e.e);

// an expression that changes registers at most
function still(e) {
  switch (e?.kind) {
    case 'num': case 'chr': case 'id': return true;
    case 'cast': return still(e.e);
    case 'unary': return register(e) || (['-', '+', '~', '!'].includes(e.op) && still(e.e));
    case 'binary': return still(e.l) && still(e.r);
    case 'assign': return register(e.l) && still(e.r);
    default: return false;
  }
}

function quiet(s) {
  switch (s?.kind) {
    case undefined: case 'empty': return true;
    case 'expr': return still(s.e);
    case 'block': return s.items.every(quiet);
    case 'if': return still(s.cond) && quiet(s.then) && quiet(s.else);
    default: return false;
  }
}

/** Whether the loop `s` may be one that waits. */
export function waitingLoop(s) {
  return (s.kind === 'for' || s.kind === 'while') && (!s.cond || still(s.cond)) && (!s.step || still(s.step)) && quiet(s.body);
}

/** The turns of a waiting loop, the machine `m` about to test its condition, the turn just run `per` steps: those that may be passed
 *  are (`may`, countPass's). seen: { at }, the steps at which a turn was last begun being looked at, kept for the run. */
export function passWait(m, seen, per, { may, watch }) {
  const until = seen.at === m.steps - per ? watch.still() : 0;
  if (until > m.steps) {
    const n = may(m.steps, per, Math.min(2 ** 40, Math.floor((Math.min(until, m.maxSteps) - m.steps) / per)));
    if (n > 0) m.steps += n * per;
  }
  watch.look();
  seen.at = m.steps;
}
