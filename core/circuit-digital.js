// A circuit as synthesis reads it (#3901, docs/CIRCUITS.md): the digital model of its generated HDL, the body a synthesis
// tool builds when the circuit is an FPGA project's top (its simulation's model, core/circuit-hdl.js, behind
// `synthesis translate_off`, core/translate-off.js). Each net one expression: the supply's '1' or '0', a switch's port,
// a gate's output (the gates inlined, only those whose output is read), an MSI or sequential IC's output (an instance of
// its entity's digital architecture), open collector outputs ANDed (released: 1; their lines through contacts too, #9945), a contact's source while it is
// closed, else the net's default (its pull's level; floating: 1 where a 74LS input reads it, 0 where only an LED does), a
// three-state output's level while it is enabled. No 'Z', no 'X', no delays,
// no power: a circuit with errors (a short, an unpowered IC) has no HDL. A lamp's port is its anode and not its cathode.
// Isomorphic module.
import { partDef, supplyPins, partDefOf, pullAt } from './circuit-parts.js';
import { circuitNets, netSupply } from './circuit-net.js';
import { resistiveLinks } from './circuit-analog-parts.js';
import { supplyPinsOf } from './circuit-supply.js';
import { switchNets, wiredContacts } from './circuit-hdl-switches.js';
import { partInputs, partLamps, portRef, portDecls } from './circuit-io.js';
import { circuitPorts } from './circuit.js';
import { pinPort, icPorts } from './circuit-hdl-ics.js';
import { joinBits, pinKey } from './circuit-modules.js';

const isSupply = (q) => !!q.supply || q.name === '+' || q.name === '-';   // (a board's 5V and GND too, #5215)
// an IC's three-state outputs and their enables [port, level] (all at their levels): a 74595's (one), #4397's (several)
const threeStateOf = (d) => (d.threeState ? d.threeState : d.seq?.threeState ? { outs: d.seq.threeState.outs, enable: [[d.seq.threeState.enable, d.seq.threeState.active]] } : null);
const OPS = { nand: ['and', true], and: ['and', false], or: ['or', false], nor: ['or', true], xor: ['xor', false], xnor: ['xor', true] };

