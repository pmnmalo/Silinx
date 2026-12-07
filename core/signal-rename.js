// A drawing's signal renamed everywhere in it (#7644, the maintainer's): a state diagram's, an ASM chart's or a Petri
// net's input, output, register (an ASM chart's internal signals), clock or reset, in its declaration and in every
// expression that names it: a state diagram's conditions and its states' and transitions' outputs (Moore and Mealy), an
// ASM chart's decisions and actions, a Petri net's guards and its places' and transitions' outputs. The Properties panels
// (web/js/fsm-side.js, asm-inspector.js, petri-side.js) and the MCP's rename_signal (server/mcp-signal.js) rename through
// renameSignal; the module's port, its symbol and its instances follow outside the drawing (the project's command).
import { exprIdents } from './asm-expr.js';
import { reservedError } from './reserved.js';
import { isName } from './ident.js';
import { escRegExp } from './escape.js';

/** A drawing's kind from its model: 'fsm' (a state diagram), 'asm' (an ASM chart), 'petri' (a Petri net), or null. */
export function drawingKindOf(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.kind === 'petri' || Array.isArray(m.places)) return 'petri';
  if (Array.isArray(m.nodes)) return 'asm';
  if (Array.isArray(m.states)) return 'fsm';
  return null;
}

/** The signals of a drawing that a rename names: [{ name, role }], role one of input, output, register, clock, reset. */
export function drawingSignals(m) {
  const out = [];
  for (const p of m.inputs || []) out.push({ name: p.name, role: 'input' });
  for (const p of m.outputs || []) out.push({ name: p.name, role: 'output' });
  if (drawingKindOf(m) === 'asm') for (const r of m.registers || []) out.push({ name: r.name, role: 'register' });
  if (m.clock) out.push({ name: m.clock, role: 'clock' });
  if (m.reset?.name) out.push({ name: m.reset.name, role: 'reset' });
  return out;
}

/** Why `to` cannot be the new name of the signal `from` of the drawing `m`, or null: a name is needed, an identifier
 *  of the HDL (letters, digits and _, from a letter, no __ nor a final _), not a reserved word of VHDL or Verilog, not
 *  another signal's or generic's (in any letter case: VHDL's names are). */
export function signalNameRefusal(m, from, to) {
  const n = String(to ?? '').trim();
  if (!n) return `${from}: a name is needed`;
  // (the project's identifier rule, core/ident.js; VHDL's __ and last _ after it, #7663)
  if (!isName(n) || /__|_$/.test(n)) return `'${n}' is not a valid name: letters, digits and _, starting with a letter (no __, no _ at its end)`;
  const r = reservedError(n);
  if (r) return `${r}: choose another name`;
  const taken = [...drawingSignals(m).map((s) => s.name), ...(m.generics || []).map((g) => g.name)].filter((x) => x !== from);
  if (taken.some((x) => x.toLowerCase() === n.toLowerCase())) return `'${n}' is already a name of ${m.name || 'the drawing'}: choose another name`;
  return null;
}

// the expression `text` with the identifier `from` renamed `to` (its literals untouched); one that does not tokenize:
// the name where it stands alone, not a literal's part (2'b01, x"0F")
function renamedIn(text, from, to, cond) {
  const s = String(text ?? '');
  if (!s.includes(from)) return s;
  const ids = exprIdents(s, cond);
  if (!ids) return s.replace(new RegExp(`(?<![A-Za-z0-9_'"])${escRegExp(from)}(?![A-Za-z0-9_"])`, 'g'), to);
  let out = s;
  for (const { name, pos } of ids.reverse()) if (name === from) out = out.slice(0, pos) + to + out.slice(pos + from.length);
  return out;
}
// an output assignment's map { name: value } with `from` renamed: its key and its value's names
function renamedOuts(o, from, to) {
  if (!o || typeof o !== 'object') return o;
  return Object.fromEntries(Object.entries(o).map(([k, v]) => [k === from ? to : k, renamedIn(v, from, to, false)]));
}

/** The signal `from` of the drawing `m` renamed `to` everywhere in it, in place: { message, uses } (uses: the
 *  expressions and assignments that named it), or { error } (m unchanged). */
export function renameSignal(m, from, to) {
  const kind = drawingKindOf(m);
  if (!kind) return { error: 'not a state diagram, an ASM chart or a Petri net' };
  const was = String(from ?? '').trim(), n = String(to ?? '').trim();
  const sig = drawingSignals(m).find((s) => s.name === was);
  if (!sig) return { error: `${m.name || 'the drawing'} has no signal '${was}'` };
  if (n === was) return { message: `${was}: already its name`, uses: 0 };
  const why = signalNameRefusal(m, was, n);
  if (why) return { error: why };
  let uses = 0;
  const expr = (text, cond) => { const r = renamedIn(text, was, n, cond); if (r !== String(text ?? '')) uses++; return r; };
  const outs = (o) => { const r = renamedOuts(o, was, n); if (JSON.stringify(r) !== JSON.stringify(o)) uses++; return r; };
  // the declaration
  for (const p of [...(m.inputs || []), ...(m.outputs || []), ...(kind === 'asm' ? m.registers || [] : [])]) if (p.name === was) p.name = n;
  if (m.clock === was) m.clock = n;
  if (m.reset?.name === was) m.reset.name = n;
  // its uses
  if (kind === 'fsm') {
    for (const t of m.transitions || []) { if (t.cond != null) t.cond = expr(t.cond, true); if (t.outputs) t.outputs = outs(t.outputs); }
    for (const s of m.states || []) if (s.outputs) s.outputs = outs(s.outputs);
  } else if (kind === 'asm') {
    for (const x of m.nodes || []) {
      if (x.cond != null) x.cond = expr(x.cond, true);
      if (Array.isArray(x.actions)) x.actions = x.actions.map((a) => expr(a, false));
    }
  } else {
    for (const t of m.transitions || []) { if (t.guard != null) t.guard = expr(t.guard, true); if (t.outputs) t.outputs = outs(t.outputs); }
    for (const p of m.places || []) if (p.outputs) p.outputs = outs(p.outputs);
  }
  return { message: `${ROLE[sig.role]} ${was} renamed ${n}${uses ? ` (${uses} use${uses > 1 ? 's' : ''} renamed)` : ''}`, uses };
}
const ROLE = { input: 'Input', output: 'Output', register: 'Register', clock: 'Clock', reset: 'Reset' };
