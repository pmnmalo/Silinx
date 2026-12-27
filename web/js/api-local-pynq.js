// Write PYNQ Overlay in the browser edition (#9247, core/pynq-overlay.js), as the local server's (server/pynq-overlay.js): its job,
// its files in this session's build (a workspace folder's build/ too), and the four of them in a zip to download.
import { benchFileOf } from '../../core/bench-doc.js';
import { PYNQ_NAME, pynqNode, pynqOverlay } from '../../core/pynq-overlay.js';
import { browserCodec, createZip } from '../../core/zip.js';

/** pynqOverlay(name, node) for the browser edition: { job }, its `download` the zip; throws the refusal the server's route answers. */
export function localPynqOverlay({ store, load, addJob, jobId, buildOf, buildFile, bitEntry }) {
  return async (name, id = null) => {
    const { json, files } = await load(name), paths = Object.keys(files), bench = benchFileOf(paths);
    const { node, error } = pynqNode(name, json, paths, bench ? files[bench] : null, id);
    if (error) throw new Error(error);
    const job = addJob({ id: jobId(), kind: 'pynq', project: name, status: 'running', lines: [], next: 0, error: null });
    const push = (l) => { job.lines.push(l); job.next = job.lines.length; };
    push(`${PYNQ_NAME}: ${node.id}`);
    const write = async () => {
      const r = await pynqOverlay(node, { files: paths, text: async (f) => files[f] ?? '', entry: await bitEntry(name, node.id), read: (f) => buildFile(name, f) });
      if (r.error) throw new Error(r.error);
      const build = buildOf(name).files;
      for (const f of Object.keys(build)) if (f.startsWith(`${r.dir}/`)) delete build[f];
      for (const f of r.files) {
        build[`${r.dir}/${f.name}`] = f.data;
        if (store.kind === 'folder') await store.writeBuild(name, `${r.dir}/${f.name}`, f.data).catch((e) => push(`WARNING: ${f.name} was not written into the workspace folder: ${e.message}`));
      }
      const zip = await createZip(r.files.map((f) => ({ path: `${r.name}_pynq/${f.name}`, data: f.data })), browserCodec());
      job.download = { filename: `${r.name}_pynq.zip`, url: URL.createObjectURL(new Blob([zip], { type: 'application/zip' })) };
      for (const l of r.lines) push(l);
    };
    write().then(() => { job.status = 'ok'; }, (e) => { push(`ERROR: ${e.message}`); job.status = 'error'; job.error = e.message; });   // (as the server's job says it)
    return { job: job.id };
  };
}
