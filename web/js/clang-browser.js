// clang and lld in the browser's editions (#5904): @silinx/clang-arm (pmnmalo/clang-arm: LLVM's clang and lld in
// WebAssembly, the ARM back end only, its sysroot compiler-rt's builtins and picolibc), run in the flow's worker
// (web/js/open-flow-worker.js) for Compile PS Program (core/zynq-ps-clang.js). Its bundle served by the local server (its
// URL), or its package from npm's registry at package-lock.json's version and SHA-512, downloaded once and kept by this
// browser (the published editions, as the iCE40's tools, web/js/nextpnr-ice40-browser.js).
import { ice40FromTarball } from './nextpnr-ice40-browser.js';

/** What clang-arm's package holds and its download's size (MB, compressed), the log's. */
const CLANG_TOOLS = 'clang and lld';
const CLANG_MB = 30;
const CLANG_CACHE = 'silinx-clang-arm';

let loaded = null;
const load = (where, log) => {
  const key = where.url || where;
  if (loaded?.key !== key) loaded = { key, mod: where.url ? ice40FromTarball(where, { log, tools: CLANG_TOOLS, mb: CLANG_MB, cache: CLANG_CACHE }) : import(where) };
  loaded.mod.catch(() => { if (loaded?.key === key) loaded = null; });
  return loaded.mod;
};

/**
 * clang or ld.lld (`tool`, its `args` after its name) on the file tree `tree` (@yowasp/runtime's): { code (its exit
 * code, 0 when it ended well), text (its messages), files (the tree after it) }. `where`: its bundle's URL or its
 * package's { url, integrity }; log(line) says its download.
 */
export async function runClangIn(where, args, tree, log = () => {}, tool = 'clang') {
  const { runClang, commands } = await load(where, log);
  if (tool !== 'clang' && tool !== 'ld.lld') throw new Error(`no tool ${tool} in @silinx/clang-arm`);
  let text = '';
  const dec = new TextDecoder();
  const out = (b) => { if (b) text += dec.decode(b, { stream: true }); };
  try {
    const opts = { stdout: out, stderr: out, decodeASCII: false };
    const files = await (tool === 'clang' ? runClang(['clang', ...args], tree, opts) : commands['ld.lld'](args, tree, opts));
    return { code: 0, text, files };
  } catch (e) {
    if (typeof e?.code === 'number' && e.files) return { code: e.code, text, files: e.files };
    throw e;
  }
}
