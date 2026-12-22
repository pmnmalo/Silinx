// check_syntax with nothing named on a processor board's project (#8605, server/mcp-check-file.js checkProgram): its program
// checked, each source as its editor's Check Syntax (the same lines and messages as check_syntax file), never "has no top
// module: give top"; on every processor family: AVR (Arduino), RP2040 (Pico), ESP32, PIC24, STM32, MSP430, nRF52
// (micro:bit), with no error and no warning; a program's error and warning said; a bench of chips alone and one of several
// devices refused, naming check_drawing; an FPGA board's project checked as before.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { rewrite } from './mcp-rewrite-helper.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-check-program-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const checked = (checker, f) => [`Analyzing ${checker} file "${f}"`, `Process "Check Syntax" of ${f} completed successfully`];

// each family's example: its device, its program's sources and their checker
const FAMILIES = [
  ['blinky-arduino', 'uno', ['uno/blinky.ino'], 'Arduino C/C++'],
  ['blinky-pico', 'pico', ['pico/main.py'], 'Python'],
  ['blinky-esp32', 'esp32', ['esp32/main.py'], 'Python'],
  ['blinky-pic24', 'pic', ['pic/blinky.c', 'pic/explorer.c'], 'XC16 C'],
  ['blinky-nucleo', 'nucleo', ['nucleo/board.c', 'nucleo/main.c', 'nucleo/shield.c'], 'STM32 C'],
  ['blinky-g2et', 'g2et', ['g2et/board.c', 'g2et/main.c', 'g2et/shield.c'], 'MSP430 C'],
  ['blinky-microbit', 'microbit', ['microbit/main.py'], 'Python'],
];

for (const [ex, node, files, checker] of FAMILIES) {
  test(`#8605 check_syntax with nothing named on ${ex}: its program checked (${checker}), no error, no warning`, async () => {
    await ok('new_project_from_example', { name: ex, example: ex });
    const r = await ok('check_syntax', { project: ex });
    assert.deepEqual(r.text.split('\n'), files.flatMap(f => checked(checker, f)));
    assert.deepEqual([r.data.node, r.data.files, r.data.ok, r.data.errors, r.data.warnings], [node, files, true, [], []]);
    assert.deepEqual(r.data.messages.map(m => m.text), files.map(f => `Process "Check Syntax" of ${f} completed successfully`));
    // (the same lines as each file's own check_syntax, the editor's Check Syntax)
    const each = [];
    for (const f of files) each.push(...(await ok('check_syntax', { project: ex, file: f })).text.split('\n'));
    assert.deepEqual(r.text.split('\n'), each);
  });
}

test('#8605 a program\'s error and warning said, the check failed; its other sources checked too', async () => {
  await ok('new_project_from_example', { name: 'pic', example: 'blinky-pic24' });
  await rewrite(ok, { project: 'pic', path: 'pic/blinky.c', text: '#include <dsp.h>\nint main(void) { while (1) { }\n' });
  const r = await ok('check_syntax', { project: 'pic' });
  assert.deepEqual(r.text.split('\n'), ['Analyzing XC16 C file "pic/blinky.c"',
    'WARNING:SilinxC - "pic/blinky.c" Line 1: the header \'dsp.h\' is not one of XC16\'s that Silinx knows: Build says whether XC16 has it',
    'ERROR:SilinxC - "pic/blinky.c" Line 2: the \'{\' is not closed',
    'Process "Check Syntax" of pic/blinky.c failed (1 error(s), 1 warning(s))',
    ...checked('XC16 C', 'pic/explorer.c')]);
  assert.deepEqual([r.data.ok, r.data.errors.map(d => [d.file, d.line]), r.data.warnings.map(d => [d.file, d.line])], [false, [['pic/blinky.c', 2]], [['pic/blinky.c', 1]]]);
});

test('#8605 a bench of chips alone, or of several devices: refused, naming check_drawing; an FPGA board\'s project as before', async () => {
  await ok('new_project_from_example', { name: 'gates', example: 'gates-circuit' });
  const g = await call('check_syntax', { project: 'gates' });
  assert.equal(g.isError, true);
  assert.equal(g.text, 'check_syntax: the project \'gates\' has no device and no top module: its bench is checked by check_drawing file bench.circ.json (Check Circuit), a module by check_syntax top');
  assert.match((await ok('check_drawing', { project: 'gates', file: 'bench.circ.json' })).text, /^Process "Check Circuit" of bench\.circ\.json completed successfully\.$/m);
  await ok('new_project_from_example', { name: 'two', example: 'uart-avr' });
  const t = await call('check_syntax', { project: 'two' });
  assert.equal(t.isError, true);
  assert.equal(t.text, 'check_syntax: the project \'two\' has 2 devices (uno, fpga): give top (an FPGA\'s module) or file (a processor\'s program), or check the bench by check_drawing file bench.circ.json (Check Bench)');
  await ok('new_project_from_example', { name: 'fpga', example: 'blinky-fpga' });
  const f = await ok('check_syntax', { project: 'fpga' });
  assert.equal(f.data.ok, true);
  assert.equal(f.data.node, undefined);
  assert.deepEqual(f.data.warnings, []);
});
