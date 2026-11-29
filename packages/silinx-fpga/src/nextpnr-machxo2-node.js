// Silinx toolchain - nextpnr-machxo2 and ecppack in Node (#6184): io.nextpnr.machxo2 for the MachXO2's and MachXO3's back end,
// from YoWASP's package (@yowasp/nextpnr-machxo2, an optional dependency: about 170 MB, its two chip databases), loaded on
// its first use.
import { machxo2Io } from './nextpnr-machxo2-io.js';

/** io.nextpnr.machxo2 in this process: { run(args, files, onLine) -> files, pack(config) -> Uint8Array }. */
export const nextpnrMachxo2Node = () => machxo2Io(async () => {
  try {
    return await import('@yowasp/nextpnr-machxo2');
  } catch (e) {
    if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
    throw new Error('nextpnr-machxo2 is not installed: npm install @yowasp/nextpnr-machxo2');
  }
});
