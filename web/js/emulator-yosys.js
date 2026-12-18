// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Yosys for the compiled engine (#8051 phase 6b: out of the Board Emulator, web/js/emulator.js): Try it's netlists,
// Verify's, an exercise's.
import { scriptBlobUrl, trustedScriptUrl } from '/core/trusted-types.js';

// Yosys for the compiled engine (core/compiled-sim.js netlistOf): the page's workers (the local server), or,
// in the browser edition, a worker of its own started from the site's assets (as the flow worker starts its)
let siteYosys = null;
/** run(args, files, onLine) -> Yosys's output files, for netlistOf. standalone: the browser edition. */
export async function emulatorYosys(standalone) {
  if (!standalone) return (await import('./yosys-client.js')).yosysBrowser;
  if (!siteYosys) {
    const [{ yosysPool }, { yosysBundleUrl }, { yosysWorkerSource }, { assetFetchSource }] = await Promise.all([import('./yosys-client.js'), import('./open-flow-browser.js'), import('/packages/silinx-fpga/src/index.js'), import('./asset-cache.js')]);
    const bundle = yosysBundleUrl();
    // (Yosys from the browser's Cache Storage, #967)
    const url = scriptBlobUrl(assetFetchSource() + yosysWorkerSource(bundle));
    siteYosys = yosysPool({ spawn: () => new Worker(trustedScriptUrl(url)), workers: 1 });   // (a classic worker: from file:// too, #512)
  }
  return siteYosys;
}
