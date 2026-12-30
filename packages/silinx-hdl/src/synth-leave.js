// Silinx - the synthesis Verilog of what leaves a statement early (#10732, #10742; out of synth-stmts.js): a return, an
// exit and a next (SystemVerilog's break and continue), and the loops they leave. Synthesis needs structured code: each
// raises a flag, which guards what comes after it in its blocks and its loops' later turns (a loop is unrolled whole).
import * as V from './values.js';
import { movesItself, turnsOf } from './synth-for.js';

/** What of the statement s leaves it: 'return', '' (an exit or a next of the loop around it), the label of the loop left. */
export function leaves(s, out = new Set()) {
  switch (s?.k) {
    case 'ret': out.add('return'); break;
    case 'exit': case 'next': out.add(s.label ?? ''); break;
    case 'blk': for (const x of s.stmts) leaves(x, out); break;
    case 'if': for (; s?.k === 'if'; s = s.else) leaves(s.then, out); leaves(s, out); break;   // (#2577)
    case 'case': for (const it of s.items) leaves(it.body, out); leaves(s.def, out); break;
    case 'forrange': case 'for': case 'turns': for (const x of leaves(s.body)) if (x !== '' && x !== s.label) out.add(x); break;
    default:
  }
  return out;
}

// Whether a path through the statement s writes no part of the subprogram's own variable i: { on, left, out } that it goes on
// after s, that it leaves the loop s is in, and that it leaves the subprogram.
function unwritten(s, i) {
  const own = L => L?.k === 'loc' && L.up == null ? L.i === i : L?.k === 'cat' ? L.parts.some(own) : !!(L?.base ?? L?.a) && own(L.base ?? L.a);
  const any = (all) => ({ on: all.some(x => x.on), left: all.some(x => x.left), out: all.some(x => x.out) });
  const on = { on: true };
  switch (s?.k) {
    case 'asg': return { on: !own(s.target) };
    case 'task': return { on: !s.outTargets?.some(own) };
    case 'ret': return { out: true };
    case 'exit': case 'next': return { on: !!s.c, left: true };
    case 'blk': {
      const r = { on: true };
      for (const x of s.stmts) { const p = unwritten(x, i); r.left ||= p.left; r.out ||= p.out; if (!p.on) { r.on = false; break; } }
      return r;
    }
    case 'if': { const all = []; for (; s?.k === 'if'; s = s.else) all.push(unwritten(s.then, i)); return any([...all, unwritten(s, i)]); }
    case 'case': {   // (VHDL's names every choice; Verilog's, s.ss, may not)
      const full = s.def || s.ss === undefined || s.items.reduce((n, it) => n + it.choices.length, 0) >= 2 ** s.sel.t.w;
      return any([...s.items.map(it => unwritten(it.body, i)), ...(s.def || !full ? [unwritten(s.def, i)] : [])]);
    }
    case 'forrange': case 'for': { const p = unwritten(s.body, i); return { on: p.on || p.left, out: p.out }; }
    default: return on;
  }
}
/** The out parameters of the procedure f that a path through it leaves with nothing assigned. */
const unassigned = f => f.params.filter(p => !p.alias && p.dir === 'out' && (x => x.on || x.out)(unwritten(f.body, p.i)));

const retFlag = ctx => ctx.ret ?? (ctx.fn ? '__ret' : null);
/** The flags raised when a statement of a block of the loop `loop` has left it: what guards the rest of the block. */
export const leaveFlags = (ctx, loop) => [retFlag(ctx), loop?.brk, loop?.cont].filter(Boolean).join(' || ');

/** The statements of mountStatements that leave others: { forrange, vlogFor, ownTurns, exit, ret, procedure }. A loop is { brk, cont,
 *  label, up }: its two flags, and the loop around it. */
