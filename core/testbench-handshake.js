// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Test Bench Wizard's handshake (#8696, the verification roadmap's phase 2, #8659): a bench at the transaction level,
// for a module that takes as many clock cycles as it needs behind a block-level handshake (Silinx HLS's ap_start /
// ap_done, a C function's hardware). Each vector is a transaction: its driver sets the inputs and raises the start, its
// monitor waits for the done (at most a number of cycles: a timeout) and reads the outputs then, an output with a valid
// port of its own (its *_ap_vld) when that port says it is valid; the bench's scoreboard (core/testbench.js) compares them
// with the expected values. The driver's and the monitor's lines are kept apart, as UVM's agents will take them (#8665).

export const HS_TIMEOUT = 1000;       // the cycles a transaction may take, by default
export const HS_MAX_TIMEOUT = 1000000;

const fold = s => s.toLowerCase();

/** The handshake a module's ports suggest: Silinx HLS's block protocol (ap_start, ap_done; ap_idle, ap_ready left
 *  unchecked; each output's *_ap_vld), or null. */
export function guessHandshake(ports) {
  const by = n => ports.find(p => fold(p.name) === n);
  const start = by('ap_start'), done = by('ap_done');
  if (!start || start.dir !== 'in' || !done || done.dir !== 'out') return null;
  const valid = {};
  for (const p of ports) {
    const m = /^(.+)_ap_vld$/i.exec(p.name);
    const o = m && p.dir === 'out' && p.width === 1 ? ports.find(q => q.dir === 'out' && fold(q.name) === fold(m[1])) : null;
    if (o) valid[o.name] = p.name;
  }
  const ignore = ['ap_idle', 'ap_ready'].map(by).filter(p => p?.dir === 'out').map(p => p.name);
  return { start: start.name, done: done.name, valid, ignore, timeoutCycles: HS_TIMEOUT };
}

/** A handshake checked against the module's ports and the bench's clock: { start, done, valid, ignore, timeout,
 *  control (the outputs it leaves out of the check) }; an Error with its message otherwise. */
export function handshakeOf(ports, hs, clock) {
  if (!clock) throw new Error('handshake: a clock is needed (the transactions are counted in its cycles)');
  const port = (n) => ports.find(p => p.name === n);
  const one = (n, dir, what) => {
    const p = port(n);
    if (!p || p.dir !== dir || p.width !== 1 || !['sl', 'slv', 'unsigned'].includes(p.kind)) throw new Error(`handshake: ${what} '${n}' is not a one-bit ${dir === 'in' ? 'input' : 'output'}`);
    return p;
  };
  const start = one(hs.start, 'in', 'the start'), done = one(hs.done, 'out', 'the done');
  if (fold(start.name) === fold(clock.port)) throw new Error('handshake: the start cannot be the clock');
  const valid = {};
  for (const [o, v] of Object.entries(hs.valid || {})) {
    if (!port(o) || port(o).dir !== 'out' || o === done.name) throw new Error(`handshake: '${o}' is no output to read when it is valid`);
    valid[o] = one(v, 'out', `${o}'s valid`).name;
  }
  const ignore = (hs.ignore || []).map(n => { if (!port(n) || port(n).dir !== 'out') throw new Error(`handshake: '${n}' is no output to leave unchecked`); return n; });
  const timeout = hs.timeoutCycles ?? HS_TIMEOUT;
  if (!(Number.isInteger(timeout) && timeout >= 1 && timeout <= HS_MAX_TIMEOUT)) throw new Error(`handshake: the timeout must be 1 to ${HS_MAX_TIMEOUT} cycles`);
  const control = new Set([done.name, ...Object.values(valid), ...ignore]);
  // (the start dropped once the transactions are done)
  const startOff = (lang) => (lang === 'vhdl' ? vhdlBitSet(start, '0') : `${start.name} = 0;`);
  return { start: start.name, done: done.name, valid, ignore, timeout, control, startOff };
}

// (a port's single bit as the language reads it: a std_logic, or a one-bit vector's; its level, a pulled line's 'H' a 1, #11184)
const vhdlBit = (p) => `to_X01(${p.kind === 'sl' ? p.name : `${p.name}(${p.desc === false ? p.left : p.right})`})`;
const vhdlBitSet = (p, v) => (p.kind === 'sl' ? `${p.name} <= '${v}';` : `${p.name} <= "${v}";`);

