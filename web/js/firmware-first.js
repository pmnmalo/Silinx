// A microcontroller's firmware built before it runs, from the interface (#7787): Try it (the bench's, a device's) and Simulate
// Bench run a node's .hex, a build's output, not a file of the project's (the examples ship none): each node that runs
// whose firmware is not built or out of date (core/bench-plan.js firmwareFirst, by the record of its last build) is built
// first by its Build (web/js/bench-firmware-ui.js runNodeFirmware: the local server's job, or the page's own build in
// the browser edition), a console line saying so; a build that fails stops the run, its lines shown (#7946). The browser
// edition keeps the record of each build as the local server does (build/nodes/<id>/firmware/built-from.json), so it
// knows a source edited since.
import { S } from './app.js';
import { api } from './api.js';
import { uiLog, logError } from './console.js';
import { showCommandLines } from './messages.js';
import { filesState } from './state-files.js';
import { readBenchModel } from '/core/bench-doc.js';
import { systemBuildPlan, buildRecord, buildRecordPath, firmwareFirst, firmwareFirstLine } from '/core/bench-plan.js';
import { constraintsPaths, withNodePins } from '/core/bench-constraints.js';

// a file's hash as the local server's (server/bench-plan.js fileHashes: the first 16 hex digits of its SHA-256)
async function hashOf(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

// the files' hashes ({ path: hash, or null when it cannot be read })
async function hashesOf(files) {
  const out = {};
  for (const f of files) out[f] = await api.readFile(S.project.name, f).then(hashOf, () => null);
  return out;
}

/** The browser edition's plan of the System `sys`: its sources' hashes and each node's record read from the project
 *  (Program's too, #7787). */
export async function pagePlan(given) {
  const files = filesState.diskTree || [];
  // (each FPGA device's pins its constraints file's, as the local server's plan reads them, #5581, #7984)
  const cons = constraintsPaths(given).filter(f => files.includes(f));
  const sys = cons.length ? withNodePins(given, Object.fromEntries(await Promise.all(cons.map(async f => [f, await api.readFile(S.project.name, f).catch(() => '')])))).system : given;
  const first = systemBuildPlan(sys, { files });
  const records = {};
  for (const n of sys.nodes.filter(x => first.nodes.some(e => e.id === x.id && e.build))) {
    records[n.id] = await api.readFile(S.project.name, buildRecordPath(n)).then(t => JSON.parse(t), () => null);
  }
  // (an FPGA device's bitstream this session's build, not a file of the project, #7984)
  const built = [];
  const there = img => (api.buildFile ? api.buildFile(S.project.name, img).then(b => b !== undefined, () => false) : api.readFileBytes(S.project.name, img).then(() => true, () => false));
  for (const e of first.nodes.filter(x => x.programmer === 'jtag' && x.image && !files.includes(x.image))) if (await there(e.image)) built.push(e.image);
  return systemBuildPlan(sys, { files, records, exists: [...files, ...built], hashes: await hashesOf([...new Set(first.nodes.flatMap(e => e.sources))]) });
}

/** The record of the node `node`'s build in the page (`sources` its plan's), taken before it starts: written by
 *  writePageRecord once it succeeded (the browser edition's, as the local server's takeBuildRecord). */
export async function takePageRecord(node, image, sources) {
  return buildRecord({ ...node, firmware: node.firmware || image }, sources, await hashesOf(sources));
}

/** The node's record written (`record`: takePageRecord's). */
export const writePageRecord = (node, record) => api.writeFile(S.project.name, buildRecordPath(node), JSON.stringify(record, null, 2) + '\n');

/**
 * Before a run of the System document `file`: its microcontroller nodes `ids` (null: every one) whose firmware is not
 * built or out of date built first, a console line each (`Building uno's firmware first (no uno/blinky.hex yet)`);
 * whether the run goes on (false: a build failed, said). `reopen` false: the open document `file` not opened again (the
 * bench's Try it, its editor trying it, #7785).
 */
export async function buildFirmwareFirst(file, ids = null, { reopen = true } = {}) {
  let plan;
  try {
    if (api.standalone) {
      const sys = readBenchModel(await api.readFile(S.project.name, file), { path: file, project: S.project.name }).system;
      if (!sys) return true;
      plan = await pagePlan(sys);
    } else plan = await api.buildPlan(S.project.name);
  } catch { return true; }   // (no plan to read: the run says what it misses)
  const { runNodeFirmware } = await import('./bench-firmware-ui.js');
  for (const e of firmwareFirst(plan, ids)) {
    uiLog(firmwareFirstLine(e));   // (in the interface's language)
    if (!await runNodeFirmware(e.id, file, e.board, { reopen })) {
      // (its Build's lines shown, the console's filter turned to them: its errors by file and line listed before this one,
      // whatever task ran it, #7946)
      showCommandLines('impl');
      logError(`${e.id}: its firmware ${e.image} did not build: the run does not start`);
      return false;
    }
  }
  return true;
}
