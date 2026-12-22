// Silinx - ELK, the library that lays a schematic out (elkjs, 1.6 MB), loaded at its first use and not with the page
// (#9577): a module or a circuit drawn as a schematic, Rearrange Schematic, the RTL and the Technology Schematic. All of
// them wait for it here. The standalone Silinx.html has it inlined (scripts/build-standalone.mjs): its global, no fetch; the
// site's page loads it from its assets, by its SHA-256, and its service worker keeps it for offline use (web/js/sw.js).
import { trustedScriptUrl } from '/core/trusted-types.js';
import { assetBase } from '/core/worker-assets.js';

// (its class read as its script ends: the script sets the global ELK, as elk-api.js of schematic-view.js does)
const fetched = () => new Promise((resolve, reject) => {
  const src = `${assetBase('/vendor/elk/', 'elk')}elk.bundled.js`, s = document.createElement('script');
  const layout = globalThis.SILINX_ASSET_LAYOUT, sha = layout?.integrity?.[`${layout.elk}elk.bundled.js`];
  s.src = trustedScriptUrl(src);
  if (sha) s.integrity = sha;
  s.onload = () => resolve(globalThis.ELK);
  s.onerror = () => { s.remove(); reject(new Error(`cannot load ${src}`)); };
  document.head.appendChild(s);
});

let loading = null;
/** The page's ELK, one for all: loaded by the first call; a load that failed is tried again by the next one. */
export function loadElk() {
  loading ??= (globalThis.SILINX_STANDALONE && globalThis.ELK ? Promise.resolve(globalThis.ELK) : fetched()).then((Elk) => new Elk());
  loading.catch(() => { loading = null; });
  return loading;
}

/** ELK's layout, as core's drawings take it (graph => Promise of the graph laid out); undefined when it cannot be loaded:
 *  they then place the symbols in columns. */
export async function elkLayout() {
  try { const elk = await loadElk(); return (g) => elk.layout(g); } catch (e) { console.warn(`[schematic] ${e.message}: laid out without ELK`); return undefined; }
}
