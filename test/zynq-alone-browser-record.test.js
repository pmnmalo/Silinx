// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq device alone built in the browser edition (#4692), through web/js/api-local.js's own functions, its flow's worker and its
// compiler stood in: the build from the synthesis on records what it was built from, Compile PS Program then puts its bitstream in
// the boot image with no warning; one that fails leaves no record and no boot image; an FPGA with no PS records nothing.
// Its program is compiled at all: its board is its bench's (#10830).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import { memStorage } from './fixtures/mem-storage.js';
import { writeElf32 } from './fixtures/arm-gcc-stub/elf.mjs';
import { small } from './zynq-ps-boot-lib.mjs';

const ELF = writeElf32([{ addr: 0, bytes: new Uint8Array([0xfe, 0xff, 0xff, 0xea]), memsz: 0x4100 }]);
globalThis.PS_TOOLS = async ({ tool, args, tree }) => ({ ok: true, code: 0, text: '', files: tool === 'ld.lld' ? { ...tree, out: { ...tree.out, [args.find((a) => /\.elf$/.test(a)).split('/').pop()]: ELF } } : tree });
let flows = 0, fails = false;
globalThis.PL_FLOW = async ({ project, onWrite }) => {
  flows++;
  if (fails) return { ok: false, error: 'stood in' };
  onWrite(`build/${project.top}.bit`, small(3000, 0x03727093));
  return { ok: true };
};
const FLOW = 'data:text/javascript,export const runBrowserFlow = (o) => globalThis.PL_FLOW(o); export const browserOpenStatus = () => ({ available: true }); export const runBrowserClang = (o) => globalThis.PS_TOOLS(o);';
// web/js/api-local.js as the page has it: its /core/ modules the repository's, one example, its workers the stand-ins
registerHooks({ resolve: (s, c, next) => {
  if (s === 'silinx-examples') return { url: 'data:text/javascript,export default globalThis.EXAMPLES', shortCircuit: true };
  if (s === './open-flow-browser.js' && /api-local(-ps)?\.js/.test(c.parentURL ?? '')) return { url: FLOW, shortCircuit: true };
  return next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c);
} });
const EX = new URL('../examples/gpio-zynq/', import.meta.url), read = (f) => fs.readFileSync(new URL(f, EX), 'utf8');
globalThis.EXAMPLES = { 'gpio-zynq': { json: JSON.parse(read('silinx.json')), files: Object.fromEntries(fs.readdirSync(EX, { recursive: true }).map((f) => f.replaceAll('\\', '/')).filter((f) => /\.(json|vhd|xdc|c)$/.test(f) && f !== 'silinx.json').map((f) => [f, read(f)])) } };
globalThis.localStorage ??= memStorage();
const { api } = await import('../web/js/api-local.js');

const RECORD = 'build/built-from.json';
const ended = async (job) => {
  let j = await api.job(job, 0);
  for (let k = 0; k < 400 && j.status === 'running'; k++) { await new Promise((r) => setTimeout(r, 5)); j = await api.job(job, 0); }
  return j;
};
const build = async (name) => ended((await api.implement(name, { steps: ['synth', 'translate', 'map', 'par', 'bitgen'] })).job);
const boot = async (name) => { const j = await ended((await api.psProgram(name)).job); assert.equal(j.status, 'ok', j.error); return j.lines.filter((l) => /WARNING|boot image/.test(l)); };

test('#4692 #10830 the browser edition: a Zynq alone\'s build recorded, its bitstream in the boot image; a source changed, out of date; a failed build leaves neither', async () => {
  await api.createProject({ name: 'Lab', template: 'gpio-zynq' });
  await api.saveProject('Lab', { ...await api.project('Lab'), trusted: true });
  const j = await build('Lab');
  assert.deepEqual([j.status, j.error, flows], ['ok', null, 1]);
  const kept = JSON.parse(await api.buildFile('Lab', RECORD)), files = Object.keys(kept.sources);
  assert.ok(files.some((f) => /^zybo\/[^/]+\.vhd$/.test(f)), files.join());
  assert.ok(!files.some((f) => /\/(ps|sim)\//.test(f)), files.join());
  const lines = await boot('Lab');
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.doesNotMatch(lines[0], /WARNING/);
  const src = files.find((f) => /\.vhd$/.test(f));
  await api.writeFile('Lab', src, `${await api.readFile('Lab', src)}\n`);
  assert.match((await boot('Lab')).join('\n'), new RegExp(`WARNING: .*its bitstream is out of date \\(${src} changed since its last build\\)`));
  fails = true;
  assert.equal((await build('Lab')).status, 'error');
  assert.deepEqual([await api.buildFile('Lab', RECORD), await api.buildFile('Lab', 'build/nodes/zybo/ps/out/BOOT.bin')], [undefined, undefined]);
  fails = false;
});

test('#4692 the browser edition: an FPGA with no PS, no record', async () => {
  await api.createProject({ name: 'Plain' });
  await api.writeFile('Plain', 'top.vhd', 'entity top is end;\narchitecture a of top is begin end;\n');
  await api.saveProject('Plain', { ...await api.project('Plain'), board: 'basys3', device: { family: 'artix7', part: 'xc7a35t', package: 'cpg236', speed: '-1' }, top: 'top', trusted: true });
  assert.equal((await build('Plain')).status, 'ok');
  assert.equal(await api.buildFile('Plain', RECORD), undefined);
});
