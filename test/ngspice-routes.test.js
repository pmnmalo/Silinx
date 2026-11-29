// The ngspice route's netlist check (#6243, server/ngspice-routes.js): a netlist of Silinx's own only, the cards
// core/circuit-spice.js writes (a circuit's run recorded and written, accepted); a control script (a first line
// *ng_script, in any case, after spaces), a control command (alias, shell, source, write, set, exec…), a control block or a
// file read refused, said with its line, before ngspice is started (no engine needed).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCircuit } from '../core/circuit.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { partPins } from '../core/circuit-parts.js';
import { spiceNetlist } from '../core/circuit-spice.js';
import { netlistRefusal, registerNgspiceRoutes } from '../server/ngspice-routes.js';

const RC = 'RC\nV1 in 0 PWL(0 0 1u 0 1.001u 3.3 1m 3.3)\nR1 in out 1k\nC1 out 0 100n\n.tran 1u 500u\n.end\n';
const LIST = 'netlist: a circuit\'s own (its elements R, C, D, V, I, B, .model, .tran, .end; no control command, .control, .include nor .lib)';

// the route, its handler alone (wrap: the handler itself, HttpError: its status and message)
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
let handler;
registerNgspiceRoutes({ post: (p, h) => { assert.equal(p, '/ngspice'); handler = h; } }, { wrap: (h) => h, projects: { HttpError } });
const post = (netlist) => handler({ body: { netlist } });

test('#6243 a netlist Silinx writes: accepted (an RC\'s, the 74LS14 oscillator\'s run recorded)', () => {
  assert.equal(netlistRefusal(RC), null);
  const parts = [{ id: 'P1', type: 'supply', x: -20, y: -20 }, { id: 'U1', type: '7414', x: 0, y: 0 }, { id: 'R1', type: 'resistor', x: -10, y: 10, ohms: 1000 }, { id: 'C1', type: 'capacitor', x: -10, y: 20, farads: '1u' }];
  const at = (ref) => { const [id, n] = ref.split('.'); const q = partPins(parts.find((p) => p.id === id)).find((x) => String(x.n) === n); return [q.x, q.y]; };
  const wires = [];
  for (const l of [['P1.1', 'U1.14'], ['P1.2', 'U1.7', 'C1.2'], ['U1.2', 'R1.1'], ['U1.1', 'R1.2', 'C1.1']]) for (const r of l.slice(1)) wires.push({ id: `w${wires.length + 1}`, points: [at(l[0]), at(r)] });
  const s = createCircuitSim(normalizeCircuit({ name: 'osc', parts, wires }));
  s.run();
  s.recordSpice();
  s.advance(100000);
  const n = spiceNetlist(s.spiceRecord(), { title: 'osc' });
  assert.equal(netlistRefusal(n.text), null, n.text);
});

test('#6243 an ngspice script (a first line *ng_script, any case, after spaces): refused, before ngspice runs', async () => {
  for (const first of ['*ng_script', '  *NG_SCRIPT', '* ng_script\t']) {
    assert.equal(netlistRefusal(`${first}\nshell touch x\n`), 'netlist: a circuit\'s own, not an ngspice script (*ng_script)');
    await assert.rejects(post(`${first}\n${RC}`), (e) => e.status === 400 && e.message === 'netlist: a circuit\'s own, not an ngspice script (*ng_script)');
  }
});

test('#6243 a control command, a control block, a file read: refused, the line said', async () => {
  await assert.rejects(post(`${RC.replace('.end', 'alias s shell\ns touch x\n.end')}`), (e) => e.status === 400 && e.message === `${LIST}: line 6, 'alias s shell'`);
  for (const l of ['shell touch x', 'source x.cir', 'write out.raw v(out)', 'set noaskquit', 'exec x', '.control', '.include x.lib', '.lib x', '.inc x', 'run']) {
    assert.equal(netlistRefusal(`RC\nR1 in out 1k\n${l}\n.end\n`), `${LIST}: line 3, '${l}'`, l);
  }
  // (a card's name must be one of its elements', followed by its nodes)
  assert.equal(netlistRefusal('RC\nRESET\n.end\n'), `${LIST}: line 2, 'RESET'`);
  assert.equal(netlistRefusal('RC\n.endc\n'), `${LIST}: line 2, '.endc'`);
  await assert.rejects(post('  '), (e) => e.status === 400 && e.message === 'netlist: a SPICE netlist');
});
