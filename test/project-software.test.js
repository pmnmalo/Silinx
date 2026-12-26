// core/project-software.js (#3703): the software of Import Project… and Export Project (.zip)…'s Software: row,
// and the project of a zip's or a folder's files, as Import Project…, the MCP's import_project and the import read it
// (#8837: no Software: row on the import; server/project-zip.js importProjectEntries).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ISE_ONLY_OUTPUT, LOOKED_FOR, SOFTWARE, SUPPORTED, describesFiles, detectProject, projectFile, silinxJsonOf } from '../core/project-software.js';
import { ISE_OUTPUT } from '../server/impl-routes.js';
import { TRANSFER_TOOLS } from '../server/mcp-transfer.js';

test('#3703 SOFTWARE: Silinx and Xilinx ISE supported, the export\'s kinds; Vivado and Quartus disabled with their reason', () => {
  assert.deepEqual(SOFTWARE.map(s => s.id), ['silinx', 'xilinx', 'librelane', 'tinytapeout', 'vivado', 'quartus']);
  assert.deepEqual(SUPPORTED, ['silinx', 'xilinx', 'librelane', 'tinytapeout']);   // (LibreLane's and Tiny Tapeout's, an export's alone, #11128, #11129)
  // (the MCP's export_project kinds: the same software, #2674)
  assert.deepEqual(SUPPORTED.filter(id => !SOFTWARE.find(s => s.id === id).chip).sort(), TRANSFER_TOOLS.find(t => t.name === 'export_project').inputSchema.properties.kind.enum.sort());
  for (const s of SOFTWARE.filter(x => !SUPPORTED.includes(x.id))) assert.match(s.reason, /^Silinx does not read or write an? .+ project \(.+\) yet\.$/);
  assert.ok(Object.isFrozen(SOFTWARE) && SOFTWARE.every(Object.isFrozen));
});

const LOOK = 'silinx.json (Silinx), a .xise (Xilinx ISE), a .xpr (AMD Vivado), a .qpf or .qsf (Intel Quartus)';

test('#8837 detectProject: each format by its project file, in a folder too, any case; what it found said', () => {
  assert.deepEqual(detectProject(['silinx.json', 'top.vhd']), { software: 'silinx', path: 'silinx.json', found: 'Silinx project: silinx.json' });
  assert.deepEqual(detectProject(['traffic/silinx.json', 'traffic/top.vhd']), { software: 'silinx', path: 'traffic/silinx.json', found: 'Silinx project: silinx.json' });
  assert.deepEqual(detectProject(['blinky.xise', 'blinky.vhd', 'blinky.ucf']), { software: 'xilinx', path: 'blinky.xise', found: 'Xilinx ISE project: blinky.xise' });
  assert.deepEqual(detectProject(['p/BLINKY.XISE']), { software: 'xilinx', path: 'p/BLINKY.XISE', found: 'Xilinx ISE project: BLINKY.XISE' });
  // (a .xise in a sub-folder of an ISE project: the shallowest taken, as the import does)
  assert.equal(detectProject(['p/top.xise', 'p/old/top.xise']).path, 'p/top.xise');
  assert.equal(LOOKED_FOR, LOOK);
});

test('#8837 detectProject: AMD Vivado and Intel Quartus found, not imported yet: their reason', () => {
  assert.deepEqual(detectProject(['v/v.xpr', 'v/v.srcs/sources_1/top.v']), { software: 'vivado', path: 'v/v.xpr', error: 'Silinx does not read or write an AMD Vivado project (.xpr) yet.' });
  assert.deepEqual(detectProject(['q.qpf', 'q.qsf', 'q.v']), { software: 'quartus', path: 'q.qpf', error: 'Silinx does not read or write an Intel Quartus project (.qpf, .qsf) yet.' });
  assert.equal(detectProject(['q.qsf']).software, 'quartus');
});

test('#8837 detectProject: no project file refused, what it looks for listed', () => {
  for (const paths of [[], ['top.vhd', 'readme.md'], new Set(['a.silinx.json.bak', 'mysilinx.json'])]) {
    assert.deepEqual(detectProject(paths), { error: `No project found: Silinx looks for ${LOOK}.` });
  }
});

