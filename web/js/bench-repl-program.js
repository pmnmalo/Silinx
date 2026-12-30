// A MicroPython node's program written on its board over Web Serial, in the browser (#8945, docs/SPECIFICATION.md, Real
// boards): its Program in the browser edition, and in the local server's when the user chooses Web Serial for its board
// (the server does not see it, or has no arduino-cli). Its board's port asked for among its USB ids, then its raw REPL
// (core/raw-repl.js): its program as main.py, its folder's other .py files at their places, each read back and compared,
// the board soft-reset. Its lines in the run's log, as the local server's programming says them.
//
//   const ok = await programReplHere({ project, node, e, log });
import { api } from './api.js';
import { REPL_BAUD, replFiles, replUpload } from '/core/raw-repl.js';
import { serialTransport } from '/core/stk500.js';
import { movedProgrammer } from '/core/bench-usb.js';
import { portFilters, serialPortText, webSerialMissing } from '/core/serial-line.js';

/** The programmer's name, as the summary says it. */
export const REPL_WEB_PROGRAMMER = 'its raw REPL (Web Serial)';

/**
 * The program of the node `node` (its plan's entry `e`: its image, its sources) written on its board over Web Serial;
 * `log(line, cls)` the run's. Whether it ended well; its errors logged (`ERROR: <id>: …`).
 */
export async function programReplHere({ project, node, e, log, nav = globalThis.navigator, boards = null }) {
  const fail = why => { log(`ERROR: ${node.id}: ${why}`, 'err'); return false; };
  const missing = webSerialMissing(nav);
  if (missing) return fail(missing);
  if (!e?.image) return fail('it has no program (a .py of its folder, its Program)');
  const { files, skipped } = replFiles(node.id, e.image, e.sources);
  for (const p of skipped) log(`WARNING: ${node.id}: ${p} not written: its program ${e.image} is written as main.py`, 'warn');
  const data = [];
  try { for (const f of files) data.push({ name: f.name, data: new Uint8Array(await api.readFileBytes(project, f.path)) }); } catch (err) { return fail(err.message); }
  let port;
  try { port = await nav.serial.requestPort({ filters: portFilters(node) }); } catch (err) {
    return fail(err?.name === 'NotFoundError' ? 'no serial port chosen' : err.message);
  }
  const taken = boards?.take(node.id, port, serialPortText(port.getInfo?.()), movedProgrammer(node));   // (another device's of the run, #11752)
  if (taken) return fail(taken);
  const where = serialPortText(port.getInfo?.());
  log(`${node.id}: writing ${files.map(f => (f.name === 'main.py' ? `${f.path} as main.py` : f.name)).join(', ')} on ${where} over its raw REPL (${REPL_BAUD} baud, Web Serial).`);
  let t;
  try { t = await serialTransport(port, REPL_BAUD); } catch (err) { return fail(`${where} did not open: ${err.message}`); }
  try {
    await replUpload(t, data, { onFile: f => log(`${node.id}: ${f.name} written (${f.bytes} bytes, read back the same).`) });
    log(`${node.id}: the board soft-reset: MicroPython runs its main.py.`);
    return true;
  } catch (err) { return fail(err.message); } finally { await t.close().catch(() => {}); }
}
