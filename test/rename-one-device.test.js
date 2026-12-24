// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Rename Module in a project of one device (#9242): as it was before a rename kept to its own device: the module's file, its
// instances in the device's sources, its test bench and the Library, its symbol, its constraints file and the top. No warnings.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

const tmp = await scratchEnv('silinx-rename-one-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { deviceDir } = await import('../core/import-source.js');
const ok = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(!!r.isError, false, `${name}: ${r.content[0].text}`);
  return { text: r.content[0].text, data: r.structuredContent };
};
const all = async (name) => Object.fromEntries(await Promise.all((await P.fileTree(name)).map(async (f) => [f, await P.readFile(name, f)])));
const COUNTER = 'module counter(input clk, output q);\n  reg n = 0;\n  always @(posedge clk) n <= ~n;\n  assign q = n;\nendmodule\n';
const over = (name) => `module ${name}(input clk, output led);\n  counter u (.clk(clk), .q(led));\nendmodule\n`;
const TB = '`timescale 1ns/1ps\nmodule tb;\n  reg clk = 0; wire q;\n  counter u (.clk(clk), .q(q));\n  initial begin #10 $finish; end\nendmodule\n';
const UCF = 'NET "clk" LOC = "B8";\nNET "q" LOC = "M5";\n';
const SYM = JSON.stringify({ format: 'silinx-symbol', version: 1, module: 'counter', pins: [] }, null, 1) + '\n';

for (const own of [true, false]) {
  test(`#9242 one device: ${own ? 'its own' : 'a Library'} module renamed with everything that uses it, no node asked, no warnings`, async () => {
    const name = own ? 'one_own' : 'one_lib';
    await ok('new_project', { name, start: 'single', board: 'basys2' });
    const dir = deviceDir(await P.readProject(name));
    const home = own ? `${dir}/src` : 'lib';
    const files = { [`${home}/counter.v`]: COUNTER, [`${home}/counter.sym.json`]: SYM, [`${dir}/src/top.v`]: over('top'), [`${dir}/sim/tb.v`]: TB, 'lib/wrap.v': over('wrap'), [`${dir}/constraints/counter.ucf`]: UCF };
    for (const [p, text] of Object.entries(files)) await ok('write_file', { project: name, path: p, text });
    await ok('set_top', { project: name, top: 'counter' });
    const r = await ok('rename_module', { project: name, module: 'counter', to: 'ticks' });
    assert.doesNotMatch(r.text, /WARNING|ERROR/);
    const now = await all(name), to = (t) => t.replaceAll('counter', 'ticks');
    for (const [p, text] of Object.entries(files)) {
      assert.equal(now[to(p)], to(text), p);
      if (to(p) !== p) assert.equal(now[p], undefined, p);
    }
    assert.equal((await P.readProject(name)).top, 'ticks');
  });
}
