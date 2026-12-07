// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A CPU node's drawing's code with its silinx-sync line (#7647, found by #7645): its C or MicroPython carries one as an HDL
// file does (#5872, core/hdl-cache.js), so that a change by hand is found: kept in a version and made again from the
// drawing, said, as an edit of the drawing or the check before a flow (Check Bench) finds it; a layout change leaves the
// file as it is.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { ROOT } from './reactive-lib.mjs';
import { readStamp, cacheState, stampHdl, hashText } from '../core/hdl-cache.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-cpu-code-stamp-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const TRAFFIC = (() => { const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/traffic-fpga/src/traffic.fsm.json'), 'utf8')); delete m.generatedFile; return m; })();

test('#7647 the code\'s silinx-sync line: // in C and C++, # in MicroPython, read back as an HDL file\'s', async () => {
  const c = await stampHdl('int x;\n', 'a'.repeat(16), 'c'), py = await stampHdl('x = 1\n', 'b'.repeat(16), 'micropython');
  assert.equal(c, `int x;\n// silinx-sync drawing:${'a'.repeat(16)} hdl:${await hashText('int x;\n')} (generated from the drawing: edit it, not this file)\n`);
  assert.match(await stampHdl('int x;\n', 'a'.repeat(16), 'cpp'), /\n\/\/ silinx-sync /);
  assert.equal(py.split('\n')[1].slice(0, 15), '# silinx-sync d');
  assert.deepEqual(readStamp(py), { body: 'x = 1\n', drawing: 'b'.repeat(16), hdl: await hashText('x = 1\n') });
});

for (const [example, node, ext, lang] of [['uart-fpga-pic24', 'pic', 'c', 'c'], ['uart-avr', 'uno', 'c', 'c'], ['uart-fpga-pico', 'pico', 'py', 'micropython']]) {
  test(`#7647 a ${node} node's drawing: its ${ext} stamped; changed by hand, kept in a version and made again, said (an edit of the drawing, the check before a flow, Check Bench); a layout change leaves it`, async () => {
    const name = `C_${node}`, fsm = `${node}/traffic.fsm.json`, code = `${node}/traffic.${ext}`;
    await ok('new_project_from_example', { example, name });
    await ok('write_file', { project: name, path: fsm, text: JSON.stringify(TRAFFIC, null, 2) });
    const drawing = async () => JSON.parse(await P.readFile(name, fsm));
    assert.equal((await drawing()).generatedFile, code);
    assert.equal(await cacheState(await P.readFile(name, code), await drawing()), 'fresh');
    assert.ok((await P.readFile(name, code)).endsWith(' (generated from the drawing: edit it, not this file)\n'));
    // (a layout change: the file as it was)
    const before = await P.readFile(name, code), moved = await drawing();
    moved.states[0].x += 40;
    const w0 = await ok('write_file', { project: name, path: fsm, text: JSON.stringify(moved, null, 2) });
    assert.deepEqual(w0.text.split('\n').slice(1).filter((l) => l.includes(code)), []);
    assert.equal(await P.readFile(name, code), before);
    // (changed by hand, then the drawing edited: the hand's change kept in a version, the drawing's code written, said)
    const mine = lang === 'micropython' ? '# mine\n' : '// mine\n';
    await P.writeFile(name, code, mine + before);
    const edited = await drawing();
    edited.states[0].name = 'RENAMED';
    const w = await ok('write_file', { project: name, path: fsm, text: JSON.stringify(edited, null, 2) });
    assert.match(w.text, new RegExp(`\\nWARNING: ${code.replace('.', '\\.')} was changed outside Silinx: made again from ${fsm.replace('.', '\\.')}, the drawing being its source; the changed file is kept in version \\d+ \\("${code.replace('.', '\\.')} changed outside Silinx"\\)\\.`));
    assert.doesNotMatch(await P.readFile(name, code), /mine/);
    assert.match(await P.readFile(name, code), /RENAMED/i);
    // (changed by hand again: the check before a flow finds it, Check Bench's)
    await P.writeFile(name, code, mine + await P.readFile(name, code));
    const c = await call('check_drawing', { project: name, file: 'bench.circ.json' });
    assert.match(c.text, new RegExp(`^WARNING: ${code.replace('.', '\\.')} was changed outside Silinx: made again from `, 'm'));
    assert.equal(await cacheState(await P.readFile(name, code), await drawing()), 'fresh');
  });
}
