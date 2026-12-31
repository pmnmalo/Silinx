// The calls of a body that stay a function's, whatever the function keeps (#12099): those with no place for a statement before them, and
// those that a loop's turns are worked out from, which the synthesis has to know: a latch's value is not known. And those of a function that calls
// itself (recursive), or that it or one it calls counts a loop by a value (counted).
//   case (s) f(a, d): …        for (i = 0; i < 4; i = f(i)) …        if (i == 1) i = f(i);   (in the loop of i)
import { walk } from './bound-walk.js';
import { assigned, movesItself, targets, writtenBy } from './synth-for.js';

export const isCall = x => (x.k === 'call' || x.k === 'task') && !!x.fn?.body;
const keyOf = n => (n.k === 'sig' ? n.sig : `${n.up ?? 0}:${n.i}`);
const isVar = x => x.k === 'sig' || x.k === 'loc';

/** Whether the body has a loop whose turns Yosys knows only in a function of known arguments, which it works out whole: a bound or a step that is not
 *  of constants and the variables of the loop and of those it is in (outer). (One that changes its own variable is written as its turns.) */
export function countsByValue(body, outer = []) {
  let yes = false;
  walk(body, x => {
    if (['while', 'repeat', 'forever'].includes(x.k)) yes = true;
    if (x.k === 'for' && !movesItself(x)) {
      const own = new Set([...outer, ...assigned(x.init).map(keyOf)]);
      walk([x.init, x.cond, x.step], y => { if (isCall(y) || (isVar(y) && !own.has(keyOf(y)))) yes = true; return !yes; });
      if (!yes) yes = countsByValue(x.body, own);
      return false;
    }
    return !yes;
  });
  return yes;
}

/** The calls so left in the body: call -> { how, at: its statement, where known }, how 'before' (its value can be a variable's,
 *  given before the statement) or 'paths' (it cannot). */
export function leftIn(body, recursive, counted) {
  const left = new Map(), loops = [];
  const mark = (n, how, at = null) => walk(n, x => { if (isCall(x) && left.get(x)?.how !== 'paths') left.set(x, { how, at }); return true; });
  walk(body, x => {
    if (isCall(x) && (recursive(x.fn) || (x.k === 'call' && (counted(x.fn) || x.outTargets || x.fn.retT?.kind === 'array' || !(x.fn.retT?.w > 0))))) mark(x, 'paths');
    if (x.k === 'case') for (const it of x.items) mark(it.choices, 'before', x);
    if (x.k === 'task' && x.outTargets) mark(x.outTargets, 'before', x);
    if (x.k === 'for') loops.push(x);
    return true;
  });
  for (const s of loops) {
    mark([s.cond, s.step], 'paths', s);
    // what the turns depend on: the loop's variables, and what gives them in its body, with the conditions that it is under
    const known = new Set(assigned(s.init).map(keyOf)), gives = [];
    const reads = n => walk(n, x => { if (isVar(x)) known.add(keyOf(x)); return true; });
    reads([s.cond, s.step]);
    const wait = [[s.body, null]];
    while (wait.length) {
      const [n, under] = wait.pop();
      if (!n) continue;
      const on = (c, to) => { for (const x of to) if (x) wait.push([x, { c, at: n, up: under }]); };
      if (n.k === 'asg') gives.push([targets(n.target).map(keyOf), n, under]);
      else if (n.k === 'task') gives.push([[...(n.outTargets ?? []).filter(Boolean).flatMap(targets).map(keyOf), ...writtenBy(n.fn)], n, under]);
      else if (n.k === 'if') on(n.c, [n.then, n.else]);
      else if (n.k === 'case') on(n.sel, [...n.items.map(it => it.body), n.def]);
      else if (n.k === 'for') wait.push([n.init, under], [n.step, under], [n.body, under]);
      else if (n.stmts) wait.push(...n.stmts.map(x => [x, under]));
    }
    const done = new Set();
    for (let more = true; more;) {
      more = false;
      for (const g of gives) {
        if (done.has(g) || !g[0].some(k => known.has(k))) continue;
        done.add(g); more = true;
        reads(g[1]); mark(g[1], 'paths', g[1]);
        for (let u = g[2]; u; u = u.up) { reads(u.c); mark(u.c, 'paths', u.at); }
      }
    }
  }
  return left;
}
