// Silinx toolchain - the Lattice Nexus's constraints, PDC (#9212), Lattice Radiant's physical constraints as nextpnr-nexus
// reads them (its nexus/pdc.cc): a format of constraints.js's model.
//   ldc_set_location -site {E13} [get_ports {clk}]                                  a port's pin
//   ldc_set_port -iobuf {IO_TYPE=LVCMOS33 PULLMODE=UP DRIVE=8 SLEWRATE=SLOW} [get_ports {led[0]}]   its I/O standard and the rest
//   create_clock -name {clk} -period 83.333 [get_ports clk]                          a clock's period, in ns
//   ldc_set_sysconfig {MASTER_SPI_PORT=DISABLE}                                      the board's, kept as it is (the model's `other`)
// '#' starts a comment, ';' ends a command. The names are nextpnr's (led[0]), as the LPF's. Another command throws, naming
// its line: nextpnr-nexus stops at it ('Unsupported PDC command').
import { byName, periodNs, setByName } from './ucf.js';
import { words } from './xdc.js';

const PULLS = { UP: 'up', DOWN: 'down', NONE: null, KEEPER: 'keeper' };
const PULL_MODE = { up: 'UP', down: 'DOWN', keeper: 'KEEPER' };
const KEPT = ['ldc_set_sysconfig'];
const notPdc = cmd => `${cmd}: not a PDC command nextpnr-nexus applies (ldc_set_location, ldc_set_port, create_clock, ldc_set_sysconfig)`;

// the ports of [get_ports …]: its names (braced or not); null when the object is not ports
function portsOf(w) {
  if (w?.kind !== '[') return null;
  const [cmd, ...args] = words(w.text);
  if (cmd?.text !== 'get_ports') return null;
  return args.flatMap(a => (a.kind === '{' ? a.text.trim().split(/\s+/) : [a.text])).filter(Boolean);
}

// one command (its words): the model changed, or a throw
function command(m, ws, text, set, fail) {
  const [cmd, ...args] = ws;
  if (cmd.text === 'ldc_set_location') {
    const k = args.findIndex(a => a.text === '-site');
    const site = args[k + 1]?.text?.trim(), ports = portsOf(args[k + 2]);
    if (k < 0 || !site || !ports?.length) fail('ldc_set_location needs -site {<pin>} and [get_ports {<port>}]');
    for (const p of ports) set(p, { loc: site.toUpperCase() });
  } else if (cmd.text === 'ldc_set_port') {
    const k = args.findIndex(a => a.text === '-iobuf');
    const ports = portsOf(args[k + 2]);
    if (k < 0 || !args[k + 1] || !ports?.length) fail('ldc_set_port needs -iobuf {KEY=VALUE …} and [get_ports {<port>}]');
    const attrs = {};
    for (const kv of args[k + 1].text.trim().split(/\s+/).filter(Boolean)) {
      const [key, v] = kv.split('=');
      if (!v) fail(`ldc_set_port: ${kv} is not KEY=VALUE`);
      const K = key.toUpperCase();
      if (K === 'IO_TYPE') attrs.iostandard = v.toUpperCase();
      else if (K === 'PULLMODE') {
        if (!(v.toUpperCase() in PULLS)) fail(`PULLMODE=${v}: UP, DOWN, NONE or KEEPER`);
        attrs.pull = PULLS[v.toUpperCase()];
      } else if (K === 'DRIVE') attrs.drive = v;
      else if (K === 'SLEWRATE') {
        if (!/^(SLOW|MED|FAST)$/i.test(v)) fail(`SLEWRATE=${v}: SLOW, MED or FAST`);
        attrs.slew = v.toUpperCase();
      } else attrs.pdc = { ...attrs.pdc, [K]: v };
    }
    for (const p of ports) set(p, attrs);
  } else if (cmd.text === 'create_clock') {
    let period = null, name = null, ports = null;
    for (let k = 0; k < args.length; k++) {
      const a = args[k];
      if (a.text === '-period') period = Number(args[++k]?.text);
      else if (a.text === '-name') name = args[++k]?.text;
      else if (a.kind === '[') ports = portsOf(a);
      else fail(`create_clock: ${a.text} is not one of its arguments (-period, -name, [get_ports …])`);
    }
    if (!(period > 0)) fail('create_clock needs -period, in ns');
    if (!ports?.length) fail('create_clock needs [get_ports {<port>}]');
    for (const p of ports) m.clocks.push({ net: p, period, ...(name ? { name } : {}) });
  } else if (KEPT.includes(cmd.text)) m.other.push(text);
  else fail(notPdc(cmd.text));
}

function readPdc(text) {
  const m = { assignments: {}, netStatements: [], clocks: [], other: [] };
  String(text).split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    const fail = msg => { throw new Error(`line ${line}: ${msg}`); };
    const set = (net, attrs) => {
      m.netStatements.push({ net, attrs: { ...attrs }, line });
      setByName(m.assignments, net, { ...byName(m.assignments, net), ...attrs });
    };
    for (const part of raw.split(';')) {
      const cmd = part.trim();
      if (cmd.startsWith('#')) break;
      if (!cmd) continue;
      let ws;
      try { ws = words(cmd); } catch (e) { fail(e.message); }
      command(m, ws, cmd, set, fail);
    }
  });
  return m;
}

const braced = s => `{${s}}`;
function writePdc({ assignments = {}, clocks = [], other = [] }) {
  const lines = [...other];
  for (const [net, a] of Object.entries(assignments)) {
    if (a?.loc) lines.push(`ldc_set_location -site ${braced(a.loc)} [get_ports ${braced(net)}]`);
    const attrs = [a?.iostandard && `IO_TYPE=${a.iostandard}`, a?.pull !== undefined && `PULLMODE=${PULL_MODE[a.pull] || 'NONE'}`, a?.drive && `DRIVE=${a.drive}`,
      a?.slew && `SLEWRATE=${String(a.slew).toUpperCase()}`, ...Object.entries(a?.pdc || {}).map(([k, v]) => `${k}=${v}`)].filter(Boolean);
    if (attrs.length) lines.push(`ldc_set_port -iobuf ${braced(attrs.join(' '))} [get_ports ${braced(net)}]`);
  }
  for (const c of clocks) lines.push(`create_clock -name ${braced(c.name || c.net)} -period ${+periodNs(c.period).toFixed(6)} [get_ports ${braced(c.net)}]`);
  return lines.length ? `${lines.join('\n')}\n` : '';
}

export const PDC = { id: 'pdc', read: text => readPdc(text), write: writePdc };
