// Silinx toolchain - io.nextpnr.gowin of the Gowin's back end (#2303, open-flow-gowin.js) from YoWASP's WebAssembly package of
// nextpnr-himbaechel with Apicula's chip databases (@yowasp/nextpnr-himbaechel-gowin): nextpnr's run as the other
// micro-architectures' (nextpnr-io.js), and gowin_pack's, Silinx's JavaScript port (fpga/gowin/pack.js; the package's own runs
// in Python), on the device's database read from the package's resources. In Node (nextpnr-gowin-node.js) and in the browser's
// flow worker, each loading the package and reading its files its own way. nextpnr's chip database of the family is given to it
// corrected (#6847, fpga/gowin/chipdb-timing.js), as a file of the run: the package's files stay as they are. Another version of the
// package, or a database without the fault corrected there: nextpnr takes the package's own, as it is.
import { nextpnrIo } from './nextpnr-io.js';
import { apyculaDatabase, nextpnrChipdb } from './fpga/gowin/gowin-files.js';
import { correctedChipdb, FAULTY_VERSION } from './fpga/gowin/chipdb-timing.js';
import { loadChipdb } from './fpga/gowin/chipdb.js';
import { gowinPack } from './fpga/gowin/pack.js';

/** The package's resource parts' names: gen/<name>-resources.<n>.tar. */
export const gowinResourcePart = i => `gen/nextpnr-himbaechel-gowin-resources.${i}.tar`;

const CHIPDB = 'chipdb.bin';   // (nextpnr's chip database among a run's files)

/** io.nextpnr.gowin: { run(args, files, onLine) -> files, pack(routedJson, family, opts) -> the .fs text (opts: gowinPack's) }; load() resolves the package's
 *  module, readFile(path) the bytes of one of its files (a resource part), or null. */
export function gowinIo(load, readFile) {
  let pkg = null;
  const mod = async () => (pkg ||= await load());
  const { run } = nextpnrIo(mod, 'runNextpnrHimbaechelGowin');
  const part = i => readFile(gowinResourcePart(i));
  // nextpnr's chip database corrected, of the last family run alone (5 to 21 MB): { family, bytes }, bytes a promise, of null when
  // the package's own is to be used
  let last = null;
  async function chipdb(family) {
    if ((await mod()).version !== FAULTY_VERSION) return null;
    const own = await nextpnrChipdb(part, family);
    try { return correctedChipdb(own); } catch { return null; }   // (not the fault corrected: never a user's build stopped for it)
  }
  const databases = new Map();   // (each family's .msgpack.xz, read once; its Device decoded for each run: gowin_pack changes it)
  return {
    async run(args, files, onLine) {
      const family = args.find(a => a.startsWith('family='))?.slice('family='.length);
      if (last?.family !== family) {
        const mine = last = { family, bytes: family ? chipdb(family) : null };
        mine.bytes?.catch(() => { if (last === mine) last = null; });   // (tried again by the next run)
      }
      const db = await last.bytes;
      if (!db) return run(args, files, onLine);
      const { [CHIPDB]: _, ...out } = await run([...args, '--chipdb', CHIPDB], { ...files, [CHIPDB]: db }, onLine);
      return out;
    },
    async pack(routed, family, opts = {}) {
      await mod();   // (the package there first: downloaded on its first use)
      if (!databases.has(family)) databases.set(family, apyculaDatabase(part, family).catch(e => { databases.delete(family); throw e; }));
      const xz = await databases.get(family);
      return gowinPack(typeof routed === 'string' ? JSON.parse(routed) : routed, loadChipdb(xz), family, opts);
    },
  };
}
