// Silinx - where a bench's engines find their files and Workers (#8559, #8560): the local server serves them at root paths
// (/js/esp32-worker.js, /vendor/rp2040/…), which a page or a module Worker of the server resolves against its own address;
// the browser edition runs the bench in a Worker started from a Blob (web/js/bench-remote.js), whose address resolves no
// path, so its Workers are started from their embedded text and its files' folders are the site's assets, the page's
// addresses of them given to the bench's Worker.
//
//   assetBase('/vendor/micropython-wasm/', 'micropythonWasm')   // the folder's absolute URL, or null
//   workerFrom('/js/esp32-worker.js', globalThis.SILINX_ESP32_WORKER_SRC)
//
// Isomorphic ES module, no DOM; its Workers' addresses through the pages' Trusted Types policy (core/trusted-types.js).
import { scriptBlobUrl, trustedScriptUrl } from './trusted-types.js';

const httpOf = href => /^https?:/.test(href ?? '');

/** The absolute URL of a folder of files as a page or a Worker at `href` reaches it: the local server's `serverPath`
 *  ('/vendor/rp2040/'); in the browser edition (`layout`: its SILINX_ASSET_LAYOUT) the folder its key names under
 *  assets/ (a page opened from a file: the site's), null when it names none (the edition has no copy); null where `href`
 *  resolves no path (a Worker's Blob: the page gives it). */
export function assetBase(serverPath, key = null, { layout = globalThis.SILINX_ASSET_LAYOUT, href = globalThis.location?.href } = {}) {
  try {
    if (layout) return key && layout[key] ? new URL(`assets/${layout[key]}`, httpOf(href) ? href : layout.site).href : null;
    return httpOf(href) ? new URL(serverPath, href).href : null;
  } catch { return null; }
}

/** A Worker of `path` (a module of the local server's, '/js/esp32-worker.js'), or of its embedded text `src` (the browser
 *  edition's: a classic Worker from a Blob, as a page opened from a file can start, #512); throws, saying so, where neither
 *  is (a Worker's Blob address resolves no path). `WorkerOf`: the Worker class (a test's). */
export function workerFrom(path, src = null, { href = globalThis.location?.href, WorkerOf = globalThis.Worker } = {}) {
  if (src) return new WorkerOf(trustedScriptUrl(scriptBlobUrl(src)));
  if (!httpOf(href)) throw new Error(`${path} cannot be started here: its address is the local server's, and this page or Worker has none (${String(href).split(':')[0]}:)`);
  return new WorkerOf(trustedScriptUrl(new URL(path, href).href, { href }), { type: 'module' });
}
