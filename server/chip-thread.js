// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Check for a Chip off the server's thread (#11127): its simulations of a processor's design take seconds, and the MCP server
// answers its other calls meanwhile (as Verify's Yosys, packages/silinx-fpga/src/synth-open-node.js).
import { Worker } from 'node:worker_threads';

/** core/chip-checks.js chipResult(sources, top, options) from a worker thread, ended with it. (In a process that may not start
 *  threads, Node's permission model without --allow-worker: in the process.) */
export async function chipInThread(sources, top, options) {
  const plain = sources.map(({ path, lang, role, text, vhdl2008 }) => ({ path, lang, role, text, vhdl2008 }));
  if (process.permission?.has('worker') === false) return (await import('../core/chip-checks.js')).chipResult(plain, top, options);
  const thread = new Worker(new URL('./chip-worker.js', import.meta.url), { workerData: { sources: plain, top, options } });
  try {
    return await new Promise((resolve, reject) => {
      thread.on('message', m => (m.error ? reject(new Error(m.error)) : resolve(m.result)));
      thread.on('error', reject);
      thread.on('exit', code => reject(new Error(`the check's thread stopped (${code})`)));
    });
  } finally { thread.terminate(); }
}
