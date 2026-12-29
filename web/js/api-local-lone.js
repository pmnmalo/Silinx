// What a Zynq device alone on its project's bench was last built from, in the browser edition (#4692; core/lone-build-record.js, as
// the local server's server/lone-zynq.js): kept with this session's build and in a workspace folder's build/, so Compile PS
// Program puts in the boot image only a bitstream made from the sources of now.
//
//   const r = await loneBuildRecord(name, { load, buildOf, buildFile, folder });   // null: another project
//   await r.start(say); …the build…; await r.done();   await r.entry();
import { benchFileOf } from '../../core/bench-doc.js';
import { textHashes } from '../../core/bench-plan-read.js';
import { LONE_RECORD, loneEntry, loneRecord, loneZynq } from '../../core/lone-build-record.js';
import { psBootPath } from '../../core/zynq-ps-boot.js';
import { removeOldOutputs } from './project-store.js';

/** The project `name`'s record, its sources read now: { start(say), done(), entry() }; null when its bench is not one Zynq's.
 *  `load(name)` its { json, files }, `buildOf(name)` this session's build, `buildFile(name, path)` a build's file, `folder()` the
 *  workspace folder's store, or null. */
export async function loneBuildRecord(name, { load, buildOf, buildFile, folder }) {
  const { json, files } = await load(name), paths = Object.keys(files), bench = benchFileOf(paths);
  const node = loneZynq(json, paths, bench ? files[bench] : null);
  if (!node) return null;
  const now = await loneRecord(json, node, { files: paths, hash: (fs) => textHashes(fs, (f) => files[f]) });
  return {
    // a build starts: the record and the boot image of before gone (one that stays in the folder said, `say`)
    async start(say) {
      const old = [LONE_RECORD, psBootPath(node)];
      for (const f of old) delete buildOf(name).files[f];
      if (folder()) await removeOldOutputs(folder(), name, old, say);
    },
    async done() {
      const text = JSON.stringify(now, null, 2) + '\n';
      buildOf(name).files[LONE_RECORD] = text;
      await folder()?.writeBuild(name, LONE_RECORD, text).catch(() => {});   // (not there: out of date, said so)
    },
    async entry() {
      const was = await buildFile(name, LONE_RECORD);
      return loneEntry(json, node, { was: was instanceof Uint8Array ? new TextDecoder().decode(was) : was ?? null, now, there: async (f) => !!(await buildFile(name, f))?.length });
    },
  };
}
