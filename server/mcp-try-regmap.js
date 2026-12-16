// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A register map tried on the MCP server (try_it's `file` a .regs.json, #8654): its transactions stepped from its reset,
// as its editor's Try it panel steps them (web/js/regmap-try.js), through the same functions (core/regmap-try.js): each
// its accesses, its bytes on the bus, its strobes, the module's outputs after it. A map in error says why, as the panel
// does in the console.
import { clip, toolError, projectText } from './mcp-util.js';
import { readRegmap } from '../core/regmap.js';
import { prepareRegmapTry, regmapTryReset, regmapTryStep, regmapTryText, regmapTryOutputs, regmapBusName } from '../core/regmap-try.js';
import { MAX_CYCLES } from './mcp-simulate-drawing.js';

const pairs = (o) => Object.entries(o).map(([n, v]) => `${n}=${v}`).join(' ') || 'none';

/** The register map `file` of the project `name` tried by its `transactions` (core/regmap-try.js's); the tool's result. */
export async function tryRegmap(name, file, transactions) {
  if (!Array.isArray(transactions) || !transactions.length) throw toolError('transactions: a register map\'s, one object each, e.g. [{ "op": "write", "reg": "duty", "value": 165 }, { "op": "read", "reg": "count" }]');
  if (transactions.length > MAX_CYCLES) throw toolError(`transactions: at most ${MAX_CYCLES}`);
  const r = readRegmap(await projectText(name, file, `no register map '${file}' in the project '${name}'`));
  if (r.error) throw toolError(`${file}: ${r.error}`);
  const p = prepareRegmapTry(r.regmap);
  if (p.errors) throw toolError(['The register map cannot be tried: correct its errors first', ...p.errors.map((e) => `ERROR: ${e}`)].join('\n'));
  const { sim } = p;
  let st = regmapTryReset(sim);
  const base = file.split('/').pop();
  const lines = [`${base} on ${regmapBusName(sim.m)} from its reset (outputs ${pairs(regmapTryOutputs(sim, st))}), ${transactions.length} transaction(s):`];
  const warnings = [];
  const rows = transactions.map((tx, k) => {
    let x;
    try { x = regmapTryStep(sim, st, tx); } catch (e) { throw toolError(`transaction ${k}: ${e.message}`); }
    st = x.st;
    warnings.push(...x.step.warnings);
    lines.push(...x.step.warnings.map((w) => `WARNING: ${w}`), `transaction ${k}: ${regmapTryText(sim, x.step)}; outputs ${pairs(x.step.outputs)}`);
    return { transaction: k, ...x.step };
  });
  return { text: clip(lines.join('\n')), data: { project: name, file, kind: 'regmap', bus: sim.m.bus, warnings, transactions: rows, values: st.values }, isError: false };
}
