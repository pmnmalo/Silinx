// UI (#11630): an FPGA's own chip, with no board, beside an Arduino Uno: its I/O Pin Planning opens; its Back-annotate Pin
// Locations, its ports with no pin, builds it, asks to write the pins the tools chose, and writes them to its constraints
// file, made and named on the bench; Check Bench has no word of a chip that is not built. In Portuguese. Before, its build was
// refused beside another device.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const file = (f) => path.join(env.server.workspace, 'BareChip', f);
const PART = (id, type, label, x, more = {}) => ({ id, type, x, y: 0, label, ...more });
const UCF = 'c/constraints/top.ucf';   // (none yet: its top's, made there, #11660)
const NO_LOC = 'WARNING: 3 port bit(s) have no LOC constraint (a, b, y): Silinx assigns free I/O pins automatically - do NOT program real hardware with this bitstream';
const annotate = (page) => page.eval(async () => {
  const { projectNodes } = await import('/js/design-bench.js');
  (await import('/js/device-views.js')).pins(projectNodes().find((n) => n.id === 'c'));
});

// (a Spartan-3E's chip: an iCE40's toolchain has no Back-annotate, and its row is not offered)
uiTest('#11630 a bare chip beside an Uno: I/O Pin Planning, Back-annotate\'s question and the pins it writes; Portuguese', E, async (page) => {
  for (const [f, t] of Object.entries({ 'c/src/top.v': 'module top(input a, input b, output y);\n  assign y = a & b;\nendmodule\n',
    'silinx.json': JSON.stringify({ format: 6, name: 'BareChip', profile: 'system', files: [{ path: 'c/src/top.v', lang: 'verilog', role: 'design' }] }),
    'bench.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', wires: [],
      parts: [PART('U1', 'chip:xc3s250e-cp132', 'c', 0, { module: 'top', lang: 'verilog' }), PART('B1', 'arduino-uno', 'uno', 400)] }) })) {
    fs.mkdirSync(path.dirname(file(f)), { recursive: true });
    fs.writeFileSync(file(f), t);
  }
  await page.openProject('BareChip');
  await page.eval(async () => (await import('/js/bench-constraints-ui.js')).openNodePins('c'));
  await page.waitFor(() => !!window.SilinxApp.findDoc('pins:c'), [], { what: 'its I/O Pin Planning' });
  await page.eval(async () => { const { closeDoc } = await import('/js/documents.js'); await closeDoc(window.SilinxApp.findDoc('pins:c')); });

  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await annotate(page);
    const asked = await page.waitFor((f) => { const d = document.querySelector('.dlg'); return d && d.textContent.includes(f) && d.textContent; }, [UCF], { what: 'the question', timeout: 40000 });
    assert.match(asked, /3 /);
    await page.eval(() => document.querySelector('.dlg .dlg-buttons button.primary, .dlg .dlg-buttons button').click());
    await page.waitNoDialog();
    await page.waitConsole(/Back-annotated 3 pin location\(s\) into c\/constraints\/top\.ucf\.|Anotada\(s\) 3 localização\(ões\) de pinos em c\/constraints\/top\.ucf\./);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.equal((fs.readFileSync(file(UCF), 'utf8').match(/^NET "[aby]" LOC = "\w+";$/gm) ?? []).length, 3);
  assert.equal(JSON.parse(fs.readFileSync(file('bench.circ.json'), 'utf8')).parts.find((p) => p.id === 'U1').constraints, UCF);
  assert.deepEqual([...new Set(await problems(page))], [NO_LOC]);
  // (again: every port has its pin, nothing asked)
  await annotate(page);
  await page.waitConsole(/every port already has a LOC/, { timeout: 40000 });
});