/** The top's digital body: { decl: [signals], body: [statements] } in VHDL (V) or Verilog; entityOf(d) an IC's entity. */
export function digitalTop(m, V, entityOf) {
  const nets = circuitNets(m), sw = switchNets(nets);   // (the nets a chip's switches join, #9237)
  const typeOf = new Map(m.parts.map((p) => [p.id, p.type]));
  const netOf = (id, n) => nets.pinNet.get(`${id}.${n}`);
  const lit = (v) => (V ? `'${v}'` : `1'b${v}`);
  const not = (e) => (V ? `(not ${e})` : `~${e}`);
  const op = (o, xs) => `(${xs.join(V ? ` ${o} ` : ` ${{ and: '&', or: '|', xor: '^' }[o]} `)})`;
  // what drives each net: its gates (inlined), its MSI / sequential ICs' outputs, its sources, its contacts
  const gatesOut = new Map(), icOut = new Map(), sources = new Map(), contacts = new Map(), insts = [];
  for (const p of m.parts) {
    const d = partDefOf(p);
    if (!d) continue;
    for (const x of supplyPins(d)) sources.set(netOf(p.id, x.n), lit(x.value));   // (a board's 5V and GND too, #5215)
    for (const s of d.sources || []) sources.set(netOf(p.id, s.pin), portRef(partInputs(p)[s.input].port, V));
    for (const g of d.gates || []) (gatesOut.get(netOf(p.id, g.out)) ?? gatesOut.set(netOf(p.id, g.out), []).get(netOf(p.id, g.out))).push({ p, d, g });
    // (an MSI or sequential IC; a KiCad part modelled by a module of the project, #4283)
    if (d.model || d.seq || d.core || d.kind === 'model') {
      const inst = { p, d, name: `d_${p.id}`, outs: new Map() };
      insts.push(inst);
      for (const q of d.pins.filter((x) => x.dir === 'out' || x.dir === 'oc')) (icOut.get(netOf(p.id, q.n)) ?? icOut.set(netOf(p.id, q.n), []).get(netOf(p.id, q.n))).push({ inst, q });
    }
  }
  const strong = nets.nets.map((net) => net.pins.some((q) => q.dir === 'out' || q.dir === 'oc' || isSupply(q)));
  const portOf = (c) => portRef(partInputs(m.parts.find((p) => p.id === c.part))[c.input].port, V);
  const contactOn = (c) => { const port = portOf(c); return V ? `${port} = '${c.when ? 1 : 0}'` : c.when ? port : not(port); };
  for (const c of nets.contacts) {
    if (c.on || sw?.joins(c)) continue;
    const from = strong[c.a] && !strong[c.b] ? c.a : strong[c.b] && !strong[c.a] ? c.b : null;
    if (from == null) continue;
    const to = from === c.a ? c.b : c.a;
    (contacts.get(to) ?? contacts.set(to, []).get(to)).push({ from, c, cond: contactOn(c) });
  }
  // (the resistors, as the simulation's model reads them, core/circuit-hdl.js: one from a supply's rail a pull of its other
  // net; one between two other nets a wire from the driven side to the other, a chain of them too, #9671)
  const railPull = new Map(), links = [], linked = new Map();
  const rail = (i) => { const s = netSupply(nets.nets[i]); return s.vcc ? '1' : s.gnd ? '0' : null; };
  for (const l of resistiveLinks(m, nets.pinNet)) {
    const a = rail(l.a), b = rail(l.b);
    if (a == null && b == null) links.push(l);
    else if (a == null) railPull.set(l.a, railPull.get(l.a) ?? b);
    else if (b == null) railPull.set(l.b, railPull.get(l.b) ?? a);
  }
  const driven = strong.map((s, i) => s || railPull.has(i) || nets.nets[i].pins.some((q) => pullAt(typeOf.get(q.part), q)));
  for (let grew = true; grew;) {
    grew = false;
    for (const [a, b] of sw?.pairs ?? []) if (driven[a] !== driven[b]) { driven[a] = driven[b] = grew = true; }
    for (const l of links) for (const [from, to] of [[l.a, l.b], [l.b, l.a]]) if (driven[from] && !driven[to]) { linked.set(to, from); driven[to] = grew = true; }
  }
  // a net no one drives: its pull's level; else high where an IC's input reads it (a 74LS input, open: 1), low where only an
  // LED or a probe does (an LED on an open line: dark, as the engine shows it)
  const pullOf = (i) => {
    const w = nets.nets[i].pins.find((q) => pullAt(typeOf.get(q.part), q));
    if (w) return pullAt(typeOf.get(w.part), w);
    if (railPull.has(i)) return railPull.get(i);
    return nets.nets[i].pins.some((q) => q.dir === 'in' && partDef(typeOf.get(q.part))?.kind === 'ic') ? '1' : '0';
  };

  // the nets referenced, each a signal assigned its expression (a net read by nothing: none)
  const name = new Map(), queue = [];
  // (a net's name none of the module's: its ports', its own, its ICs' entities'; a label n1 its port, the net n1_2, #5407)
  const taken = new Set([m.name, ...portDecls(circuitPorts(m)).map((x) => x.name),
    ...m.parts.map((p) => partDefOf(p)).filter((d) => d?.kind === 'ic' || d?.kind === 'model').map((d) => entityOf(d))].map((x) => String(x).toLowerCase()));
  const netName = (k) => { let s = `n${k}`, j = 1; while (taken.has(s.toLowerCase())) s = `n${k}_${++j}`; taken.add(s.toLowerCase()); return s; };
  // (a net a switch or a clock drives: its port itself, no signal copying it, so that synthesis names the clock's net after
  // its port, as the constraints do)
  const ports = new Set(m.parts.flatMap((p) => (partDefOf(p)?.sources || []).map((x) => netOf(p.id, x.pin))));
  // (an instance's output, a vector's a signal a bit, #9678)
  const outName = (inst, q) => { const base = q.bit == null ? `${inst.name}_${pinPort(q)}` : `${inst.name}_${q.port}_${q.bit}`; let s = base, j = 1; while (taken.has(s.toLowerCase())) s = `${base}_${++j}`; taken.add(s.toLowerCase()); return s; };
  const ref = (i) => {
    if (ports.has(i)) return sources.get(i);
    if (!name.has(i)) { name.set(i, netName(name.size + 1)); queue.push(i); }
    return name.get(i);
  };
  const gateExpr = ({ p, d, g }) => {
    const ins = g.ins.map((n) => ref(netOf(p.id, n)));
    if (g.fn === 'not') return not(ins[0]);
    if (g.fn === 'buf') return ins[0];   // (a buffer, #4397)
    if (g.fn === 'aoi') { let k = 0; return not(op('or', g.terms.map((n) => op('and', ins.slice(k, (k += n)))))); }   // (an AND-OR-INVERT)
    const [o, inv] = OPS[g.fn];
    return inv ? not(op(o, ins)) : op(o, ins);
  };
  // what drives a net itself: `sure` (its plain outputs', open collectors on one net a wired AND), or null, and its
  // three-state outputs' levels, each while enabled ({ on: [conditions], any, v }), a 74595's first, then the buffers' (#4397)
  const driversOf = (i) => {
    if (sources.has(i)) return { sure: sources.get(i), tris: [] };
    const gs = gatesOut.get(i) || [], os = icOut.get(i) || [];
    const out = ({ inst, q }) => { if (!inst.outs.has(q.n)) inst.outs.set(q.n, outName(inst, q)); return inst.outs.get(q.n); };
    const at = (id, n, a) => { const e = ref(netOf(id, n)); return V ? `${e} = '${a}'` : a === '1' ? e : not(e); };
    const tri = os.filter(({ inst, q }) => threeStateOf(inst.d)?.outs.includes(pinPort(q)));
    const plain = [...gs.filter((x) => !x.g.en).map(gateExpr), ...os.filter((o) => !tri.includes(o)).map(out)];
    const sure = plain.length ? (plain.length === 1 ? plain[0] : op('and', plain)) : null;
    const bufs = gs.filter((x) => x.g.en).slice().reverse().map((x) => ({ on: x.g.en.map(([n, a]) => at(x.p.id, n, a)), v: gateExpr(x) })).reverse();
    const regs = tri.slice().reverse().map((o) => {
      const ts = threeStateOf(o.inst.d), its = ts.sections?.find((s) => s.outs.includes(pinPort(o.q))) ?? ts;
      return { on: its.enable.map(([enable, active]) => at(o.inst.p.id, o.inst.d.pins.find((x) => pinPort(x) === enable).n, active)), any: ts.any, v: out(o) };
    }).reverse();
    return { sure, tris: [...regs, ...bufs] };
  };
  const either = (on) => (V ? on.join(' or ') : `(${on.join(' || ')})`);
  const choose = (list, rest) => list.reduceRight((e, x) => (V ? `${x.v} when ${x.any ? either(x.on) : x.on.join(' and ')} else ${e}` : `(${x.any ? either(x.on) : x.on.join(' && ')} ? ${x.v} : ${e})`), rest);
  // a switched net's level (#9237): what drives it itself, else what drives each net its closed switches reach, else a pull
  const pulled = (i) => railPull.has(i) || nets.nets[i].pins.some((q) => q.dir === 'weak');
  const switched = (i) => {
    const mine = driversOf(i);
    if (mine.sure) return choose(mine.tris, mine.sure);
    const paths = sw.paths(i), list = [...mine.tris], weak = [];
    if (linked.has(i)) return choose(list, ref(linked.get(i)));
    for (const p of paths) {
      const d = driversOf(p.to), on = [...new Set(p.by.flatMap((c) => (c.on ? c.on.map(([n, v]) => (V ? `${ref(n)} = '${v}'` : v === '1' ? ref(n) : not(ref(n)))) : [contactOn(c)])))];
      for (const t of d.tris) list.push({ on: [...on, ...(t.any && t.on.length > 1 ? [V ? `(${either(t.on)})` : either(t.on)] : t.on)], v: t.v });
      if (d.sure || linked.has(p.to)) list.push({ on, v: d.sure ?? ref(linked.get(p.to)) });
      else if (pulled(p.to)) weak.push({ on, v: lit(pullOf(p.to)) });
    }
    return choose(pulled(i) ? list : [...list, ...weak], lit(pullOf(i)));
  };
  const exprOf = (i) => {
    if (sources.has(i)) return sources.get(i);
    if (sw?.has(i)) return switched(i);
    const { sure, tris } = driversOf(i), rest = tris.length ? choose(tris, sure ?? lit(pullOf(i))) : sure;
    if (rest) return rest;
    let e = linked.has(i) ? ref(linked.get(i)) : lit(pullOf(i));
    // (open collector lines, each through a contact of its own: low while any closed one's is, #9945)
    const all = contacts.get(i) || [], wired = wiredContacts(nets, all);
    if (wired.length) {
      const low = op('and', wired.map((x) => op('or', [ref(x.from), x.c.when ? not(portOf(x.c)) : portOf(x.c)])));
      e = e === lit('1') ? low : V ? `${low} when ${wired.map((x) => x.cond).join(' or ')} else ${e}` : `((${wired.map((x) => x.cond).join(' || ')}) ? ${low} : ${e})`;
    }
    for (const c of all.filter((x) => !wired.includes(x)).reverse()) e = V ? `${ref(c.from)} when ${c.cond} else ${e}` : `(${c.cond} ? ${ref(c.from)} : ${e})`;
    return e;
  };
  // the lamps' ports and the MSI / sequential instances' inputs: what the circuit reads
  const lampLines = m.parts.flatMap((p) => partLamps(p).map((x) => {
    const a = ref(netOf(p.id, x.a)), k = ref(netOf(p.id, x.k)), o = portRef(x.port, V);
    return V ? `${o} <= ${a} and not ${k};` : `assign ${o} = ${a} & ~${k};`;
  }));
  // (a flip-flop's asynchronous control its circuit ties high, #3975: left out of its digital model, its generic false,
  // its port the constant; its supply's + or its net's default, nothing else driving it)
  const high = (i) => (sources.has(i) ? sources.get(i) === lit('1') : i != null && !gatesOut.has(i) && !icOut.has(i) && !contacts.has(i) && !linked.has(i) && !sw?.has(i) && pullOf(i) === '1');
  for (const inst of insts) inst.unused = new Set((inst.d.controls || []).filter((c) => high(netOf(inst.p.id, inst.d.pins.find((q) => pinPort(q) === c.port).n))).map((c) => c.port));
  const instIns = insts.map((inst) => icPorts(inst.d).filter((q) => q.dir === 'in').map((q) => [q.bit == null ? pinPort(q) : pinKey(q), inst.unused.has(pinPort(q)) ? lit('1') : ref(netOf(inst.p.id, q.n))]));
  const supply = (inst) => (inst.d.kind === 'model' ? [] : [...supplyPinsOf(inst.d).vcc.map((q) => [pinPort(q), lit('1')]), ...supplyPinsOf(inst.d).gnd.map((q) => [pinPort(q), lit('0')])]);
  const assigns = [];
  while (queue.length) { const i = queue.shift(); assigns.push([name.get(i), exprOf(i)]); }
  const instOut = insts.flatMap((inst) => [...inst.outs.values()]);
  const sigs = [...name.values(), ...instOut];
  // (a module part's output bit no net reads, #6839: a signal of its own, a vector's bit never open)
  const spare = [];
  const outOf = (inst, q) => inst.outs.get(q.n) ?? (q.bit == null ? (V ? 'open' : '') : spare[spare.push(outName(inst, q)) - 1]);
  const instLines = insts.map((inst, k) => {
    const map = joinBits([...instIns[k], ...inst.d.pins.filter((q) => q.dir === 'out' || q.dir === 'oc').map((q) => [q.bit == null ? pinPort(q) : pinKey(q), outOf(inst, q)]), ...supply(inst)], V ? 'vhdl' : 'verilog', inst.d.vectors);
    const gen = (inst.d.controls || []).map((c) => [c.generic, !inst.unused.has(c.port)]);
    const gmap = !gen.length ? '' : V ? `generic map (${gen.map(([g, u]) => `${g} => ${u}`).join(', ')}) ` : `#(${gen.map(([g, u]) => `.${g}(${u ? 1 : 0})`).join(', ')}) `;
    return V ? `${inst.name} : entity work.${entityOf(inst.d)} ${gmap}port map (${map.map(([a, b]) => `${a} => ${b}`).join(', ')});` : `${entityOf(inst.d)} ${gmap}${inst.name} (${map.map(([a, b]) => `.${a}(${b})`).join(', ')});`;
  });
  const all = [...sigs, ...spare];
  const decl = all.length ? [V ? `signal ${all.join(', ')} : std_logic;` : `wire ${all.join(', ')};`] : [];
  const body = [...assigns.map(([n, e]) => (V ? `${n} <= ${e};` : `assign ${n} = ${e};`)), ...instLines, ...lampLines];
  return { decl, body };
}
