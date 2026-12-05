// Unit tests (#6098): a MicroPython node's other files on its file system (core/micropython-files.js): which files of its
// folder, the Python that writes them (their folders first, ASCII literals, the current folder /), the Pico's LittleFS in
// its RAM sized by them; none, no Python; the drawings a node lists from outside its folder, made, among them (#7388). The runs themselves: test/mcp-system-rp2040.test.js, mcp-system-esp32.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { isNodeFile, nodeFilesSetup } from '../core/micropython-files.js';
import { systemInputs } from '../core/system-run.js';
import { normalizeSystem } from '../core/system-doc.js';

test('isNodeFile: its modules and data files; not its drawings, its build folder\'s, nor another kind of file', () => {
  for (const f of ['helper.py', 'lib/tools.py', 'settings.toml', 'data.txt', 'conf.json', 'table.CSV']) assert.equal(isNodeFile(f), true, f);
  for (const f of ['ctl.fsm.json', 'chart.asm.json', 'net.pn.json', 't.bool.json', 'build/x.py', 'main.mpy', 'a.c', 'notes.md']) assert.equal(isNodeFile(f), false, f);
});

test('nodeFilesSetup: none, no Python; the files written at their places, their folders made first, the current folder /', () => {
  assert.equal(nodeFilesSetup([]), '');
  assert.equal(nodeFilesSetup(), '');
  const py = nodeFilesSetup([{ name: 'lib/a/x.py', data: 'X = 1\n' }, { name: 'h.py', data: new TextEncoder().encode('print("hé 😀")\n') }]);
  assert.equal(py, [
    'import os as _silinx_os',
    'try:', '    _silinx_os.mkdir("/lib")', 'except OSError:', '    pass',
    'try:', '    _silinx_os.mkdir("/lib/a")', 'except OSError:', '    pass',
    'with open("/lib/a/x.py", "w") as _silinx_f:', '    _silinx_f.write("X = 1\\n")',
    'with open("/h.py", "w") as _silinx_f:', '    _silinx_f.write("print(\\"h\\u00e9 \\U0001f600\\")\\n")',
    '_silinx_os.chdir("/")', 'del _silinx_os', '',
  ].join('\n'));
  assert.match(py, /^[\x00-\x7f]*$/);   // (typed into the raw REPL byte by byte)
});

test('nodeFilesSetup with ram (the Pico\'s): a LittleFS on a RAM block device mounted at / first, 64 blocks at least, twice its files\' else', () => {
  const blocks = py => Number(/_SilinxRam\((\d+)\)/.exec(py)[1]);
  const small = nodeFilesSetup([{ name: 'h.py', data: 'X = 1\n' }], { ram: true });
  assert.equal(blocks(small), 64);
  assert.ok(small.indexOf('vfs.mount(vfs.VfsLfs2(_silinx_ram), "/")') < small.indexOf('with open("/h.py"'));
  assert.ok(!nodeFilesSetup([{ name: 'h.py', data: '' }]).includes('vfs'));   // (the ESP32's: its own file system)
  const big = nodeFilesSetup([{ name: 'big.txt', data: 'x'.repeat(40000) }, { name: 'b.py', data: '' }], { ram: true });
  assert.equal(blocks(big), 2 * (Math.ceil(40001 / 512) + 1 + 1 + 1) + 16);
});

// #7388: a drawing outside the node's folder its bench part lists: its MicroPython among the node's files on its file system
// (the emulator's, Emulate's and the MCP's simulate), found among the project's files (projectFiles), not its folder's
test('#7388 the emulator\'s files: a listed drawing\'s MicroPython beside the node\'s own; a CircuitPython node\'s refused, said', async () => {
  const FSM = fs.readFileSync(new URL('../examples/traffic-fpga/src/traffic.fsm.json', import.meta.url), 'utf8');
  const texts = { 'esp/main.py': 'import traffic\n', 'esp/util.py': 'X = 1\n', 'src/traffic.fsm.json': FSM };
  const firmware = async (p) => texts[p];
  const nodeFiles = (id) => Object.keys(texts).filter((f) => f.startsWith(`${id}/`));
  const projectFiles = () => Object.keys(texts);
  const esp = { id: 'esp', kind: 'mcu', board: 'esp32-devkitc', firmware: 'esp/main.py', modules: ['traffic'], interfaces: [] };
  const r = await systemInputs(normalizeSystem({ name: 's', nodes: [esp], links: [] }), { firmware, nodeFiles, projectFiles });
  assert.equal(r.error, undefined, r.error);
  assert.deepEqual(r.firmware.esp.files.map((f) => f.name), ['util.py', 'traffic.py']);
  assert.match(r.firmware.esp.files[1].data, /^(import|from) /m);
  // (no projectFiles: its folder's alone, the drawing not found, nothing added)
  assert.deepEqual((await systemInputs(normalizeSystem({ name: 's', nodes: [esp], links: [] }), { firmware, nodeFiles })).firmware.esp.files.map((f) => f.name), ['util.py']);
  const cp = { ...esp, board: 'pico', runtime: 'circuitpython', firmware: 'esp/code.py' };
  texts['esp/code.py'] = 'print(1)\n';
  assert.deepEqual(await systemInputs(normalizeSystem({ name: 's', nodes: [cp], links: [] }), { firmware, nodeFiles, projectFiles }),
    { error: 'System node esp: src/traffic.fsm.json: a drawing\'s code for CircuitPython is not made yet: only MicroPython\'s is' });
});
