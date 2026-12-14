// UI (#6125, #6126): the Design pane's row of a file of its own, on every kind of device: a double-click opens it (its
// editor, a .hex as text, as an FPGA's memory images), its icon is its kind's (C, H, ASM, PY, HEX, LD, DAT…: an HDL
// file's VHD / V, a constraints file's UCF) on the row and on its tab, its tip the kind's name. A PIC24's and an
// Arduino's node, a Pico's and an ESP32's single device projects, a Zynq's PS, an FPGA node's constraints, an FPGA Board
// project's constraints (the reference: the Files view's, opened, #8444); in Portuguese. The console's warnings and errors none.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the rows of the Design pane by their names: { name: [its icon, its tip] }
const rows = (page, names) => page.eval((ns) => Object.fromEntries([...document.querySelectorAll('#hier .row')]
  .map((r) => [r.querySelector('.lbl')?.textContent.trim(), r]).filter(([n]) => ns.includes(n))
  .map(([n, r]) => [n, [r.querySelector('.ico')?.dataset.ico, r.getAttribute('title')]])), names);
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// a row double-clicked: its document's tab, open and in front, its icon ([its name, its icon])
async function opened(page, name) {
  await page.treeRow('#hier', name, { dbl: true, exact: true });
  return page.waitFor((n) => { const t = [...document.querySelectorAll('.tab')].find((x) => x.querySelector('.tlabel')?.textContent === n && x.getAttribute('aria-selected') === 'true'); return t && [n, t.querySelector('.ico')?.dataset.ico]; }, [name], { what: `${name}'s tab` });
}
// a project made, opened, its Design pane shown, its rows `names` there
async function open(page, spec, names) {
  await makeProject(env, spec);
  await page.openProject(spec.name);
  await page.leftTab('design');
  await page.waitFor((ns) => ns.every((n) => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === n)), [names], { what: 'the file rows' });
}
// every row's icon and tip as `want` says ({ name: [icon, tip] }), each opened by a double-click, its tab its icon
async function check(page, want) {
  assert.deepEqual(await rows(page, Object.keys(want)), want);
  for (const [name, [ico]] of Object.entries(want)) assert.deepEqual(await opened(page, name), [name, ico]);
  assert.deepEqual(await problems(page), []);
}

const C = '#include <xc.h>\nint main(void) { return 0; }\n';
// (a built firmware: the examples ship none since #7787, a node's build in its build/)
const HEX = ':00000001FF\n';

uiTest('#6125 #6126 a PIC24\'s single device project: its .hex, .asm, .c, .h and .s open on a double-click, each its icon and tip', E, async (page) => {
  const names = ['blinky.hex', 'blinky.asm', 'main.c', 'io.h', 'lcd.s'];
  await open(page, { name: 'RowsPic', template: 'blinky-pic24', files: { 'pic/build/blinky.hex': HEX, 'pic/blinky.asm': '    .text\n', 'pic/main.c': C, 'pic/io.h': '#define X 1\n', 'pic/lcd.s': '    .text\n' } }, names);
  await check(page, { 'blinky.hex': ['srcHex', 'Firmware (Intel HEX)'], 'blinky.asm': ['srcAsm', 'Assembly'], 'main.c': ['srcC', 'C Source'], 'io.h': ['srcH', 'C Header'], 'lcd.s': ['srcAsm', 'Assembly'] });
});

uiTest('#6125 #6126 #6316 a System\'s Arduino node (.ino, .c, .cpp, .h, .S, .asm, .hex) open on a double-click, each its icon and tip; its FPGA node\'s constraints on Implement\'s Files page and in the Design pane (#8069)', E, async (page) => {
  const want = { 'hello.hex': ['srcHex', 'Firmware (Intel HEX)'], 'hello.asm': ['srcAsm', 'Assembly'], 'morse.ino': ['srcIno', 'Arduino Sketch'], 'util.c': ['srcC', 'C Source'], 'more.cpp': ['srcCpp', 'C++ Source'],
    'util.h': ['srcH', 'C Header'], 'fast.S': ['srcAsm', 'Assembly'] };
  await open(page, { name: 'RowsAvr', template: 'uart-avr', files: { 'uno/build/hello.hex': HEX, 'uno/morse.ino': 'void setup() {}\nvoid loop() {}\n', 'uno/util.c': 'int u(void) { return 1; }\n', 'uno/more.cpp': 'int m() { return 2; }\n', 'uno/util.h': 'int u(void);\n', 'uno/fast.S': '.global f\nf:\n  ret\n' } }, Object.keys(want));
  await check(page, want);
  // (its FPGA node's constraints: no row of the Design pane, its top's [I/O Pins] instead, #8302; the Files view's (the
  // Implementation tab's list above its processes gone, #8444), opened, its tab's icon the UCF's)
  assert.equal(await page.eval(() => document.querySelectorAll('#hier .row[data-constraints]').length), 0);
  assert.equal(await page.eval(() => document.querySelectorAll('#hier .row .row-tag[data-tag=pins]').length), 1);
  await page.leftTab('files');
  const ucf = await page.waitFor(() => [...document.querySelectorAll('#files-page tr[data-file]')].map((r) => r.dataset.file).find((f) => /\/uart\.ucf$/.test(f)), [], { what: 'uart.ucf in the Files view' });
  await page.eval((f) => window.SilinxApp.openFile(f), ucf);
  await page.waitFor(() => { const t = [...document.querySelectorAll('.tab')].find((x) => x.querySelector('.tlabel')?.textContent === 'uart.ucf' && x.getAttribute('aria-selected') === 'true'); return t?.querySelector('.ico')?.dataset.ico === 'ucf'; }, [], { what: 'uart.ucf opened, its tab\'s icon the UCF\'s' });
  assert.deepEqual(await problems(page), []);
});