test('#8837 detectProject: silinx.json wins over the others, and says so; then a .xise over a .xpr', () => {
  assert.deepEqual(detectProject(['silinx.json', 'p.xise', 'src/top.vhd']), { software: 'silinx', path: 'silinx.json', found: 'Silinx project: silinx.json (silinx.json taken over p.xise)' });
  // (deeper or not: the silinx.json)
  assert.equal(detectProject(['p.xise', 'v.xpr', 'copy/silinx.json']).software, 'silinx');
  assert.deepEqual(detectProject(['p.xise', 'v.xpr', 'q.qsf']), { software: 'xilinx', path: 'p.xise', found: 'Xilinx ISE project: p.xise (p.xise taken over v.xpr, q.qsf)' });
  // an explicit format wins (the MCP's): its file or none
  assert.deepEqual(detectProject(['silinx.json', 'p.xise'], 'xilinx'), { software: 'xilinx', path: 'p.xise', found: 'Xilinx ISE project: p.xise (p.xise taken over silinx.json)' });
  assert.deepEqual(detectProject(['p.xise'], 'silinx'), { error: 'No Silinx project found: no silinx.json in it.' });
  assert.deepEqual(detectProject(['silinx.json'], 'xilinx'), { error: 'No Xilinx ISE project found: no .xise in it.' });
});

test('#8837 detectProject: two projects side by side refused, which one not guessed', () => {
  assert.deepEqual(detectProject(['lab/a.xise', 'lab/b.xise', 'lab/top.vhd']), { software: 'xilinx', path: 'lab/a.xise',
    error: '2 Xilinx ISE projects side by side (a.xise, b.xise): choose one, its .xise with its sources, or a folder that holds only it.' });
  assert.deepEqual(detectProject(['all/a/silinx.json', 'all/b/silinx.json']), { software: 'silinx', path: 'all/a/silinx.json',
    error: '2 Silinx projects side by side (all/a/silinx.json, all/b/silinx.json): choose one, its own folder or its .zip.' });
});

test('#8837 projectFile: what the import takes, a silinx.json first (server/project-zip.js, web/js/project-store.js)', () => {
  assert.deepEqual(projectFile(['p.xise', 'silinx.json']), { software: 'silinx', path: 'silinx.json', same: ['silinx.json'] });
  assert.equal(projectFile(['p.xise', 'silinx.json'], 'xilinx').path, 'p.xise');
  assert.equal(projectFile(['top.v']), undefined);
});

test('#8849 describesFiles: a Silinx project\'s description (its files listed), not Silinx\'s settings alone', () => {
  assert.equal(describesFiles(JSON.stringify({ name: 'p', files: [] })), true);
  assert.equal(describesFiles('﻿{"files":[{"path":"src/top.vhd"}]}'), true);
  for (const t of [JSON.stringify({ board: 'basys2', stimuli: {} }), '{ broken', '[1,2]', 'null', '', null, JSON.stringify({ files: 'src' })]) assert.equal(describesFiles(t), false, String(t));
  assert.equal(silinxJsonOf(['p/old/silinx.json', 'p/silinx.json', 'p/top.xise']), 'p/silinx.json');
  assert.equal(silinxJsonOf(['p/top.xise']), undefined);
});

test('#8849 a .xise with a silinx.json of settings: the ISE project, the settings with it, said; a silinx.json of settings alone still Silinx\'s', () => {
  const settings = { silinxProject: false };
  assert.deepEqual(detectProject(['p/p.xise', 'p/silinx.json', 'p/top.vhd'], null, settings), { software: 'xilinx', path: 'p/p.xise', found: 'Xilinx ISE project: p.xise (silinx.json\'s settings with it)' });
  assert.equal(detectProject(['p.xise', 'silinx.json', 'v.xpr'], null, settings).found, 'Xilinx ISE project: p.xise (silinx.json\'s settings with it; p.xise taken over v.xpr)');
  assert.deepEqual(projectFile(['silinx.json', 'p.xise'], null, settings), { software: 'xilinx', path: 'p.xise', same: ['p.xise'] });
  assert.deepEqual(detectProject(['silinx.json', 'top.vhd'], null, settings), { software: 'silinx', path: 'silinx.json', found: 'Silinx project: silinx.json' });
  // (a Silinx project's description: silinx.json taken, as before)
  assert.equal(detectProject(['silinx.json', 'p.xise']).software, 'silinx');
});

test('#8849 ISE_ONLY_OUTPUT: ISE\'s own outputs, a part of ISE_OUTPUT, not the files a Silinx project may hold', () => {
  for (const p of ['top.ngc', 'p/top.ncd', '_xmsgs/xst.xmsgs', 'xst/work/hdpdeps.ref', '_ngo/netlist.lst', 'iseconfig/p.projectmgr', 'top.syr', 'top.twr', 'p.gise', 'planAhead_run_1/x.log']) {
    assert.ok(ISE_ONLY_OUTPUT.test(p), p);
    assert.ok(ISE_OUTPUT.test(p), `${p}: ISE_OUTPUT's too`);
  }
  for (const p of ['constraints/top.pcf', 'docs/notes.html', 'src/rom.bin', 'data.xml', 'run.log', 'cfg.ini', 'src/top.vhd', 'xstuff/a.v', 'src/xst.v']) assert.equal(ISE_ONLY_OUTPUT.test(p), false, p);
});
