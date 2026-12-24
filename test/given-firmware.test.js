// A device's firmware made outside Silinx, with source beside it (#10453): no Build writes over it. By kind of microcontroller,
// each compiled for real (Silinx's compilers in WebAssembly, its assemblers): Build All, Try it and Simulate leave it, the
// record of an earlier build there or not; the device's own Build makes the .hex of its folder's build/, its firmware from then on,
// and says so; the local server's, the MCP's and the browser edition's alike. One Silinx's last build made is written as
// before; a firmware not there yet is made where it says, no new line. An .elf; a sketch chosen by its firmware's name. (Its lines in Portuguese: test/i18n-build.test.js.)
import './ui/core-hooks.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv, waitJob, writeConfig } from './server-helpers.js';
import { AVR_GCC } from '../core/avr-gcc-pin.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { XC16_OPEN } from '../core/xc16-pin.js';
import { readBenchModel, systemFileText } from '../core/bench-doc.js';
import { changeNode } from '../core/bench-edit.js';
import { buildRecordPath, firmwareFirst, isGivenFirmware, needsBuild, planLine, systemBuildPlan } from '../core/bench-plan.js';
import { readUf2 } from '../packages/silinx-cortexm/src/uf2.js';
import { buildTarget } from '../core/device-program-build.js';

process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
process.env.SILINX_XC16_DIR ??= path.join(os.tmpdir(), 'silinx-xc16-tests', XC16_OPEN.version);
process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
let tmp;
before(async () => { tmp = await scratchEnv('silinx-given-firmware-'); await writeConfig({ mode: 'silinx' }); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const jobs = await import('../server/jobs.js');
const { handle } = await import('../server/mcp.js');
const { readBuildPlan } = await import('../server/bench-plan.js');
const { startSystemBuild } = await import('../server/bench-build-all.js');
const { startFirmwareCompile } = await import('../server/avr-compile.js');
const { buildFirmwareFirst } = await import('../server/firmware-first.js');
const { compilersOf, programTools } = await import('../server/grade-tools.js');
const { localBuildAll } = await import('../web/js/api-local-build.js');

const BENCH = 'bench.circ.json', MINE = ':0400000001020304F2\n:00000001FF\n';   // (another program's: four bytes)
const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError ?? false, false, r.content[0].text); return r; };
const done = async (started) => { const j = await waitJob(jobs, (await started).id, { timeoutMs: 240000 }); assert.equal(j.status, 'ok', j.lines.join('\n')); return j; };
const all = (name) => done(startSystemBuild(name, { node: '*' }));
const bad = (lines) => lines.filter((l) => /^(WARNING|ERROR)/.test(l));
const nodeIn = (text, name, id) => readBenchModel(text, { path: BENCH, project: name }).system.nodes.find((n) => n.id === id);
const withFirmware = (text, name, id, firmware) => systemFileText(BENCH, changeNode(readBenchModel(text, { path: BENCH, project: name }).system, id, { firmware }).system, text);
const setFirmware = async (name, id, firmware) => P.writeFile(name, BENCH, withFirmware(await P.readFile(name, BENCH), name, id, firmware));
const exists = (name, f) => fs.existsSync(path.join(P.projectDir(name), f));

// the browser edition on the server's project `name` as it is now, its files its own from here on
async function page(name, tools) {
  const files = {};
  for (const f of await P.fileTree(name)) files[f] = await P.readFile(name, f);
  const json = await P.readProject(name), run = new Map();
  let seq = 0;
  const api = localBuildAll({
    device: { load: async () => ({ json, files }), sources: async () => [], addJob: (j) => { run.set(j.id, j); return j; }, jobId: () => `local-${++seq}` },
    readFile: async (n, f) => { if (!(f in files)) throw new Error(`file '${f}' not found`); return files[f]; },
    writeFile: async (n, f, text) => { files[f] = text; }, buildFile: async () => undefined, tools });
  return { files, async build(node) {
    const j = run.get((await api.buildSystem(name, node)).job);
    for (const at = Date.now(); j.status === 'running' && Date.now() - at < 240000;) await new Promise((r) => setTimeout(r, 5));
    assert.equal(j.status, 'ok', j.lines.join('\n'));
    return j;
  } };
}

