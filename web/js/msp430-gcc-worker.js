// TI's msp430-elf-gcc in the browser edition's Web Worker (#6648, phase 4b; the page's side: web/js/msp430-gcc-browser.js):
// the package @silinx/msp430-gcc pinned (core/msp430-gcc-pin.js), its tarball (7 MB: the tools, the sysroot, TI's
// support files) downloaded by the first build from npm's registry, its SHA-512 checked, kept in Cache Storage; its files
// in memory, read by the package's driver (packages/silinx-msp430-gcc/src), each tool a WebAssembly instance of its own,
// as the local server runs them (server/msp430-gcc.js), as avr-gcc's (web/js/avr-gcc-worker.js).
import { checkIntegrity, untgz } from '/core/tgz.js';
import { scriptFunction } from '/core/trusted-types.js';
import { MSP430_GCC } from '/core/msp430-gcc-pin.js';
import { createMsp430Gcc } from '/packages/silinx-msp430-gcc/src/index.js';

const CACHE = 'silinx-msp430-gcc';
const openCache = async () => { try { return globalThis.caches ? await caches.open(CACHE) : null; } catch { return null; } };   // (an opaque origin throws)

let shared = null;
// the worker's toolchain (createMsp430Gcc's over the tarball's files): kept, or downloaded (log says so), checked and kept
function workerMsp430Gcc({ log = () => {}, fetchFn = fetch } = {}) {
  shared ??= (async () => {
    const cache = await openCache();
    let bytes = null;
    const kept = await cache?.match(MSP430_GCC.url).catch(() => null);
    if (kept) {
      bytes = new Uint8Array(await kept.arrayBuffer());
      try { await checkIntegrity(bytes, MSP430_GCC.integrity); } catch { bytes = null; await cache.delete(MSP430_GCC.url).catch(() => {}); }
    }
    if (!bytes) {
      log(`msp430-gcc: downloading ${MSP430_GCC.package} ${MSP430_GCC.version} (about ${MSP430_GCC.mb} MB, once: TI's compiler for the LaunchPads' C programs) from npm's registry…`);
      let response;
      try { response = await fetchFn(MSP430_GCC.url); } catch (e) { throw new Error(`TI's MSP430 compiler (${MSP430_GCC.package}) could not be downloaded from ${MSP430_GCC.url} (${e.message}): connect to the Internet once`); }
      if (!response.ok) throw new Error(`TI's MSP430 compiler (${MSP430_GCC.package}) could not be downloaded from ${MSP430_GCC.url} (HTTP ${response.status})`);
      bytes = new Uint8Array(await response.arrayBuffer());
      try { await checkIntegrity(bytes, MSP430_GCC.integrity); } catch { throw new Error(`${MSP430_GCC.package} downloaded from ${MSP430_GCC.url}: its SHA-512 is not the one pinned: not used`); }
      await cache?.put(MSP430_GCC.url, new Response(bytes)).catch(() => {});
      log(`msp430-gcc: ${MSP430_GCC.package} ${MSP430_GCC.version} kept in this browser.`);
    }
    const files = await untgz(bytes);
    return createMsp430Gcc({ read: (p) => files[`dist/${p}`] ?? null, scriptFunction });
  })();
  shared.catch(() => { shared = null; });
  return shared;
}

// a build asked for: { id, files, device, debug, extra (the compiler's flags: Try it's -Dmain=…, #7082) } -> { id, result }
// (build's), { id, line } for each line of the download, { id, error }
self.onmessage = async ({ data: { id, files, device, debug, extra } }) => {
  try {
    const gcc = await workerMsp430Gcc({ log: (line) => self.postMessage({ id, line }) });
    self.postMessage({ id, result: await gcc.build({ files, device, debug, ...(extra ? { extra } : {}) }) });
  } catch (e) { self.postMessage({ id, error: e.message }); }
};
