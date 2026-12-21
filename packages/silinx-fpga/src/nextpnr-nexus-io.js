// Silinx toolchain - io.nextpnr.crosslinknx of the Lattice Nexus's back end (#9212, open-flow-nexus.js) from YoWASP's
// WebAssembly package of nextpnr-nexus and Project Oxide's prjoxide (@yowasp/nextpnr-nexus): as the MachXO2's
// (nextpnr-machxo2-io.js), nextpnr's run and prjoxide's pack. In Node (nextpnr-nexus-node.js) and in the browser's flow worker.
import { nextpnrIo } from './nextpnr-io.js';

/** io.nextpnr.crosslinknx: { run(args, files, onLine) -> files, pack(fasm) -> Uint8Array }; load() resolves the package's module. */
export function nexusIo(load) {
  let pkg = null;
  const mod = async () => (pkg ||= await load());
  const { run } = nextpnrIo(mod, 'runNextpnrNexus');
  return {
    run,
    async pack(fasm) {
      const { runPrjoxide, Exit } = await mod();
      const lines = [];
      const out = bytes => { if (bytes) lines.push(new TextDecoder().decode(bytes)); };
      try {
        const files = await runPrjoxide(['pack', 'routed.fasm', 'design.bit'], { 'routed.fasm': fasm }, { stdout: out, stderr: out, decodeASCII: false, fetchProgress: () => {} });
        return files['design.bit'];
      } catch (e) {
        throw e instanceof Exit ? new Error(`prjoxide exited with code ${e.code}: ${lines.join('').trim()}`) : e;
      }
    },
  };
}