const INO = 'void setup() {\n  pinMode(13, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(13, !digitalRead(13));\n  delay(500);\n}\n';
const KINDS = [
  { board: 'arduino-uno', build: 'avr-asm', hex: 'uno/build/blink.hex' },
  { board: 'arduino-uno', build: 'avr-gcc', hex: 'uno/build/blink.hex', files: { 'uno/blink.ino': INO }, lang: 'cpp' },
  { board: 'explorer-1632', build: 'xc16', hex: 'pic/build/pic.hex' },
  { board: 'explorer-1632', build: 'pic24-asm', hex: 'pic/build/spin.hex', files: { 'pic/spin.s': 'config __FWDT, FWDTEN_OFF\n.text\n.global __reset\n__reset:\n    bra __reset\n.end\n' }, without: 'pic/main.c' },
  { board: 'msp-exp430g2et', build: 'msp430', hex: 'g2et/build/g2et.hex' },
  { board: 'nucleo-f401re', build: 'stm32', hex: 'nucleo/build/nucleo.hex' },
  { board: 'pico', c: true, build: 'rp2040', hex: 'pico/build/pico.hex' },
  { board: 'esp32-c3-devkitm', c: true, build: 'esp32c3', hex: 'esp32c3/build/esp32c3.hex' },
  // (Silinx's own compiler, #10325; the .hex given is XC8's there; the PICDEM 4's in test/pic16-device-build.test.js)
  { board: 'picdem2plus', build: 'pic16', hex: 'pic16/build/pic16.hex' },
];

for (const { board, c, build, hex, files, without, lang } of KINDS) {
  test(`#10453 ${build} (${board}): a .hex made outside Silinx left by Build All, a run and the device's own Build, which makes ${hex} its firmware; the page's the same`, { timeout: 600000 }, async () => {
    const name = `g-${build}`, id = hex.split('/')[0], mine = `${id}/mine.hex`;
    await ok('set_device_languages', { languages: { python: c ? 'c' : 'micropython' } });
    await ok('new_project', { name, board });
    for (const [f, text] of Object.entries(files ?? {})) await P.writeFile(name, f, text);
    if (without) await P.deleteFile(name, without);
    const NOW = `${id}: its firmware is now ${hex}; ${mine}, made outside Silinx, is left as it is`;
    const GIVEN = `${id}: given (its .hex ${mine}, made outside Silinx); its image ${mine}`;
    await P.writeFile(name, mine, MINE);
    await setFirmware(name, id, mine);
    const own = await P.readFile(name, BENCH);
    // left: `record`, an earlier build's of the other .hex, there or not
    const left = async (record) => {
      const [e] = (await readBuildPlan(name)).nodes;
      assert.deepEqual([e.build, e.state, needsBuild(e), needsBuild(e, true)], [build, 'given', false, true], record);
      assert.ok(planLine(e).startsWith(GIVEN), planLine(e));
      const j = await all(name);
      assert.deepEqual([j.result, bad(j.lines)], [{ built: [], failed: [], skipped: [id] }, []]);
      const every = await done(startFirmwareCompile(name, { node: '*' }));
      assert.deepEqual([every.lines, every.result], [[`${id}: ${mine}, made outside Silinx, is left as it is`], { nodes: [] }]);
      // (Try it's and Simulate Bench's first step)
      assert.deepEqual(await buildFirmwareFirst(name, readBenchModel(await P.readFile(name, BENCH), { path: BENCH, project: name }).system), { lines: [], firmware: {} });
      assert.equal(await P.readFile(name, mine), MINE);
      assert.equal(await P.readFile(name, BENCH), own);
    };
    await left('no record');
    let made = null;
    for (const start of [() => startSystemBuild(name, { node: id }), () => startFirmwareCompile(name, { node: id })]) {
      await P.writeFile(name, BENCH, own);
      if (exists(name, hex)) await P.deleteFile(name, hex);
      const j = await done(start());
      assert.deepEqual([bad(j.lines), j.lines.filter((l) => /its firmware (is now|set to)/.test(l))], [[], [NOW]]);
      if (j.kind === 'build') assert.equal(j.lines.at(-2), `${id}: built, ${hex}.`);
      assert.equal(await P.readFile(name, mine), MINE);
      const text = await P.readFile(name, hex);
      assert.match(text, /^:[0-9A-F]{10,}/);
      assert.notEqual(text, MINE);
      made ??= text;
      assert.equal(text, made);
      assert.equal(nodeIn(await P.readFile(name, BENCH), name, id).firmware, hex);
      assert.match(planLine((await readBuildPlan(name)).nodes[0]), /: up to date; /);
    }
    // (the other chosen again: its own Build's record there, of another .hex)
    await P.writeFile(name, BENCH, own);
    await left('an earlier build\'s record');
    // the page's
    const w = await page(name, compilersOf(await programTools({ program: { board }, allow: { languages: [lang ?? 'c'] } })));
    delete w.files[hex];
    assert.deepEqual((await w.build('*')).result, { built: [], failed: [], skipped: [id] });
    assert.deepEqual([w.files[mine], w.files[hex]], [MINE, undefined]);
    const j = await w.build(id);
    assert.deepEqual([bad(j.lines), j.lines.filter((l) => /its firmware (is now|set to)/.test(l)), j.lines.at(-2)], [[], [NOW], `${id}: built, ${hex}.`]);
    assert.deepEqual([w.files[mine], w.files[hex], nodeIn(w.files[BENCH], name, id).firmware], [MINE, made, hex]);
    assert.equal(JSON.parse(w.files[buildRecordPath({ id, board })]).node.firmware, hex);
    // one Silinx's last build made there: written as before, no new line
    const record = path.join(P.projectDir(name), buildRecordPath({ id, board })), was = JSON.parse(fs.readFileSync(record, 'utf8'));
    fs.writeFileSync(record, JSON.stringify({ ...was, node: { ...was.node, firmware: mine }, sources: {} }));
    const again = await all(name);
    assert.deepEqual([again.result.built, again.lines.filter((l) => /made outside|its firmware (is now|set to)/.test(l))], [[id], []]);
    assert.deepEqual([await P.readFile(name, mine), await P.readFile(name, BENCH)], [made, own]);
  });
}

