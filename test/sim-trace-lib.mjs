// A simulation's whole event trace (#9262), to compare a run of the plain connections directly (packages/silinx-hdl/src/
// sim-direct.js) with one all by the interpreter: every process run in its order, every write (its value, with the one that
// changes nothing), every change of a signal, each with its time, its delta and the simulator's stamp ('event's), and every
// message.
import crypto from 'node:crypto';

const big = (k, v) => (typeof v === 'bigint' ? `${v}` : v instanceof Map ? [...v] : v);
const text = (v) => (typeof v?.v === 'bigint' && v.real === undefined ? `${v.w}'${v.s ? 's' : ''}${v.v}/${v.x}/${v.h || 0}` : JSON.stringify(v, (k, x) => (k === 'sig' || k === 'proc' ? undefined : big(k, x))));

/** The trace of what the simulator `sim` runs from now on: { count, hash(), lines (its first `keep` ones) }. */
export function traceSim(sim, { keep = 0 } = {}) {
  let h = crypto.createHash('sha256'), buf = [];
  const t = { count: 0, lines: [], hash: () => { h.update(buf.join('\n')); buf = []; return h.copy().digest('hex'); } };
  const put = (l) => { const s = `${sim.now}+${sim.delta}#${sim.stamp} ${l}`; t.count++; if (t.lines.length < keep) t.lines.push(s); buf.push(s); if (buf.length > 4000) { h.update(`${buf.join('\n')}\n`); buf = []; } };
  const over = (name, line) => { const f = sim[name]; sim[name] = function (...a) { put(line(...a)); return f.apply(this, a); }; };
  over('resume', (rt, v) => `run ${rt.p.id} ${v ?? ''}`);
  over('write', (wr, v, drv = sim.curProc) => `write ${wr.sig?.id}[${wr.elem ?? ''},${wr.whole ? '' : wr.lo},${wr.w ?? ''}] ${text(v)} by ${drv?.id ?? ''}`);
  // (a memory's change: which one, its element is in the write)
  over('changed', (sig, old, v) => `change ${sig.id} ${Array.isArray(v) ? `array ${v.length}` : text(v)}`);
  over('emit', (e) => `say ${e.kind} ${e.text} ${e.file ?? ''}:${e.line ?? ''} ${e.proc ?? ''}`);
  return t;
}