export function mountLeave({ e, fail, fit, isMem, keep, localName, stmt, truth, untabled, warn, wOf }) {
  let flagN = 0;
  const flag = (ctx, name) => { const f = `${name}${flagN++}`; ctx.flags.push(f); return f; };
  const loopOf = (s, ctx, up) => ({ brk: flag(ctx, '__brk'), cont: flag(ctx, '__cont'), label: s.label, up });
  const raise = (flags, ind) => flags.map(f => `${ind}${f} = 1;\n`).join('');
  // the body of the loop lp, of which nothing is done once it is left
  const turn = (lp, body, ind) => `${ind}  ${lp.cont} = 0;\n${ind}  if (!${lp.brk}) begin\n${body}${ind}  end\n`;

  function forrange(s, ctx, ind, mode, loop) {
    if (s.from.k !== 'c' || s.to.k !== 'c') fail('a loop whose bounds are not constant', s);
    const a = V.toNum(s.from.val), b = V.toNum(s.to.val);
    const v = localName(ctx, s.var, { kind: 'int', w: 32, s: true });
    const lp = loopOf(s, ctx, loop), body = stmt(s.body, ctx, `${ind}    `, mode, lp);
    const usesFlags = body.includes(lp.brk) || body.includes(lp.cont);
    return `${ind}${usesFlags ? `${lp.brk} = 0;\n${ind}` : ''}for (${v} = ${a}; ${s.down ? `${v} >= ${b}` : `${v} <= ${b}`}; ${v} = ${v} ${s.down ? '-' : '+'} 1) begin\n${usesFlags ? turn(lp, body, ind) : body}${ind}end\n`;
  }

  // Verilog for: init / cond / step on a loop variable, unrolled by Yosys
  function vlogFor(s, ctx, ind, mode, loop) {
    if (movesItself(s)) return ownTurns(turnsOf(s, fail), ctx, ind, mode, loop);
    const [init, step] = [s.init, s.step].map(x => untabled(() => stmt(x, ctx, '', mode)).trim().replace(/;$/, ''));
    const head = `for (${init}; ${untabled(() => truth(s.cond, ctx))}; ${step}) begin\n`;
    if (!leaves(s.body).size) return `${ind}${head}${stmt(s.body, ctx, `${ind}  `, mode, loop)}${ind}end\n`;
    // (its variable may be read after it: as it was when the loop was left, the turns that do nothing count too)
    const lp = loopOf(s, ctx, loop), body = stmt(s.body, ctx, `${ind}    `, mode, lp), i = step.match(/^(\S+) = /)?.[1];
    if (!i) return `${ind}${lp.brk} = 0;\n${ind}${head}${turn(lp, body, ind)}${ind}end\n`;
    const at = keep(ctx, '0', s.step.target?.t.w ?? 32, ind);
    return `${ind}${lp.brk} = 0;\n${at.text}${ind}${head}${turn(lp, `${body}${ind}    if (${lp.brk}) ${at.name} = ${i};\n`, ind)}${ind}end\n${ind}if (${lp.brk}) ${i} = ${at.name};\n`;
  }

  // one whose body changes its variable (#11780): its turns one after another, the variable an ordinary one
  function ownTurns(s, ctx, ind, mode, loop) {
    const init = stmt(s.init, ctx, ind, mode), step = inside => stmt(s.step, ctx, inside, mode);
    if (!leaves(s.body).size) return init + s.turns.map(x => stmt(x, ctx, ind, mode, loop) + step(ind)).join('');
    const lp = loopOf(s, ctx, loop);
    return `${init}${ind}${lp.brk} = 0;\n${s.turns.map(x => `${turn(lp, stmt(x, ctx, `${ind}    `, mode, lp), ind)}${ind}  if (!${lp.brk}) begin\n${step(`${ind}    `)}${ind}  end\n`).join('')}`;
  }

  // an exit or a next, of a loop around the innermost one too (its label): those inside it are left
  function exit(s, ctx, ind, loop) {
    const flags = [];
    let lp = loop;
    for (; lp && s.label && lp.label !== s.label; lp = lp.up) flags.push(lp.brk);
    if (!lp) fail(`${s.k} outside a loop`, s);
    flags.push(s.k === 'exit' ? lp.brk : lp.cont);
    if (!s.c) return raise(flags, ind);
    return flags.length === 1 ? `${ind}if (${truth(s.c, ctx)}) ${flags[0]} = 1;\n` : `${ind}if (${truth(s.c, ctx)}) begin\n${raise(flags, `${ind}  `)}${ind}end\n`;
  }

  function ret(s, ctx, ind, mode, loop) {
    if (!retFlag(ctx) || (mode !== 'fn' && s.value)) fail('return outside a function', s);
    const flags = [retFlag(ctx)];
    for (let lp = loop; lp; lp = lp.up) flags.push(lp.brk);
    if (!s.value) return raise(flags, ind);
    const v = e(s.value, ctx), rw = wOf(ctx.fn.retT);
    return `${ind}${ctx.base} = ${fit(v.x, v.w, v.s, rw)};\n${raise(flags, ind)}`;
  }

  /** The flag of an inlined procedure's (or task's) returns, in the context ctx of its call, and its start; none without one. */
  function procedure(f, ctx, ind) {
    if (!leaves(f.body).has('return')) return { pre: '' };
    const name = flag(ctx, '__ret');
    return { ret: name, pre: `${ind}${name} = 0;\n` };
  }

  /** The start of the out parameters of a call s that a path through its procedure does not assign: their type's first value, as
   *  the simulator gives them (VHDL's rule; 'U's, X's: any value), not the actual's before the call; said, at its line. */
  function starts(s, init, ctx, ind, mode) {
    const f = s.fn;
    let text = '';
    for (const p of unassigned(f)) {
      const k = f.params.indexOf(p), target = s.outTargets?.[k], v = init[p.i];
      if (!target) continue;
      warn(`procedure ${f.name}: its out parameter '${p.name}' is not assigned on every path: it is then ${f.static ? 'its value of the last call in the simulation' : 'its type\'s first value'}, not the one it had before the call`, s);
      if (f.static || isMem(p.t) || Array.isArray(v) || v?.v === undefined) continue;
      const known = v.x !== (1n << BigInt(v.w)) - 1n;
      text += stmt({ k: 'asg', target, value: { k: 'c', val: known ? v : V.allX(target.t.w), t: known ? p.t : target.t }, loc: s.loc }, ctx, ind, mode);
    }
    return text;
  }

  return { exit, forrange, ownTurns, procedure, ret, starts, vlogFor };
}
