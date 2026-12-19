// Silinx - Accellera's UVM library in the page (#8665): its tarball read once, when a design first uses it (core/uvm-lib.js
// withUvm), from the local server (/vendor/uvm/, server/uvm-lib.js: downloaded once and kept) or the browser edition's
// assets (assets/vendor/uvm/<release>/), checked by its SHA-256 (uvmFiles) and kept for the page's other runs.
import { UVM_TARBALL, uvmFiles } from '/core/uvm-lib.js';
import { assetBase } from '/core/worker-assets.js';

let files = null;
/** The library's files (uvmFiles's); throws, saying why, when its tarball cannot be read (then tried again next time). */
export function uvmLibrary() {
  files ??= (async () => {
    const base = assetBase('/vendor/uvm/', 'uvm');
    if (!base) throw new Error(`${UVM_TARBALL.what} is not in this edition: open the design with the local server`);
    const r = await fetch(new URL(UVM_TARBALL.file, base));
    if (!r.ok) throw new Error(`${UVM_TARBALL.what}: its tarball could not be read (${r.status})`);
    return uvmFiles(new Uint8Array(await r.arrayBuffer()));
  })().catch(e => { files = null; throw e; });
  return files;
}
