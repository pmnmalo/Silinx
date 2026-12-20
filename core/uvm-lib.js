// Silinx - Accellera's UVM library (#8665, IEEE 1800.2-2020; Apache-2.0): the Universal Verification Methodology's
// reference implementation, uvm-core's release 2020.3.1, which a SystemVerilog test bench uses as with any simulator
// (`include "uvm_macros.svh"`, `import uvm_pkg::*;`). Not in the repository nor the release's zip: the local server
// downloads its tarball once from its pinned address, checks its SHA-256 and keeps it (server/uvm-lib.js); the browser
// edition's site publishes it with its assets (assets/vendor/uvm/<UVM_RELEASE>/, the build's copy of the server's).
// Its sources are compiled with the design that uses them: uvm_pkg.sv through a file of Silinx's (UVM_PKG_PATH) that
// defines UVM_HDL_NO_DPI first (the library's C for HDL access left out; its command line's, the run's plusargs, and
// its regular expressions' given by the simulator: packages/silinx-hdl/src/sv-dpi-builtin.js, #9140), each of its files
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
 *  server's server/uvm-lib.js uvmLibraryFiles, the page's web/js/uvm-load.js uvmLibrary), read only then. top: a run of
 *  that top (#9117: a simulation, the Check Syntax it starts with): the library only when its hierarchy uses it
 *  (hierarchyUsesUvm), else the sources that use it left out, as files outside the hierarchy, and nothing loaded. */
export async function withUvm(srcs, load, { top = null } = {}) {
  if (srcs.some(s => s.path === UVM_PKG_PATH)) return srcs;
  const users = srcs.filter(s => s.role !== 'library' && usesUvm(s.text));
  if (!users.length) return srcs;
  if (top && hierarchyUsesUvm(srcs, top) === false) return srcs.filter(s => !users.includes(s));
  return [...uvmSources(await load()), ...srcs];
}

const lc = s => String(s ?? '').toLowerCase();
const base = p => lc(String(p).split(/[\\/]/).pop());
// a source's text without its comments (a VHDL file's --, a Verilog file's // and /* */)
const uncommented = s => (/\.vhdl?$/i.test(s.path) || s.lang === 'vhdl' ? String(s.text ?? '').replace(/--.*$/gm, ' ')
  : String(s.text ?? '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' '));
const DECLARES = /\b(?:module|macromodule|program|interface|package|class|checker|entity)\s+(?:(?:body|automatic|static|virtual)\s+)*([A-Za-z_]\w*)/gi;

/** Whether the hierarchy of the top `top` uses UVM (#9117): a source of it (the top's, a source naming a module, package or
 *  class another declares, one a source of it includes) uses it (usesUvm); read by the sources' names, not compiled, so
 *  as the library is not loaded yet (a name written in a string counts too: then the library is loaded, as before);
 *  null when no source declares the top (a top this cannot tell: the library loaded). */
export function hierarchyUsesUvm(srcs, top) {
  const own = srcs.filter(s => s.role !== 'library').map(s => ({ s, text: uncommented(s) }));
  const decl = new Map();
  for (const f of own) for (const m of f.text.matchAll(DECLARES)) {
    const n = lc(m[1]);
    if (!decl.has(n)) decl.set(n, []);
    decl.get(n).push(f);
  }
  const queue = [...(decl.get(lc(top)) || [])], seen = new Set();
  if (!queue.length) return null;
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (usesUvm(f.s.text)) return true;
    for (const w of new Set(f.text.match(/[A-Za-z_]\w*/g) || [])) queue.push(...(decl.get(lc(w)) || []));
    for (const m of f.text.matchAll(/`include\s+"([^"]+)"/g)) queue.push(...own.filter(g => base(g.s.path) === base(m[1])));
  }
  return false;
}

/** A design's sources for a run of the top `top` (#9117): those of withUvm's, the library's with them, without the
 *  library nor the sources that use it when the top's hierarchy does not use it (a regression's other test benches). */
export function uvmForTop(srcs, top) {
  if (!srcs.some(s => s.path === UVM_PKG_PATH) || hierarchyUsesUvm(srcs, top) !== false) return srcs;
  return srcs.filter(s => !(s.role === 'library' && s.path.startsWith(`${UVM_DIR}/`)) && !usesUvm(s.text));
}

/** The sources UVM adds to a design's ([{ path, text, role: 'library', incdir, header }]): Silinx's file compiling uvm_pkg,
 *  then the library's files, each included by it (header: not compiled alone; files: uvmFiles's). */
export function uvmSources(files) {
  if (files['src/uvm_pkg.sv'] == null) throw new Error(`${UVM_TARBALL.what}: no src/uvm_pkg.sv`);
  const lib = Object.entries(files).filter(([p]) => p.startsWith('src/'))
    .map(([p, text]) => ({ path: `${UVM_DIR}/${p}`, text, role: 'library', incdir: INCDIR, header: true }));
  return [{ path: UVM_PKG_PATH, text: '`define UVM_HDL_NO_DPI\n`include "uvm_pkg.sv"\n', role: 'library', incdir: INCDIR }, ...lib];
}
