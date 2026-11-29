// Silinx toolchain - a worker thread of nextpnrXc7Node's runApart (nextpnr-xc7-node.js, #3825): nextpnr-himbaechel-xc7, one run.
//   in:  { args, files }        out: { line } … then { files } or { error }
// (workerData.module: the package's module to import, the installed one or the one the local server keeps, #6244)
import { parentPort, workerData } from 'node:worker_threads';
import { nextpnrIo } from './nextpnr-io.js';

const np = nextpnrIo(() => import(workerData?.module ?? '@silinx/nextpnr-himbaechel-xc7'), 'runNextpnrHimbaechelXilinx');
parentPort.on('message', async ({ args, files }) => {
  try { parentPort.postMessage({ files: await np.run(args, files, line => parentPort.postMessage({ line })) }); }
  catch (e) { parentPort.postMessage({ error: e?.message ?? String(e) }); }   // (never undefined: the parent's success, #4260)
});
