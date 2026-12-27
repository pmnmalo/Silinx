// Compile PS Program in the browser edition (#5904): the job of web/js/api-local.js's psProgram, as the local server's
// (server/zynq-ps-compile.js) with clang and lld in WebAssembly in place of arm-none-eabi-gcc (core/zynq-ps-clang.js, run
// in the flow's worker: web/js/clang-browser.js). The same refusals before it starts (core/zynq-ps-compile.js
// psNodeOfProject, psProgram), the same lines (its first and its last, psStartLine and psDoneLine), its errors and warnings
// by the project's file and line, its ELF checked (psElf) and kept with the browser's build (build/nodes/<id>/ps/out/
// <id>.elf), the record of what it was compiled from beside it (built-from.json, #4690), its boot image (BOOT.bin, #4692), with its bitstream when it is
// up to date (`bitEntry`); in a workspace folder, written there too.
import { benchFileOf } from '../../core/bench-doc.js';
import { withBenchDevices } from '../../core/bench-shape.js';
import { otherDevice, otherPsBuild } from '../../core/device-identity.js';
import { psBuildDir, psDoneLine, psElf, psFileOf, psNodeOfProject, psProgramIrq, psRecord, psRecordPath, psStartLine } from '../../core/zynq-ps-compile.js';
import { nodePs } from '../../core/zynq-ps-clocks.js';
import { CLANG_LLVM, psClangMessages, psClangSteps, psClangTree } from '../../core/zynq-ps-clang.js';

const TOOL = 'clang';
const BY = `clang and lld (LLVM ${CLANG_LLVM.replace(/^llvmorg-/, '')}, in WebAssembly) in this browser`;
// (the flow's worker, loaded with the first run: a test gives its own)
const runBrowserClang = (o) => import('./open-flow-browser.js').then((m) => m.runBrowserClang(o));

/**
 * psProgram(name, node) for the browser edition: { job } once its checks pass, else throws their message, as the
 * server's route answers. `store()` the project storage in use, `load(name)` the project read, its one device's board from its bench, `addJob(job)` and `jobId()` api-local's, `buildOf(name)`
 * this session's build, `bitEntry(name, id)` the device's entry of its build plan and `buildFile(name, path)` a build's file, `run` the tools' runner (runBrowserClang, clang's or ld.lld's step; a test's).
 */
export function localPsProgram({ store, load = (name) => store().load(name), addJob, jobId, buildOf, bitEntry = async () => null, buildFile = async () => undefined, run = runBrowserClang }) {
  return async (name, node = null) => {
    const st = store(), p = await load(name);
    const paths = Object.keys(p.files), sys = benchFileOf(paths);
    // (the project read with its bench's devices, #7925: what it is, its bench's)
    const r = psNodeOfProject(name, withBenchDevices(p.json, sys ? p.files[sys] : null), paths, sys ? { [sys]: p.files[sys] } : {}, node, TOOL);
    if (r.error) throw new Error(r.error);
    const prog = await psProgramIrq(r.node, paths, (f) => p.files[f] ?? '');
    if (prog.error) throw new Error(prog.error);
    const job = addJob({ id: jobId(), kind: 'ps', project: name, status: 'running', lines: [], next: 0, error: null });
    const push = (l) => { job.lines.push(l); job.next = job.lines.length; };
    const ctl = new AbortController();
    job.cancel = () => ctl.abort();
    compile({ st, name, node: r.node, prog, files: p.files, push, signal: ctl.signal, buildOf, bitEntry, buildFile, run }).then(() => { job.status = 'ok'; }, (e) => {
      if (job.cancelled) { job.status = 'error'; job.error = 'cancelled by user'; return; }
      job.status = 'error';
      job.error = e.message;
    });
    return { job: job.id };
  };
}

/** The boot image of the last compile of the device `id`, for Download BOOT.bin: { bytes }, or { error }: none yet, or that of
 *  another device that had its name (#11362). `files` the project's paths, `read(path)` their text, `buildFile(path)` a build's. */
export async function lastBootImage(id, { files, read, buildFile }) {
  const { psBootPath } = await import('../../core/zynq-ps-boot.js'), at = psBootPath({ id }), bytes = await buildFile(at);
  if (!bytes) return { error: 'Download BOOT.bin: no boot image yet: compile the PS program first (Compile PS Program)' };
  const kept = await buildFile(psRecordPath({ id }));
  let record = null;
  try { record = JSON.parse(kept instanceof Uint8Array ? new TextDecoder().decode(kept) : kept); } catch { /* none */ }
  if (record?.part) {
    const { partIn } = await import('./bench-firmware-build.js');
    if (otherDevice(record, await partIn({ id }, files, read))) return { error: `Download BOOT.bin: ${otherPsBuild(at, id)}` };
  }
  return { bytes };
}

// the program compiled and linked, its messages and its ELF
async function compile({ st, name, node, prog, files, push, signal, buildOf, bitEntry, buildFile, run }) {
  const units = prog.units.map((f) => `src/${f.slice(prog.dir.length + 1)}`);
  push(psStartLine(node, prog, BY));
  // (each file compiled, then linked: the messages of all, by file and line; the first step that fails ends it)
  let tree = psClangTree(prog, files), text = '', failed = null;
  for (const { tool, args } of psClangSteps({ prog, units })) {
    const res = await run({ tool, args, tree, onLine: push, signal });
    if (!res.ok) throw new Error(`${tool} did not run: ${res.error}`);
    text += res.text;
    tree = res.files;
    if (res.code !== 0) { failed = { tool, code: res.code, text: res.text }; break; }
  }
  const { errors, warnings } = psClangMessages(text, (f) => psFileOf(f, '', prog), prog.memory);
  for (const l of [...errors, ...warnings]) push(l);
  if (failed) {
    if (!errors.length) push(`ERROR: ${failed.tool} failed (exit code ${failed.code}): ${failed.text.split('\n').filter((l) => l.trim()).slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    throw new Error(`its PS program did not compile (${errors.length || 1} error(s), ${warnings.length} warning(s))`);
  }
  const bytes = prog.elf.split('/').reduce((d, k) => d?.[k], tree);
  if (!(bytes instanceof Uint8Array)) throw new Error(`ld.lld made no ${prog.elf}`);
  const elf = psElf(bytes, prog.memory);
  if (elf.error) throw new Error(elf.error);
  const at = `${psBuildDir(node)}/${prog.elf}`;
  // (what it was compiled from: a run of the compiled program checks it, #4690)
  const record = JSON.stringify(await psRecord(prog, (f) => files[f]), null, 2) + '\n';
  const { bootBitstream, psBootImage, psBootLines, psBootPath } = await import('../../core/zynq-ps-boot.js');   // (with the first compile)
  let bit, why;
  try { ({ bit, why } = await bootBitstream(node, await bitEntry(name, node.id), (f) => buildFile(name, f))); } catch (e) { why = `whether its bitstream is up to date could not be read: ${e.message}`; }
  const boot = psBootImage({ elf, ps: nodePs(node), bit });
  delete buildOf(name).files[psBootPath(node)];   // (one of before, none now)
  for (const [f, data] of [[at, bytes], [psRecordPath(node), record], ...(boot.error ? [] : [[psBootPath(node), boot.bytes]])]) {
    buildOf(name).files[f] = data;
    if (st.kind === 'folder') await st.writeBuild(name, f, data).catch((e) => push(`WARNING: ${f} was not written into the workspace folder: ${e.message}`));
  }
  push(psDoneLine(node, at, elf, prog.memory));
  for (const l of psBootLines(node, boot, why)) push(l);
}
