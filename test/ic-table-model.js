// A sequential IC's model stepped alone, its function table (core/ic-tables.js) checked against it (#8289): random rows
// applied one after another, each row's outputs compared with what its model gives. The model run as the circuit's
// simulation runs it (core/circuit-sim.js evaluate): a seq IC's processes, a core's VHDL, three-state outputs off.
import { coreModel } from '../core/circuit-live-model.js';

/** The IC `d`'s model: step({ port: '0' | '1' }) → { port: '0' | '1' | 'X' | 'Z' }. */
export function icModel(d) {
  const outs = d.pins.filter((q) => q.dir === 'out' || q.dir === 'oc');
  const oc = new Set(outs.filter((q) => q.dir === 'oc').map((q) => q.port));
  if (d.seq) {
    const q = d.seq;
    let state = null, prev = null;
    return (inp) => {
      state ||= q.init();
      const i = { ...inp, ...q.derive?.(inp) };
      for (const pr of q.procs) if (!prev || pr.sens.some((k) => prev[k] !== i[k])) pr.run(i, prev || {}, state);
      prev = i;
      const o = q.out(i, state);
      return Object.fromEntries(outs.map((x) => [x.port, oc.has(x.port) && o[x.port] === '1' ? 'Z' : o[x.port]]));
    };
  }
  const core = coreModel(d), ts = d.threeState;
  if (!core.run) throw new Error(`${d.type}: its core does not run: ${core.reason}`);
  // (a monostable's, #9237: its pulses' ends, done<k>, given by the step; none held)
  const pulse = (v) => Object.fromEntries((d.pulse?.units ?? []).flatMap((u) => [[`done${u.k}`, v], [`hold${u.k}`, '0']]));
  return (i, { ends = false } = {}) => {
    if (ends) core.run({ ...i, ...pulse('1') });
    const o = core.run({ ...i, ...pulse('0') });
    const offOf = (port) => {
      if (!ts?.outs.includes(port)) return null;
      const en = (ts.sections?.find((s) => s.outs.includes(port)) ?? ts).enable.map(([p, a]) => { const v = i[p] ?? o[p]; return v === 'X' || v == null ? 'X' : v === a ? '1' : '0'; });
      if (ts.any) return en.includes('1') ? null : en.includes('X') ? 'X' : 'Z';
      return en.includes('0') ? 'Z' : en.includes('X') ? 'X' : null;
    };
    return Object.fromEntries(outs.map((x) => { const v = offOf(x.port) ?? o[x.port] ?? 'X'; return [x.port, oc.has(x.port) && v === '1' ? 'Z' : v]; }));
  };
}

// a seeded random generator (the runs repeatable)
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}

/**
 * The table `t` of the IC `d` checked against its model over `steps` random rows: { errors: [texts], hits: [per row, its
 * checks with a known previous state] }.
 */
export function checkTable(d, t, { steps = 600, seed = 1 } = {}) {
  const rand = rng(seed), bit = () => (rand() < 0.5 ? '0' : '1');
  const pin = (name) => d.pins.find((q) => q.name === name);
  const pinsOf = (name) => (t.groups?.[name] ?? [name]).map((n) => { const p = pin(n); if (!p) throw new Error(`${d.type}: no pin '${n}'`); return p; });
  const cols = t.cols.map(pinsOf), outs = t.outs.map(pinsOf);
  const ins = d.pins.filter((q) => q.dir === 'in');
  const clocks = new Set(t.cols.filter((_, k) => t.rows.some((r) => ['↑', '↓'].includes(r[k]))));
  const step = icModel(d);
  const level = Object.fromEntries(ins.map((q) => [q.port, bit()]));
  let out = step({ ...level });
  const set = (k, v) => cols[k].forEach((q, b) => { level[q.port] = v[b]; });
  const errors = [], hits = t.rows.map(() => 0);
  const val = (ps, o) => ps.map((q) => o[q.port]);
  const num = (bits) => (bits.some((b) => b !== '0' && b !== '1') ? null : bits.reduce((n, b, k) => n + (b === '1' ? 2 ** k : 0), 0));
  for (let n = 0; n < steps; n++) {
    const ri = Math.floor(rand() * t.rows.length), row = t.rows[ri];
    // (the row's inputs: an X or a group's data random)
    const want = t.cols.map((c, k) => {
      const v = row[k], w = cols[k].length;
      if (v === '↑' || v === '↓') return v;
      if (v === 'X' || v === v.toLowerCase() && /[a-z]/.test(v)) return cols[k].map(bit).join('');
      if (v.length !== w || /[^01]/.test(v)) throw new Error(`${d.type}: row ${ri + 1}: '${v}' for ${t.cols[k]}`);
      return v;
    });
    // the clocks first, at their level before the edge (or the row's level), the rest unchanged; then the rest
    t.cols.forEach((c, k) => { if (clocks.has(c)) set(k, want[k] === '↑' ? '0' : want[k] === '↓' ? '1' : want[k]); });
    out = step({ ...level });
    if (row.some((v, k) => k < t.cols.length && (v === '↑' || v === '↓'))) {
      t.cols.forEach((c, k) => { if (!clocks.has(c)) set(k, want[k]); });
      out = step({ ...level });
    }
    if (d.pulse) out = step({ ...level }, { ends: true });
    const before = out;
    // then the row: its other inputs, its edge
    t.cols.forEach((c, k) => set(k, want[k] === '↑' ? '1' : want[k] === '↓' ? '0' : want[k]));
    const after = step({ ...level });
    out = after;
    let known = true;
    t.outs.forEach((name, j) => {
      const rule = row[t.cols.length + j], ps = outs[j], now = val(ps, after), was = val(ps, before);
      let exp = null;
      if (rule === '—') return;
      if (rule === '⊓' || rule === '⊔') exp = [rule === '⊓' ? '1' : '0'];
      else if (/^[01Z]+$/.test(rule)) exp = rule.split('');
      else if (['Q0', 'Q̅0', 'toggle'].includes(rule)) { if (was.some((b) => b !== '0' && b !== '1')) { known = false; return; } exp = rule === 'toggle' ? was.map((b) => (b === '1' ? '0' : '1')) : was; }
      else if (t.cols.some((c) => c.toLowerCase() === rule.toLowerCase())) { const k = t.cols.includes(rule) ? t.cols.indexOf(rule) : t.cols.findIndex((c) => c.toLowerCase() === rule.toLowerCase()); exp = want[k].split(''); }
      else if (/^count (up|down)$/.test(rule)) {
        const v = num(was), m = t.mods?.[name] ?? 2 ** ps.length;
        if (v == null || v >= m) { known = false; return; }
        const x = (v + (rule === 'count up' ? 1 : m - 1)) % m;
        exp = ps.map((_, k) => ((x >> k) & 1 ? '1' : '0'));
      } else if (/^shift (right|left)$/.test(rule)) {
        if (was.some((b) => b !== '0' && b !== '1')) { known = false; return; }
        const sk = t.cols.indexOf(t.serial[rule]), s = want[sk];
        exp = rule === 'shift right' ? [s, ...was.slice(0, -1)] : [...was.slice(1), s];
      } else throw new Error(`${d.type}: row ${ri + 1}: no rule '${rule}'`);
      if (now.join('') !== exp.join('')) errors.push(`${d.type} row ${ri + 1} [${row.join(' ')}]: ${name} ${now.join('')}, expected ${exp.join('')} (before ${was.join('')}; inputs ${want.join(' ')})`);
    });
    if (known) hits[ri]++;
  }
  return { errors, hits };
}
