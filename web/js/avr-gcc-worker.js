// Arduino's avr-gcc in the browser edition's Web Worker (#5934; the page's side: web/js/avr-gcc-browser.js): the package
// @silinx/avr-gcc pinned (core/avr-gcc-pin.js), its tarball (11 MB: the tools, the sysroot, the Arduino core) downloaded by
// the first sketch's build from npm's registry, its SHA-512 checked, kept in Cache Storage; its files in memory, read by the
// package's driver (packages/silinx-avr-gcc/src), each tool a WebAssembly instance of its own, as the local server runs them
// (server/avr-gcc.js). In a worker: the tools' modules are run from their text, which the page's policy does not allow.
import { checkIntegrity, untgz } from '/core/tgz.js';
import { scriptFunction } from '/core/trusted-types.js';
import { AVR_GCC } from '/core/avr-gcc-pin.js';
import { createAvrGcc } from '/packages/silinx-avr-gcc/src/index.js';
import { buildTryProgram } from '/core/try-c-build.js';   // (Try it's program, #6592: bundled in the single-file edition's worker)

const AVR_GCC_CACHE = 'silinx-avr-gcc';
const openCache = async () => { try { return globalThis.caches ? await caches.open(AVR_GCC_CACHE) : null; } catch { return null; } };   // (an opaque origin throws)

let shared = null;
// the worker's toolchain (createAvrGcc's over the tarball's files): kept, or downloaded (log says so), checked and kept
function workerAvrGcc({ log = () => {}, fetchFn = fetch } = {}) {
  shared ??= (async () => {
    const cache = await openCache();
    let bytes = null;
    const kept = await cache?.match(AVR_GCC.url).catch(() => null);
    if (kept) {
      bytes = new Uint8Array(await kept.arrayBuffer());
      try { await checkIntegrity(bytes, AVR_GCC.integrity); } catch { bytes = null; await cache.delete(AVR_GCC.url).catch(() => {}); }
    }
    if (!bytes) {
      log(`avr-gcc: downloading ${AVR_GCC.package} ${AVR_GCC.version} (about ${AVR_GCC.mb} MB, once: Arduino's compiler for the sketches) from npm's registry…`);
      let response;
      try { response = await fetchFn(AVR_GCC.url); } catch (e) { throw new Error(`Arduino's compiler (${AVR_GCC.package}) could not be downloaded from ${AVR_GCC.url} (${e.message}): connect to the Internet once`); }
      if (!response.ok) throw new Error(`Arduino's compiler (${AVR_GCC.package}) could not be downloaded from ${AVR_GCC.url} (HTTP ${response.status})`);
      bytes = new Uint8Array(await response.arrayBuffer());
      try { await checkIntegrity(bytes, AVR_GCC.integrity); } catch { throw new Error(`${AVR_GCC.package} downloaded from ${AVR_GCC.url}: its SHA-512 is not the one pinned: not used`); }
      await cache?.put(AVR_GCC.url, new Response(bytes)).catch(() => {});
      log(`avr-gcc: ${AVR_GCC.package} ${AVR_GCC.version} kept in this browser.`);
    }
    const files = await untgz(bytes);
    return createAvrGcc({ read: (p) => files[`dist/${p}`] ?? null, scriptFunction });
  })();
  shared.catch(() => { shared = null; });
  return shared;
}

// a build asked for: { id, files, main, board } -> { id, result } (buildSketch's), { id, line } for each line of the download,
// { id, error }; with a harness, Try it's program (#6592: core/try-c-build.js, its ELF)
self.onmessage = async ({ data: { id, files, main, board, harness } }) => {
  try {
    const gcc = await workerAvrGcc({ log: (line) => self.postMessage({ id, line }) });
    const result = harness ? await buildTryProgram(gcc, { files, main, board, harness }) : await gcc.buildSketch({ files, main, board });
    self.postMessage({ id, result });
  } catch (e) { self.postMessage({ id, error: e.message }); }
};
