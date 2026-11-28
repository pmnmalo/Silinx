// Compile PS Program in the browser edition (#5904): the job of web/js/api-local.js's psProgram, as the local server's
// (server/zynq-ps-compile.js) with clang and lld in WebAssembly in place of arm-none-eabi-gcc (core/zynq-ps-clang.js, run
// in the flow's worker: web/js/clang-browser.js). The same refusals before it starts (core/zynq-ps-compile.js
// psNodeOfProject, psProgram), the same lines (its first and its last, psStartLine and psDoneLine), its errors and warnings
// by the project's file and line, its ELF checked (psElf) and kept with the browser's build (build/nodes/<id>/ps/out/
// <id>.elf, a Board project's build/ps/out/ps.elf; in a workspace folder, written there too).
import { isSystemFile } from '../../core/system-doc.js';
import { psBuildDir, psDoneLine, psElf, psFileOf, psNodeOfProject, psProgram, psStartLine } from '../../core/zynq-ps-compile.js';
import { CLANG_LLVM, psClangArgs, psClangMessages, psClangTree } from '../../core/zynq-ps-clang.js';

const TOOL = 'clang';
const BY = `clang and lld (LLVM ${CLANG_LLVM.replace(/^llvmorg-/, '')}, in WebAssembly) in this browser`;
// (the flow's worker, loaded with the first run: a test gives its own)
const runBrowserClang = (o) => import('./open-flow-browser.js').then((m) => m.runBrowserClang(o));

/**
 * psProgram(name, node) for the browser edition: { job } once its checks pass, else throws their message, as the
 * server's route answers. `store()` the project storage in use, `addJob(job)` and `jobId()` api-local's, `buildOf(name)`
 * this session's build, `run` the clang runner (runBrowserClang; a test's).
 */
export function localPsProgram({ store, addJob, jobId, buildOf, run = runBrowserClang }) {
  return async (name, node = null) => {
    const st = store(), p = await st.load(name);
    const paths = Object.keys(p.files), sys = paths.find(isSystemFile);
    const r = psNodeOfProject(name, p.json, paths, sys ? { [sys]: p.files[sys] } : {}, node, TOOL);
    if (r.error) throw new Error(r.error);
    const prog = psProgram(r.node, paths);
    if (prog.error) throw new Error(prog.error);
    const job = addJob({ id: jobId(), kind: 'ps', status: 'running', lines: [], next: 0, error: null });
    const push = (l) => { job.lines.push(l); job.next = job.lines.length; };
    const ctl = new AbortController();
    job.cancel = () => ctl.abort();
    compile({ st, name, node: r.node, prog, files: p.files, push, signal: ctl.signal, buildOf, run }).then(() => { job.status = 'ok'; }, (e) => {
      if (job.cancelled) { job.status = 'error'; job.error = 'cancelled by user'; return; }
      job.status = 'error';
      job.error = e.message;
    });
    return { job: job.id };
  };
}

// the program compiled and linked, its messages and its ELF
async function compile({ st, name, node, prog, files, push, signal, buildOf, run }) {
  const units = prog.units.map((f) => `src/${f.slice(prog.dir.length + 1)}`);
  push(psStartLine(node, prog, BY));
  const res = await run({ args: psClangArgs({ prog, units }), tree: psClangTree(prog, files), onLine: push, signal });
  if (!res.ok) throw new Error(`clang did not run: ${res.error}`);
  const { errors, warnings } = psClangMessages(res.text, (f) => psFileOf(f, '', prog));
  for (const l of [...errors, ...warnings]) push(l);
  if (res.code !== 0) {
    if (!errors.length) push(`ERROR: clang failed (exit code ${res.code}): ${res.text.split('\n').filter((l) => l.trim()).slice(-3).join(' ').slice(0, 300) || 'no message'}`);
    throw new Error(`its PS program did not compile (${errors.length || 1} error(s), ${warnings.length} warning(s))`);
  }
  const bytes = prog.elf.split('/').reduce((d, k) => d?.[k], res.files);
  if (!(bytes instanceof Uint8Array)) throw new Error(`clang made no ${prog.elf}`);
  const elf = psElf(bytes);
  if (elf.error) throw new Error(elf.error);
  const at = `${psBuildDir(node)}/${prog.elf}`;
  buildOf(name).files[at] = bytes;
  if (st.kind === 'folder') await st.writeBuild(name, at, bytes).catch((e) => push(`WARNING: ${at} was not written into the workspace folder: ${e.message}`));
  push(psDoneLine(node, at, elf));
}
