// Silinx toolchain - nextpnr-nexus and prjoxide in Node (#9212): io.nextpnr.crosslinknx for the Lattice Nexus's back end, from
// YoWASP's package (@yowasp/nextpnr-nexus, an optional dependency: about 52 MB, the LIFCL dies' chip database), loaded on its
// first use.
import { nexusIo } from './nextpnr-nexus-io.js';

/** io.nextpnr.crosslinknx in this process: { run(args, files, onLine) -> files, pack(fasm) -> Uint8Array }. */
export const nextpnrNexusNode = () => nexusIo(async () => {
  try {
    return await import('@yowasp/nextpnr-nexus');
  } catch (e) {
    if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
    throw new Error('nextpnr-nexus is not installed: npm install @yowasp/nextpnr-nexus');
  }
});