uiTest('#6125 #6126 a Pico\'s and an ESP32\'s single device projects: their .py, .toml, .txt and .csv open on a double-click, each its icon and tip; Portuguese', E, async (page) => {
  const pico = { 'main.py': ['srcPy', 'Python Program'], 'helper.py': ['srcPy', 'Python Program'], 'settings.toml': ['srcData', 'Settings File'], 'notes.txt': ['srcData', 'Data File'], 'table.csv': ['srcData', 'Data File'] };
  await open(page, { name: 'RowsPico', template: 'blinky-pico', files: { 'pico/helper.py': 'X = 1\n', 'pico/settings.toml': 'A = 1\n', 'pico/notes.txt': 'n\n', 'pico/table.csv': 'a,b\n' } }, Object.keys(pico));
  await check(page, pico);
  const esp = { 'main.py': ['srcPy', 'Python Program'], 'log.csv': ['srcData', 'Data File'] };
  await open(page, { name: 'RowsEsp', template: 'blinky-esp32', files: { 'esp32/log.csv': 't,v\n' } }, Object.keys(esp));
  await check(page, esp);
  // in Portuguese: the tips translated
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => r.getAttribute('title') === 'Programa Python'), [], { what: 'Portuguese' });
    assert.deepEqual(await rows(page, ['main.py', 'log.csv']), { 'main.py': ['srcPy', 'Programa Python'], 'log.csv': ['srcData', 'Ficheiro de Dados'] });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await problems(page), []);
});

uiTest('#6125 #6126 a Zynq\'s PS (a System\'s node): its .c, .h, .S and .ld open on a double-click, each its icon and tip; Portuguese', E, async (page) => {
  const want = { 'main.c': ['srcC', 'C Source'], 'led.h': ['srcH', 'C Header'], 'startup.S': ['srcAsm', 'Assembly'], 'ocm.ld': ['srcLd', 'Linker Script'] };
  await open(page, { name: 'RowsZynq', template: 'uart-zynq', files: { 'zybo/ps/led.h': 'void led(int);\n', 'zybo/ps/startup.S': '.global _start\n_start:\n  b main\n', 'zybo/ps/ocm.ld': 'SECTIONS { }\n' } }, Object.keys(want));
  await check(page, want);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => [...document.querySelectorAll('#hier .row')].some((r) => r.getAttribute('title') === 'Script do Linker'), [], { what: 'Portuguese' });
    assert.deepEqual(await rows(page, ['main.c', 'ocm.ld', 'startup.S']), { 'main.c': ['srcC', 'Fonte C'], 'ocm.ld': ['srcLd', 'Script do Linker'], 'startup.S': ['srcAsm', 'Código Assembly'] });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});

uiTest('#6126 #8444 an FPGA single device project (the reference): its constraints file and memory images in the Files view, opened, their tabs\' icons the UCF\'s, the MEM\'s and the HEX\'s', E, async (page) => {
  const want = { 'gates.ucf': 'ucf', 'rom.mem': 'srcMem', 'rom.hex': 'srcHex' };
  await makeProject(env, { name: 'RowsFpga', template: 'gates-fpga', files: { 'src/rom.mem': '00\n01\n', 'src/rom.hex': '00\n' } });
  await page.openProject('RowsFpga');
  // (the flow's files no rows of the Design pane nor of the Implementation tab, #8444: the Files view's)
  await page.leftTab('files');
  const paths = await page.waitFor((ns) => { const fs = [...document.querySelectorAll('#files-page tr[data-file]')].map((r) => r.dataset.file); const got = ns.map((n) => fs.find((f) => f.split('/').pop() === n)); return got.every(Boolean) ? got : null; }, [Object.keys(want)], { what: 'the flow\'s files in the Files view' });
  for (const [i, [name, ico]] of Object.entries(want).entries()) {
    await page.eval((f) => window.SilinxApp.openFile(f), paths[i]);
    await page.waitFor((n, x) => { const t = [...document.querySelectorAll('.tab')].find((y) => y.querySelector('.tlabel')?.textContent === n && y.getAttribute('aria-selected') === 'true'); return t?.querySelector('.ico')?.dataset.ico === x; }, [name, ico], { what: `${name} opened, its tab's icon ${ico}` });
  }
});

uiTest('#6315 a circuit whose description has two lines (lock-circuit\'s synchroniser): its IC\'s module no row of the Design pane, its IC its instance (#8223)', E, async (page) => {
  await open(page, { name: 'RowsLock', template: 'lock-circuit' }, ['synchroniser : sync']);
  await page.eval(() => { for (const li of document.querySelectorAll('#hier li[aria-expanded="false"]')) li.querySelector(':scope > .row .twisty')?.click(); });
  const labels = await page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent.trim()));
  assert.ok(labels.includes('synchroniser : sync'), labels.join(', '));
  assert.ok(!labels.some((l) => /sync_sn74ls175/i.test(l)), labels.join(', '));
  assert.equal(labels[labels.indexOf('synchroniser : sync') + 1], 'U1 : SN74LS175', labels.join(', '));
  assert.ok(!(await page.eval(() => [...document.querySelectorAll('#hier .row .meta')].map((m) => m.textContent))).includes('(sync.vhd)'));
  assert.deepEqual(await problems(page), []);
});