test('#10453 a project from before, its firmware outside build/ and not there yet: made where it says, and again after an edit, no new line', { timeout: 120000 }, async () => {
  await ok('new_project', { name: 'old', board: 'arduino-uno' });
  await setFirmware('old', 'uno', 'uno/blink.hex');
  for (const edit of ['', '; edited\n']) {
    if (edit) await P.writeFile('old', 'uno/blink.asm', await P.readFile('old', 'uno/blink.asm') + edit);
    const j = await all('old');
    assert.deepEqual([j.result.built, bad(j.lines), j.lines.filter((l) => /made outside|its firmware (is now|set to)/.test(l))], [['uno'], [], []]);
  }
  assert.equal(exists('old', 'uno/build/blink.hex'), false);
});

test('#10453 the MCP\'s run_process: firmware and build say it, the .hex left; try_it runs the .hex given', { timeout: 120000 }, async () => {
  await ok('new_project', { name: 'm', board: 'arduino-uno' });
  await P.writeFile('m', 'uno/mine.hex', MINE);
  await setFirmware('m', 'uno', 'uno/mine.hex');
  const own = await P.readFile('m', BENCH), NOW = /uno: its firmware is now uno\/build\/blink\.hex; uno\/mine\.hex, made outside Silinx, is left as it is/;
  const r = await ok('try_it', { project: 'm', bench: true, time_ns: 1e5, controls: [] });
  assert.doesNotMatch(r.content[0].text, /Building/);
  for (const process of ['firmware', 'build']) {
    await P.writeFile('m', BENCH, own);
    assert.match((await ok('run_process', { project: 'm', process, node: 'uno' })).content[0].text, NOW);
    assert.equal(await P.readFile('m', 'uno/mine.hex'), MINE);
  }
});

