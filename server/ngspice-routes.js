// The route of ngspice (#5386) for the interface of the server editions: a circuit's netlist (core/circuit-spice.js's,
// written by its Try it) run by the server's ngspice (server/ngspice.js: downloaded on first use, in a worker thread of its
// own). Answers its result, its errors and what the server said (its download). A netlist of Silinx's own only (#6243):
// its title, then only the cards core/circuit-spice.js writes (comments, the elements R, C, D, V, I and B, .model, .tran,
// .end); no control script (a first line *ng_script), no control block nor command (.control, alias, shell, source,
// set…), no file read (.include, .lib).
import { runNgspice } from './ngspice.js';

const SCRIPT = /^\s*\*\s*ng_script/i;
const CARD = /^\s*(?:$|\*|[RCDVIB]\w*\s|\.(?:model|tran)\s|\.end\s*$)/i;

/** Why a netlist is not one of Silinx's own (its line said), or null. */
export function netlistRefusal(netlist) {
  const lines = netlist.split(/\r?\n/);
  if (SCRIPT.test(lines[0])) return 'netlist: a circuit\'s own, not an ngspice script (*ng_script)';
  const k = lines.findIndex((l, i) => i > 0 && !CARD.test(l));
  return k < 0 ? null : `netlist: a circuit's own (its elements R, C, D, V, I, B, .model, .tran, .end; no control command, .control, .include nor .lib): line ${k + 1}, '${lines[k].trim().slice(0, 40)}'`;
}

export function registerNgspiceRoutes(api, { wrap, projects: P }) {
  api.post('/ngspice', wrap(async req => {
    const netlist = req.body?.netlist;
    if (typeof netlist !== 'string' || !netlist.trim()) throw new P.HttpError(400, 'netlist: a SPICE netlist');
    const refused = netlistRefusal(netlist);
    if (refused) throw new P.HttpError(400, refused);
    const said = [];
    const r = await runNgspice(netlist, { log: line => said.push(line) });
    return { ...r, said };
  }));
}
