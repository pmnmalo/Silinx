// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq's compiled PS program found by a run in the browser edition (#4690): through web/js/api-local.js's own functions, from
// Compile PS Program (clang and lld stood in) to what a run reads (psBuilt with the reads of web/js/bench-open.js), in the
// browser's storage, whose build is the session's alone, and in a workspace folder, in the session and in a later one. A
// source in UTF-8, with a byte order mark and in Latin-1; one character of it changed: refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { memStorage } from './fixtures/mem-storage.js';
import { writeElf32 } from './fixtures/arm-gcc-stub/elf.mjs';
import { psBuilt } from '../core/zynq-ps-compile.js';

const ELF = writeElf32([{ addr: 0, bytes: new Uint8Array([0xfe, 0xff, 0xff, 0xea]), memsz: 0x4100 }]);
// (clang's and ld.lld's step: the objects empty, the ELF above)
globalThis.PS_TOOLS = async ({ tool, tree }) => ({ ok: true, code: 0, text: '', files: tool === 'ld.lld' ? { ...tree, out: { ...tree.out, 'fpga.elf': ELF } } : tree });
// web/js/api-local.js as the page has it: its /core/ modules the repository's, no example, its compiler's worker the stand-in
registerHooks({ resolve: (s, c, next) => {
  if (s === 'silinx-examples') return { url: 'data:text/javascript,export default {}', shortCircuit: true };
  if (s === './open-flow-browser.js' && /api-local-ps\.js/.test(c.parentURL ?? '')) return { url: 'data:text/javascript,export const runBrowserClang = (o) => globalThis.PS_TOOLS(o);', shortCircuit: true };
  return next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c);
} });
globalThis.localStorage ??= memStorage();
const { api } = await import('../web/js/api-local.js');

const MAIN = 'fpga/ps/main.c', AT = 'build/nodes/fpga/ps/out/fpga.elf';
const SRC = '/* at\u00e9 */\nint main(void) { for (;;) { } }\n';
// (its bench: the Zybo Z7 alone, the project's board and device from it, #10830)
const BENCH = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', parts: [{ id: 'F1', type: 'fpga-zybo-z7', x: 8, y: 29, label: 'fpga', variant: '20', ps: MAIN }], wires: [] };
const NODE = { id: 'fpga', kind: 'fpga', board: 'zybo-z7', variant: '20', ps: MAIN };
// a run's reads (web/js/bench-open.js: an .elf's bytes, another file's text)
const built = (a, name) => psBuilt(NODE, [MAIN], (p) => (/\.elf$/i.test(p) ? a.readFileBytes(name, p) : a.readFile(name, p)));
async function project(name) {
  await api.createProject({ name });
  await api.writeFile(name, 'bench.circ.json', JSON.stringify(BENCH));
  await api.saveProject(name, { ...await api.project(name), trusted: true });
  await api.writeFile(name, MAIN, SRC);
}
async function compiled(name) {
  const { job } = await api.psProgram(name);
  let j = await api.job(job, 0);
  for (let k = 0; k < 200 && j.status === 'running'; k++) { await new Promise((r) => setTimeout(r, 5)); j = await api.job(job, 0); }
  assert.equal(j.status, 'ok', j.error);
}
const good = (r) => { assert.equal(r.error, undefined); assert.equal(r.name, AT); assert.deepEqual(new Uint8Array(r.data), ELF); };
const REFUSED = { error: `fpga: its PS's compiled program is out of date (${MAIN} changed): Compile PS Program, then run it again` };

test('#4690 the browser\'s storage: the program compiled in this session run; before, and once its source changed, refused; a file that is not there still an error', async () => {
  await project('Lab');
  assert.deepEqual(await built(api, 'Lab'), { error: 'fpga: its PS\'s compiled program is not there yet: Compile PS Program, then run it again' });
  await compiled('Lab');
  good(await built(api, 'Lab'));
  await api.writeFile('Lab', MAIN, SRC.replace('\u00e9', '\u00ea'));
  assert.deepEqual(await built(api, 'Lab'), REFUSED);
  for (const p of ['build/nodes/fpga/ps/out/other.elf', 'fpga/ps/other.elf']) await assert.rejects(api.readFileBytes('Lab', p), /other\.elf/);
  // (a text of the build, its bytes)
  const record = 'build/nodes/fpga/ps/built-from.json';
  assert.equal(new TextDecoder().decode(await api.readFileBytes('Lab', record)), await api.readFile('Lab', record));
});

test('#4690 a workspace folder: the program run in the session and in a later one, its source in UTF-8, with a byte order mark, in Latin-1; one character changed, refused', async () => {
  const root = fakeDirectory('ws');
  globalThis.showDirectoryPicker = async () => root;
  await api.openWorkspaceFolder();
  await project('Lab');
  const dir = (d, k) => d.children.get(k), file = () => ['Lab', 'fpga', 'ps'].reduce(dir, root._node).children;
  let at = 10;
  // (written by another program: the page, told, reads the project again)
  const put = async (bytes) => { file().set('main.c', { kind: 'file', data: bytes, lastModified: at += 5 }); await api.project('Lab'); };
  const utf8 = new TextEncoder().encode(SRC), latin1 = Uint8Array.from(SRC, (c) => c.charCodeAt(0));
  for (const [what, bytes, other] of [['UTF-8', utf8, new TextEncoder().encode(SRC.replace('\u00e9', '\u00ea'))],
    ['a mark', Uint8Array.of(0xef, 0xbb, 0xbf, ...utf8), Uint8Array.of(0xef, 0xbb, 0xbf, ...new TextEncoder().encode(SRC.replace('\u00e9', '\u00ea')))],
    ['Latin-1', latin1, Uint8Array.from(latin1, (b) => (b === 0xe9 ? 0xea : b))]]) {
    await put(bytes);
    await compiled('Lab');
    good(await built(api, 'Lab'));
    const { api: later } = await import(`../web/js/api-local.js?${encodeURIComponent(what)}`);
    await later.openWorkspaceFolder();
    good(await built(later, 'Lab'));
    await put(other);
    assert.deepEqual(await built(api, 'Lab'), REFUSED, what);
  }
});