test('#10453 Program of a Pico in C: the .uf2 it makes in the folder\'s build/, never over one beside its .hex; a Build takes none of the user\'s away', { timeout: 240000 }, async () => {
  const uf2 = 'pico/mine.uf2', THEIRS = 'a .uf2 of the user\'s', at = (f) => path.join(P.projectDir('u'), f), theirs = () => (fs.existsSync(at(uf2)) ? fs.readFileSync(at(uf2), 'utf8') : null);
  await ok('set_device_languages', { languages: { python: 'c' } });
  await ok('new_project', { name: 'u', board: 'pico' });
  await all('u');
  const hex = await P.readFile('u', 'pico/build/pico.hex');
  // (a good .hex and its .uf2, made elsewhere)
  await P.writeFile('u', 'pico/mine.hex', hex);
  fs.writeFileSync(at(uf2), THEIRS);
  await setFirmware('u', 'pico', 'pico/mine.hex');
  await P.trustProject('u');
  const r = await ok('program_board', { project: 'u' }), data = r.structuredContent;
  assert.equal(theirs(), THEIRS);
  assert.deepEqual([data.given, data.warnings, data.errors], [[{ device: 'pico', file: 'pico/build/mine.uf2' }], [], []]);
  assert.ok(r.content[0].text.includes('pico: pico/build/mine.uf2 made from pico/mine.hex, for you to copy to its RPI-RP2 drive'), r.content[0].text);
  assert.ok(r.content[0].text.includes('then copy mine.uf2 to the RPI-RP2 drive'));
  assert.deepEqual([...readUf2(fs.readFileSync(at('pico/build/mine.uf2'))).families], [0xe48bff56]);
  assert.equal(await P.readFile('u', 'pico/mine.hex'), hex);
  // (its .hex Silinx's last build made there: built again, the .uf2 beside it still the user's, Program's of before gone)
  const record = at(buildRecordPath({ id: 'pico', board: 'pico' })), was = JSON.parse(fs.readFileSync(record, 'utf8'));
  fs.writeFileSync(record, JSON.stringify({ ...was, node: { ...was.node, firmware: 'pico/mine.hex' }, sources: {} }));
  assert.deepEqual((await all('u')).result.built, ['pico']);
  assert.deepEqual([theirs(), exists('u', 'pico/build/mine.uf2')], [THEIRS, false]);
});

const uno = (firmware) => ({ id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware, interfaces: [] });

test('#10453 isGivenFirmware and the plan: outside build/ and not the record\'s; an .elf always; not there, a program or none: not', () => {
  const rec = (firmware) => ({ node: { firmware }, sources: {} });
  assert.deepEqual([['uno/a.hex', null], ['uno/a.HEX', rec('uno/build/a.hex')], ['a.hex', null], ['other/build/a.hex', null], ['uno/a.elf', rec('uno/a.elf')], ['uno/build/a.elf', null]].map(([f, r]) => isGivenFirmware(uno(f), r)), Array(6).fill(true));
  assert.deepEqual([['uno/a.hex', rec('uno/a.hex')], ['uno/build/a.hex', null], ['uno/main.py', null], ['', null], [undefined, null]].map(([f, r]) => isGivenFirmware(uno(f), r)), Array(5).fill(false));
  const plan = (firmware, files) => systemBuildPlan({ nodes: [uno(firmware)] }, { files: ['uno/a.ino', ...files] });
  const elf = plan('uno/a.elf', ['uno/a.elf']);
  assert.equal(planLine(elf.nodes[0]), 'uno: given (its .elf uno/a.elf, made outside Silinx); its image uno/a.elf, programmed by avrdude (arduino-cli upload)');
  assert.deepEqual(firmwareFirst(elf), []);
  assert.equal(plan('uno/a.hex', []).nodes[0].state, 'not built');
});

test('#10453 buildTarget: the same program, a sketch or an assembly chosen by its firmware\'s name; an .elf; not in the list of files, a record not read; nothing changed otherwise', async () => {
  const none = async () => { throw new Error('none'); }, to = async (n, files, read = none) => { const r = await buildTarget(n, files, read); return [r.node.firmware, r.left]; };
  assert.deepEqual(await to(uno('uno/b.hex'), ['uno/a.ino', 'uno/b.ino', 'uno/b.hex']), ['uno/build/b.hex', 'uno/b.hex']);
  assert.deepEqual(await to(uno('uno/b.hex'), ['uno/a.asm', 'uno/b.asm', 'uno/b.hex']), ['uno/build/b.hex', 'uno/b.hex']);
  assert.deepEqual(await to(uno('uno/x.elf'), ['uno/a.ino', 'uno/x.elf']), ['uno/build/a.hex', 'uno/x.elf']);
  // (come since the page's list of files was read)
  assert.deepEqual(await to(uno('uno/x.hex'), ['uno/a.ino'], async (f) => (f === 'uno/x.hex' ? MINE : 'not JSON')), ['uno/build/a.hex', 'uno/x.hex']);
  assert.deepEqual(await to(uno('uno/x.hex'), ['uno/a.ino', 'uno/x.hex'], async () => JSON.stringify({ node: { firmware: 'uno/x.hex' } })), ['uno/x.hex', null]);
  for (const f of ['uno/x.hex', 'uno/build/x.hex', undefined]) assert.deepEqual(await to(uno(f), ['uno/a.ino', 'uno/build/x.hex']), [f, null]);
  assert.deepEqual(await to(uno('uno/x.hex'), ['uno/x.hex']), ['uno/x.hex', null], 'no program: nothing to build');
});
