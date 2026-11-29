// Silinx toolchain - io.nextpnr.machxo2 of the MachXO2's and MachXO3's back end (#6184, open-flow-machxo2.js) from YoWASP's
// WebAssembly package of nextpnr-machxo2 and Project Trellis's tools (@yowasp/nextpnr-machxo2): as the ECP5's
// (nextpnr-ecp5-io.js), nextpnr's run and ecppack's. In Node (nextpnr-machxo2-node.js) and in the browser's flow worker.
import { nextpnrIo } from './nextpnr-io.js';

/** io.nextpnr.machxo2: { run(args, files, onLine) -> files, pack(config) -> Uint8Array }; load() resolves the package's module. */
export function machxo2Io(load) {
  let pkg = null;
  const mod = async () => (pkg ||= await load());
  const { run } = nextpnrIo(mod, 'runNextpnrMachxo2');
  return {
    run,
    async pack(config) {
      const { runEcppack, Exit } = await mod();
      const lines = [];
      const out = bytes => { if (bytes) lines.push(new TextDecoder().decode(bytes)); };
      try {
        const files = await runEcppack(['routed.config', 'design.bit'], { 'routed.config': config }, { stdout: out, stderr: out, decodeASCII: false, fetchProgress: () => {} });
        return files['design.bit'];
      } catch (e) {
        throw e instanceof Exit ? new Error(`ecppack exited with code ${e.code}: ${lines.join('').trim()}`) : e;
      }
    },
  };
}
