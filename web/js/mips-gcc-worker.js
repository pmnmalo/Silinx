// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The PIC32s' GCC in the browser edition's Web Worker (#11103; the page's side: web/js/mips-gcc-browser.js): the package
// @silinx/mips-gcc pinned (core/mips-gcc-pin.js), its tarball (10 MB: the tools, the sysroot) downloaded by the first build
// from npm's registry, its SHA-512 checked, kept in Cache Storage; its files in memory, read by the package's driver
// (packages/silinx-mips-gcc/src), each tool a WebAssembly instance of its own, as the local server runs them
// (server/mips-gcc.js), as msp430-elf-gcc's (web/js/msp430-gcc-worker.js).
import { checkIntegrity, untgz } from '/core/tgz.js';
import { scriptFunction } from '/core/trusted-types.js';
import { MIPS_GCC } from '/core/mips-gcc-pin.js';
import { createMipsGcc } from '/packages/silinx-mips-gcc/src/index.js';

const CACHE = 'silinx-mips-gcc';
const openCache = async () => { try { return globalThis.caches ? await caches.open(CACHE) : null; } catch { return null; } };   // (an opaque origin throws)

let shared = null;
// the worker's toolchain (createMipsGcc's over the tarball's files): kept, or downloaded (log says so), checked and kept
function workerMipsGcc({ log = () => {}, fetchFn = fetch } = {}) {
  shared ??= (async () => {
    const cache = await openCache();
    let bytes = null;
    const kept = await cache?.match(MIPS_GCC.url).catch(() => null);
    if (kept) {
      bytes = new Uint8Array(await kept.arrayBuffer());
      try { await checkIntegrity(bytes, MIPS_GCC.integrity); } catch { bytes = null; await cache.delete(MIPS_GCC.url).catch(() => {}); }
    }
    if (!bytes) {
      log(`mips-gcc: downloading ${MIPS_GCC.package} ${MIPS_GCC.version} (about ${MIPS_GCC.mb} MB, once: GNU GCC for the PIC32s' C programs) from npm's registry…`);
      let response;
      try { response = await fetchFn(MIPS_GCC.url); } catch (e) { throw new Error(`the PIC32 compiler (${MIPS_GCC.package}) could not be downloaded from ${MIPS_GCC.url} (${e.message}): connect to the Internet once`); }
      if (!response.ok) throw new Error(`the PIC32 compiler (${MIPS_GCC.package}) could not be downloaded from ${MIPS_GCC.url} (HTTP ${response.status})`);
      bytes = new Uint8Array(await response.arrayBuffer());
      try { await checkIntegrity(bytes, MIPS_GCC.integrity); } catch { throw new Error(`${MIPS_GCC.package} downloaded from ${MIPS_GCC.url}: its SHA-512 is not the one pinned: not used`); }
      await cache?.put(MIPS_GCC.url, new Response(bytes)).catch(() => {});
      log(`mips-gcc: ${MIPS_GCC.package} ${MIPS_GCC.version} kept in this browser.`);
    }
    const files = await untgz(bytes);
    return createMipsGcc({ read: (p) => files[`dist/${p}`] ?? null, scriptFunction });
  })();
  shared.catch(() => { shared = null; });
  return shared;
}

// a build asked for: { id, files, device, debug, extra (more flags of the compiler) } -> { id, result }
// (build's), { id, line } for each line of the download, { id, error }
self.onmessage = async ({ data: { id, files, device, debug, extra } }) => {
  try {
    const gcc = await workerMipsGcc({ log: (line) => self.postMessage({ id, line }) });
    self.postMessage({ id, result: await gcc.build({ files, device, debug, ...(extra ? { extra } : {}) }) });
  } catch (e) { self.postMessage({ id, error: e.message }); }
};
