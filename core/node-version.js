// The Node.js Silinx needs (#7921): Yosys's WebAssembly uses the exception handling with exnref, which Node.js 22 runs
// from 22.19.0 (its src/node.cc turns V8's --experimental-wasm-exnref on), with its correctness fixes from 22.22.3
// (nodejs/node#62783), and Node.js 24 from 24.15.0 (V8's exnref shipped); Node.js 23 and 20 do not run it. These lines
// also have CVE-2024-27980's fix (18.20.2, 20.12.2). The CLI (bin/silinx.js: serve, mcp…) and the launchers refuse an
// older one with nodeVersionError's line; package.json's engines says the same.
//   nodeSupported('22.23.5') -> true      nodeVersionError(version) -> its line | null

/** The lowest version of each line that runs Silinx (the first of a line: from it on, every later line too). */
const NODE_MINIMUMS = Object.freeze([[22, 22, 3], [24, 15, 0], [25, 0, 0]]);
/** The versions needed, as said to the user and in package.json's engines. */
export const NODE_NEEDED = 'Node.js 22.22.3 or later on 22, or 24.15.0 or later';
export const NODE_ENGINES = '^22.22.3 || >=24.15.0';

const parse = v => String(v).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
const atLeast = (a, b) => { for (let i = 0; i < 3; i++) if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i]; return true; };

/** Whether this Node.js version ('22.23.5', 'v24.15.0') runs Silinx. */
export function nodeSupported(version) {
  const v = parse(version);
  const line = NODE_MINIMUMS.filter(m => m[0] <= v[0]).at(-1);
  if (!line) return false;
  // (a line of its own: its major only, but the last, which every later major follows)
  if (line[0] !== v[0] && line !== NODE_MINIMUMS.at(-1)) return false;
  return atLeast(v, line);
}

/** The line that refuses an older Node.js (null: this one runs Silinx). */
export function nodeVersionError(version = process.versions.node) {
  return nodeSupported(version) ? null
    : `Silinx needs ${NODE_NEEDED} (its Yosys runs WebAssembly with exnref); this is Node.js ${String(version).replace(/^v/, '')}: install the current LTS version from https://nodejs.org`;
}
