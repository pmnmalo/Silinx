// Silinx's XC16 in the browser edition's Web Worker (#7813; the page's side: web/js/xc16-browser.js): the package
// @silinx/xc16 pinned (core/xc16-pin.js), its tarball (4 MB: the tools, the device's database, the runtime, picolibc)
// downloaded by the first PIC24 build from npm's registry, its SHA-512 checked, kept in Cache Storage; its files in memory,
// read by the package's driver (packages/silinx-xc16/src), each tool a WebAssembly instance of its own, as the local
// server runs them (server/xc16-open.js), as avr-gcc's worker (web/js/avr-gcc-worker.js). In a worker: the tools' modules
// are run from their text, which the page's policy does not allow.
import { checkIntegrity, untgz } from '/core/tgz.js';
import { scriptFunction } from '/core/trusted-types.js';
import { XC16_OPEN } from '/core/xc16-pin.js';
import { createXc16 } from '/packages/silinx-xc16/src/index.js';

const XC16_CACHE = 'silinx-xc16';
const openCache = async () => { try { return globalThis.caches ? await caches.open(XC16_CACHE) : null; } catch { return null; } };   // (an opaque origin throws)

let shared = null;
// the worker's toolchain (createXc16's over the tarball's files): kept, or downloaded (log says so), checked and kept
function workerXc16({ log = () => {}, fetchFn = fetch } = {}) {
  shared ??= (async () => {
    const cache = await openCache();
    let bytes = null;
    const kept = await cache?.match(XC16_OPEN.url).catch(() => null);
    if (kept) {
      bytes = new Uint8Array(await kept.arrayBuffer());
      try { await checkIntegrity(bytes, XC16_OPEN.integrity); } catch { bytes = null; await cache.delete(XC16_OPEN.url).catch(() => {}); }
    }
    if (!bytes) {
      log(`xc16: downloading ${XC16_OPEN.package} ${XC16_OPEN.version} (about ${XC16_OPEN.mb} MB, once: the PIC24's and dsPIC33's C compiler) from npm's registry…`);
      let response;
      try { response = await fetchFn(XC16_OPEN.url); } catch (e) { throw new Error(`Silinx's XC16 (${XC16_OPEN.package}) could not be downloaded from ${XC16_OPEN.url} (${e.message}): connect to the Internet once`); }
      if (!response.ok) throw new Error(`Silinx's XC16 (${XC16_OPEN.package}) could not be downloaded from ${XC16_OPEN.url} (HTTP ${response.status})`);
      bytes = new Uint8Array(await response.arrayBuffer());
      try { await checkIntegrity(bytes, XC16_OPEN.integrity); } catch { throw new Error(`${XC16_OPEN.package} downloaded from ${XC16_OPEN.url}: its SHA-512 is not the one pinned: not used`); }
      await cache?.put(XC16_OPEN.url, new Response(bytes)).catch(() => {});
      log(`xc16: ${XC16_OPEN.package} ${XC16_OPEN.version} kept in this browser.`);
    }
    const files = await untgz(bytes);
    return createXc16({ read: (p) => files[`dist/${p}`] ?? null, scriptFunction });
  })();
  shared.catch(() => { shared = null; });
  return shared;
}

// a build asked for: { id, steps, work } (core/xc16-open-build.js openXc16Steps' steps, the files: path → text or bytes)
// -> { id, result: { code, log, out } } (its tools' lines, the out/ files made), { id, line } for each line of the download,
// { id, error }
self.onmessage = async ({ data: { id, steps, work } }) => {
  try {
    const xc16 = await workerXc16({ log: (line) => self.postMessage({ id, line }) });
    const lines = [];
    let files = { ...work, 'out/.keep': new Uint8Array() }, code = 0;
    for (const s of steps) {
      const r = await xc16.run(s.tool, s.args, files);
      if (r.log) lines.push(r.log);
      files = r.work;
      if (r.code !== 0) { code = 1; break; }
    }
    const out = Object.fromEntries(Object.entries(files).filter(([p]) => p.startsWith('out/') && p !== 'out/.keep'));
    self.postMessage({ id, result: { code, log: lines.join('\n'), out } });
  } catch (e) { self.postMessage({ id, error: e.message }); }
};
