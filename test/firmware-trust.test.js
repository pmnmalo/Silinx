// A microcontroller's Build and an untrusted project (#7946): only a compiler of this computer asks for trust
// (server/avr-compile.js nativeRefusal: arduino-cli named in config.json, Microchip's XC16 on this computer, over ssh or
// in Docker); Silinx's own compilers in WebAssembly run in their sandbox. Every PIC24 example made by an assistant (an
// untrusted project, made through the MCP server) is built by Silinx's XC16 through the node's Build (run_process
// firmware, the interface's Build and the run's firmware built first), Build (run_process build) and Try it on the bench,
// then run: before, the Build refused every untrusted project, naming arduino-cli.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import './xc16-example-build.mjs';   // (Silinx's XC16 kept in the tests' shared folder)
import { XC16_OPEN_NAME } from '../core/xc16-pin.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-firmware-trust-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { nativeRefusal } = await import('../server/avr-compile.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);

test('#7946 nativeRefusal: arduino-cli and Microchip\'s XC16 refused for an untrusted project; Silinx\'s compilers, a trusted project\'s: none', () => {
  const mcp = { trusted: false, madeBy: 'mcp' }, mine = {};
  const MSG = what => `project 'p' was made through the MCP server (by an assistant): ${what} runs only once you trust it (Trust Project, in the console when the project opens)`;
  assert.equal(nativeRefusal('p', mcp, { sketch: { kind: 'arduino-cli', available: true } }), MSG('arduino-cli'));
  for (const via of ['local', 'ssh', 'docker']) assert.equal(nativeRefusal('p', mcp, { xc16: { via, available: true } }), MSG('XC16'), via);
  // (an XC16 not found refused all the same: the trust first)
  assert.equal(nativeRefusal('p', mcp, { xc16: { via: null, available: false } }), MSG('XC16'));
  assert.equal(nativeRefusal('p', { trusted: false }, { sketch: { kind: 'arduino-cli' } }), 'project \'p\' came from outside (imported): arduino-cli runs only once you trust it (Trust Project, in the console when the project opens)');
  // (Silinx's avr-gcc, Silinx's XC16, an assembly program: no tool to trust)
  assert.equal(nativeRefusal('p', mcp, { sketch: { kind: 'avr-gcc', available: true } }), null);
  assert.equal(nativeRefusal('p', mcp, { xc16: { via: 'silinx', available: true } }), null);
  assert.equal(nativeRefusal('p', mcp), null);
  // (a trusted project's: none)
  assert.equal(nativeRefusal('p', mine, { sketch: { kind: 'arduino-cli' }, xc16: { via: 'local' } }), null);
});

// each PIC24 example: its program's name, its .hex's size in program words and its RAM's bytes, the heap's 512 among them (Silinx's XC16 at -O1)
const PIC24 = [['blinky-pic24', 'blinky', 476, 522], ['traffic-pic24', 'traffic', 565, 522], ['stopwatch-pic24', 'stopwatch', 501, 718],
  ['clock-pic24', 'clock', 477, 520], ['lock-pic24', 'lock', 563, 528], ['uart-fpga-pic24', 'lcd_uart', 438, 516]];
const built = (prog, words, ram) => [
  `pic: its program (2 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2), in build/nodes/pic/firmware/.`,
  `pic: its firmware pic/build/${prog}.hex, ${words} program word(s).`,
  'Memory of pic (PIC24FJ1024GB610, Explorer 16/32):',
  `  Flash: ${words} of 352256 program words (0%)`,
  `  RAM: ${ram} of 32768 bytes (2%), its static data (its global variables)`,
];

for (const [ex, prog, words, ram] of PIC24) {
  test(`#7946 ${ex} made by an assistant (untrusted): Try it on its bench builds its C first, then runs; its Build, Build`, async () => {
    const name = ex.replace(/-/g, '_');
    await ok('new_project_from_example', { example: ex, name });
    assert.equal((await P.readProject(name)).trusted, false);
    // (Try it on the bench: its firmware built first, by Silinx's XC16, then run)
    const s = await ok('try_it', { project: name, bench: true, time_ns: 10e6, controls: [] });
    assert.deepEqual(lines(s.text).slice(0, 7), [`Building pic's firmware first (no pic/build/${prog}.hex yet)`, ...built(prog, words, ram), 'Try it: bench: 10 ms simulated.']);
    assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
    // (the node's Build, as the interface's: the request the run's firmware first goes through)
    const f = await ok('run_process', { project: name, process: 'firmware', node: 'pic' });
    assert.deepEqual([f.data.ok, f.data.toolchain, f.data.errors, f.data.warnings, f.data.log], [true, 'xc16', [], [], built(prog, words, ram)]);
    // (Build, the node's own: built whatever its state)
    const b = await ok('run_process', { project: name, process: 'build', node: 'pic' });
    assert.deepEqual([b.data.ok, b.data.errors, b.data.warnings], [true, [], []]);
    assert.ok(b.data.log.includes(`pic: its firmware pic/build/${prog}.hex, ${words} program word(s).`), b.data.log.join('\n'));
    assert.ok(b.data.log.includes('pic: built, pic/build/' + prog + '.hex.'), b.data.log.join('\n'));
  });
}