/** The bench's header lines for a handshake. */
export const handshakeHeader = (c, hs) => [
  `${c} Handshake: each vector a transaction: its inputs set and ${hs.start} raised, then ${hs.done} waited for (at most ${hs.timeout} cycle(s)),`,
  `${c} the outputs read at the falling edge ${hs.done} is high${Object.keys(hs.valid).length ? ` (${Object.entries(hs.valid).map(([o, v]) => `${o} when ${v} is`).join(', ')})` : ''}${hs.ignore.length ? `; ${hs.ignore.join(', ')} not checked` : ''}.`,
];

/**
 * A transaction's lines in VHDL (the driver, then the monitor): the vector's inputs already applied, `got` the checked
 * outputs' bits (`at` each output's offset in it, of NOUT bits) read when the done comes; `lost` true when it does not.
 */
export function vhdlTransaction(hs, { ports, clock, chk, NOUT, N, toBits }) {
  const p = n => ports.find(q => q.name === n);
  const slice = (o, at) => (o.width === 1 && o.kind === 'sl' ? `${N.got}(${NOUT - 1 - at})` : `${N.got}(${NOUT - 1 - at} downto ${NOUT - o.width - at})`);
  let at = 0;
  const reads = chk.map(o => { const r = { o, s: slice(o, at) }; at += o.width; return r; });
  const read = ({ o, s }) => `${s} := ${toBits(o)};`;
  return [
    `      -- the driver: ${hs.start} raised (held while the transactions follow one another)`,
    `      ${vhdlBitSet(p(hs.start), '1')}`,
    `      -- the monitor: ${hs.done} waited for, the outputs read then`,
    `      ${N.got} := (others => 'X');`,
    `      ${N.seen} := false;`,
    `      ${N.waited} := 0;`,
    `      while not ${N.seen} and ${N.waited} < ${hs.timeout} loop`,
    `        wait until falling_edge(${clock.port});`,
    `        ${N.waited} := ${N.waited} + 1;`,
    `        ${N.cyc} := ${N.cyc} + 1;`,
    ...reads.filter(r => hs.valid[r.o.name]).map(r => `        if ${vhdlBit(p(hs.valid[r.o.name]))} = '1' then ${read(r)} end if;`),
    `        ${N.seen} := ${vhdlBit(p(hs.done))} = '1';`,
    '      end loop;',
    `      if not ${N.seen} then`,
    `        report "vector " & integer'image(${N.k}) & ": no ${hs.done} within ${hs.timeout} cycle(s)" severity error;`,
    `        ${N.errors} := ${N.errors} + 1;`,
    '        exit;',
    '      end if;',
    ...reads.filter(r => !hs.valid[r.o.name]).map(r => `      ${read(r)}`),
  ];
}

/** The same in Verilog: `lost` set when the done does not come (the loop of vectors then ends). */
export function verilogTransaction(hs, { clock, chk, NOUT, N }) {
  let at = 0;
  const reads = chk.map(o => { const hi = NOUT - 1 - at, lo = NOUT - o.width - at; at += o.width; return { o, s: `${N.got}[${hi}${o.width > 1 || o.bus ? `:${lo}` : ''}]` }; });
  const read = ({ o, s }) => `${s} = ${o.name};`;
  return [
    `      // the driver: ${hs.start} raised (held while the transactions follow one another)`,
    `      ${hs.start} = 1;`,
    `      // the monitor: ${hs.done} waited for, the outputs read then`,
    `      ${N.got} = {${NOUT}{1'bx}};`,
    `      ${N.seen} = 0;`,
    `      ${N.waited} = 0;`,
    `      while (!${N.seen} && ${N.waited} < ${hs.timeout}) begin`,
    `        @(negedge ${clock.port});`,
    `        ${N.waited} = ${N.waited} + 1;`,
    `        ${N.cyc} = ${N.cyc} + 1;`,
    ...reads.filter(r => hs.valid[r.o.name]).map(r => `        if (${hs.valid[r.o.name]} === 1'b1) ${read(r)}`),
    `        ${N.seen} = (${hs.done} === 1'b1);`,
    '      end',
    `      if (!${N.seen}) begin`,
    `        $display("vector %0d: no ${hs.done} within ${hs.timeout} cycle(s)", ${N.k});`,
    `        ${N.errors} = ${N.errors} + 1;`,
    `        ${N.lost} = 1;`,
    '      end',
    ...reads.filter(r => !hs.valid[r.o.name]).map(r => `      ${read(r)}`),
  ];
}
