// Silinx - Accellera's UVM library (#8665, IEEE 1800.2-2020; Apache-2.0): the Universal Verification Methodology's
// reference implementation, uvm-core's release 2020.3.1, which a SystemVerilog test bench uses as with any simulator
// (`include "uvm_macros.svh"`, `import uvm_pkg::*;`). Not in the repository nor the release's zip: the local server
// downloads its tarball once from its pinned address, checks its SHA-256 and keeps it (server/uvm-lib.js); the browser
// edition's site publishes it with its assets (assets/vendor/uvm/<UVM_RELEASE>/, the build's copy of the server's).
// Its sources are compiled with the design that uses them: uvm_pkg.sv through a file of Silinx's (UVM_PKG_PATH) that
// defines UVM_NO_DPI first (the library's C, its regular expressions and HDL access, left out), each of its files
// under the folder UVM_DIR, included by it alone (a source's `header`), its `include names read from its src/ folder (a
// source's `incdir`: packages/silinx-hdl/src/compile.js).
//
// Isomorphic ES module, no DOM.
import { untgz } from './tgz.js';

const TAG = '2020.3.1', COMMIT = '78c06547a2a0a29b3dc9dcafae62b75b2ff61544';
/** The release's name, the browser edition's folder of its tarball (a new release a new folder). */
export const UVM_RELEASE = `uvm-core-${TAG}`;
/** Its tarball: its file's name as kept and served, its address (Accellera's GitHub release) and its SHA-256. */
export const UVM_TARBALL = {
  file: `${UVM_RELEASE}.tar.gz`, url: `https://codeload.github.com/accellera-official/uvm-core/tar.gz/refs/tags/${TAG}`,
  sha256: 'f55bdbc02cc500d4a2f41b31bad127653289eb2073f806ce156fb82662b362b8', what: `Accellera's UVM library (uvm-core ${TAG}, IEEE 1800.2-2020)`,
};
export const PINNED = [
  { kind: 'tag', name: UVM_TARBALL.what, repo: 'accellera-official/uvm-core', tag: TAG, commit: COMMIT,
    update: 'core/uvm-lib.js: TAG, COMMIT and UVM_TARBALL.sha256 (the new tarball\'s), then THIRD-PARTY-NOTICES.md\'s section' },
  { kind: 'sha256', name: `${UVM_TARBALL.what}, its tarball`, url: UVM_TARBALL.url, sha256: UVM_TARBALL.sha256 },
];

/** The folder of the library's files among the design's sources, and Silinx's file that compiles uvm_pkg. */
const UVM_DIR = 'uvm';
export const UVM_PKG_PATH = `${UVM_DIR}/silinx_uvm_pkg.sv`;
const INCDIR = `${UVM_DIR}/src`;

/** Whether a source uses UVM: includes its macros or imports its package. */
export const usesUvm = text => /`include\s+"uvm_macros\.svh"|\bimport\s+uvm_pkg\s*::/.test(String(text ?? ''));

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

/** The library's files of its tarball's bytes, { path (under its release's folder: src/uvm_pkg.sv, LICENSE.txt): text };
 *  throws when they are not the pinned tarball's (its SHA-256). */
export async function uvmFiles(bytes) {
  const sha = hex(await crypto.subtle.digest('SHA-256', bytes));
  if (sha !== UVM_TARBALL.sha256) throw new Error(`${UVM_TARBALL.what}: its tarball is not the one Silinx expects (its SHA-256 ${sha}, not ${UVM_TARBALL.sha256})`);
  const files = await untgz(bytes), out = {};
  for (const [p, b] of Object.entries(files)) if (/^src\/|^(LICENSE|NOTICE)\.txt$/.test(p)) out[p] = new TextDecoder().decode(b);
  return out;
}

/** A design's sources with the library's before them when one of them uses it (usesUvm; once, a library's own source
 *  not asked), as Check Syntax, Simulate and the MCP's tools compile them (#8665); load: its files, uvmFiles's (the local
 *  server's server/uvm-lib.js uvmLibraryFiles, the page's web/js/uvm-load.js uvmLibrary), read only then. */
export async function withUvm(srcs, load) {
  if (srcs.some(s => s.path === UVM_PKG_PATH) || !srcs.some(s => s.role !== 'library' && usesUvm(s.text))) return srcs;
  return [...uvmSources(await load()), ...srcs];
}

/** The sources UVM adds to a design's ([{ path, text, role: 'library', incdir, header }]): Silinx's file compiling uvm_pkg,
 *  then the library's files, each included by it (header: not compiled alone; files: uvmFiles's). */
export function uvmSources(files) {
  if (files['src/uvm_pkg.sv'] == null) throw new Error(`${UVM_TARBALL.what}: no src/uvm_pkg.sv`);
  const lib = Object.entries(files).filter(([p]) => p.startsWith('src/'))
    .map(([p, text]) => ({ path: `${UVM_DIR}/${p}`, text, role: 'library', incdir: INCDIR, header: true }));
  return [{ path: UVM_PKG_PATH, text: '`define UVM_NO_DPI\n`include "uvm_pkg.sv"\n', role: 'library', incdir: INCDIR }, ...lib];
}
