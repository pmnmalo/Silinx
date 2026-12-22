// Silinx toolchain - io.nextpnr.gowin of the Gowin's back end (#2303, open-flow-gowin.js) from YoWASP's WebAssembly package of
// nextpnr-himbaechel with Apicula's chip databases (@yowasp/nextpnr-himbaechel-gowin): nextpnr's run as the other
// micro-architectures' (nextpnr-io.js), and gowin_pack's, Silinx's JavaScript port (fpga/gowin/pack.js; the package's own runs
// in Python), on the device's database read from the package's resources. In Node (nextpnr-gowin-node.js) and in the browser's
// flow worker, each loading the package and reading its files its own way. nextpnr's chip database of the family is given to it
// corrected (#6847, fpga/gowin/chipdb-timing.js), as a file of the run: the package's files stay as they are.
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
  const kept = (map, key, make) => {
    if (!map.has(key)) map.set(key, make().catch(e => { map.delete(key); throw e; }));
    return map.get(key);
  };
  const part = i => readFile(gowinResourcePart(i));
  const chipdbs = new Map();   // (each family's chip database of nextpnr, corrected once)
  async function chipdb(family) {
    const { version } = await mod();
    if (version !== FAULTY_VERSION) throw new Error(`nextpnr-himbaechel-gowin ${version}: Silinx corrects the chip databases of ${FAULTY_VERSION} only (#6847)`);
    return correctedChipdb(await nextpnrChipdb(part, family));
  }
  const databases = new Map();   // (each family's .msgpack.xz, read once; its Device decoded for each run: gowin_pack changes it)
  return {
    async run(args, files, onLine) {
      const family = args.find(a => a.startsWith('family='))?.slice('family='.length);
      if (!family) throw new Error('nextpnr-himbaechel-gowin: no --vopt family=');
      const db = await kept(chipdbs, family, () => chipdb(family));
      const { [CHIPDB]: _, ...out } = await run([...args, '--chipdb', CHIPDB], { ...files, [CHIPDB]: db }, onLine);
      return out;
    },
    async pack(routed, family, opts = {}) {
      await mod();   // (the package there first: downloaded on its first use)
      const xz = await kept(databases, family, () => apyculaDatabase(part, family));
      return gowinPack(typeof routed === 'string' ? JSON.parse(routed) : routed, loadChipdb(xz), family, opts);
    },
  };
}
