// A project's part packages (#6394, core/part-package.js): read with its KiCad parts (useProjectParts), each package
// checked again, one refused said with its reason; a truth table's part simulated (Try it's engine) as its table says,
// its generated HDL compiled, elaborated and simulated in VHDL and in Verilog with no warnings, the same outputs; a
// drawn-only part on a pin header, driving nothing; Import Part…'s importPartText (written back, a replacement refused
// unless asked); the warnings of a table that reads not every input.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { partPackagesOf, partDefOf, importPartText, isPartPackageFile, partPackagePath, tableHdl, partWarnings, partSummary, sha256Of } from '../core/part-package.js';
import { checkPartText, checkPart, partFile } from '../core/part-check.js';
import { useProjectParts } from '../core/circuit-kicad.js';
import { partDef, setProjectParts, partsList } from '../core/circuit-parts.js';
import { checkCircuit } from '../core/circuit-check.js';
import { createCircuitSim } from '../core/circuit-sim.js';
import { generateCircuit } from '../core/circuit-hdl.js';
import { circuitPorts, newCircuit, normalizeCircuit } from '../core/circuit.js';
import { compile, elaborate, simulate } from '../core/compile.js';
import { designChecks } from '../core/lint.js';
import { msiBench, circuitBench } from './circuit-helpers.mjs';

const TEXT = fs.readFileSync(new URL('./fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
const PATH = 'parts/maj3.silinx-part.json';
const store = (files) => ({ fileTree: async () => Object.keys(files), readFile: async (_, f) => files[f], writeFile: async (_, f, t) => { files[f] = t; } });
beforeEach(() => setProjectParts([]));

test('#6394 the package files: parts/<id>.silinx-part.json only', () => {
  assert.equal(isPartPackageFile(PATH), true);
  for (const f of ['parts/a/maj3.silinx-part.json', 'maj3.silinx-part.json', 'parts/Maj3.silinx-part.json', 'parts/maj3.json', 'parts/../maj3.silinx-part.json']) assert.equal(isPartPackageFile(f), false, f);
  assert.equal(partPackagePath('maj3'), PATH);
});

test('#6394 a table part: a chip of the library\'s kind, every pin of its DIP, its model its table', () => {
  const d = partDefOf(PATH, checkPartText(TEXT), { sha256: 'ab' });
  assert.equal(d.kind, 'ic');
  assert.equal(d.chip, 'p_maj3');
  assert.equal(d.family, 'ttl');
  assert.equal(d.tpd, 20);
  assert.equal(d.dip, 8);
  assert.deepEqual(d.pins.map((p) => `${p.n}:${p.dir}:${p.port ?? ''}@${p.dx},${p.dy}`), ['1:in:a@0,0', '2:in:b@1,0', '3:in:c@2,0', '4:gnd:gnd@3,0', '5:out:y@3,-3', '6:nc:@2,-3', '7:nc:@1,-3', '8:vcc:vcc@0,-3']);
  assert.deepEqual(d.kicad, { library: PATH, symbol: 'maj3', value: 'MAJ3', description: 'High when two or more of its three inputs are high', footprint: 'DIP-8_W7.62mm', author: 'Silinx', licence: 'CC-BY-4.0' });
  assert.deepEqual(d.pkg, { id: 'maj3', name: 'Majority of three', behaviour: 'table', revision: '1.0', category: 'Logic', sha256: 'ab' });
  const out = [];
  for (let c = 0; c < 8; c++) out.push(d.model({ a: c >> 2 & 1, b: c >> 1 & 1, c: c & 1 }).y);
  assert.deepEqual(out, [0, 0, 0, 1, 0, 1, 1, 1]);
});

test('#6394 a table\'s HDL: a case on its inputs, its first input the most significant, the last combination others', () => {
  const t = checkPartText(TEXT).behaviour;
  assert.deepEqual(tableHdl(t).vhdl, ['case slv3\'(i_a & i_b & i_c) is', '  when "000" => o_y <= \'0\';', '  when "001" => o_y <= \'0\';', '  when "010" => o_y <= \'0\';', '  when "011" => o_y <= \'1\';',
    '  when "100" => o_y <= \'0\';', '  when "101" => o_y <= \'1\';', '  when "110" => o_y <= \'1\';', '  when others => o_y <= \'1\';', 'end case;']);
  assert.deepEqual(tableHdl(t).verilog.slice(0, 2), ['case ({i_a, i_b, i_c})', '  3\'b000: begin o_y = 1\'b0; end']);
  assert.equal(tableHdl(t).verilog.at(-2), '  default: begin o_y = 1\'b1; end');
  // one input: a case on the std_logic itself
  const inv = checkPart({ ...JSON.parse(TEXT), behaviour: { kind: 'table', delay: 5, inputs: ['A'], outputs: ['Y'], rows: [['0', '1'], ['1', '0']] } }).behaviour;
  assert.deepEqual(tableHdl(inv).vhdl, ['case i_a is', '  when \'0\' => o_y <= \'1\';', '  when others => o_y <= \'0\';', 'end case;']);
});

// ------------------------------------------------------------------ in a circuit
const LANGS = ['vhdl', 'verilog'];
const file = (lang) => (lang === 'vhdl' ? 'dut.vhd' : 'dut.v');
const hdlDiags = (lang, code, top) => { const lib = compile([{ path: file(lang), text: code }]); const d = elaborate(lib, top); return [...lib.errors, ...d.diags, ...designChecks(lib, d, { lint: true })].map((e) => `${e.severity}: ${e.message}`); };
function hdlRun(m, lang, vectors) {
  const { inputs, outputs } = circuitPorts(m);
  const r = simulate([{ path: file(lang), text: generateCircuit(m, lang).code }, { path: 'tb.v', text: circuitBench(m, vectors, { ins: inputs.map((x) => x.name), outs: outputs.map((x) => x.name) }) }], 'tb', { until: 1e9 });
  assert.deepEqual(r.errors, []);
  return r.sim.log.map((e) => String(e.text).trim()).filter((s) => /^[01xz]+$/.test(s));
}
function engineRun(m, vectors) {
  const { inputs, outputs } = circuitPorts(m), sim = createCircuitSim(m);
  sim.run();
  return vectors.map((v) => { for (const i of inputs) sim.set(i.part, v[i.name] === 1); sim.run(); return outputs.map((o) => sim.outputs()[o.name]).join(''); });
}
const VECTORS = Array.from({ length: 8 }, (_, c) => ({ a: c >> 2 & 1, b: c >> 1 & 1, c: c & 1 }));
const WANT = ['0', '0', '0', '1', '0', '1', '1', '1'];

test('#6394 a table part in a circuit: no check\'s warning, simulated as its table, its HDL the same in VHDL and in Verilog with no warnings', async () => {
  const r = await useProjectParts(store({ [PATH]: TEXT }), 'p');
  assert.deepEqual([r.errors, r.notes, r.skipped], [[], [], []]);
  assert.equal(partDef(PATH).chip, 'p_maj3');
  const m = msiBench(PATH, { name: 'maj' });
  assert.deepEqual(checkCircuit(m), []);
  assert.deepEqual(engineRun(m, VECTORS), WANT);
  for (const lang of LANGS) {
    const code = generateCircuit(m, lang).code;
    assert.match(code, /Parts {7}: U1 \(MAJ3, by its truth table\)/, lang);
    assert.match(code, lang === 'vhdl' ? /^entity maj_p_maj3 is/m : /^module maj_p_maj3 /m, lang);
    assert.deepEqual(hdlDiags(lang, code, 'maj'), [], `${lang}: no warnings`);
    assert.deepEqual(hdlRun(m, lang, VECTORS), WANT, lang);
  }
});

test('#6394 a drawn-only part: on its header\'s places, driving nothing; Check Circuit\'s warning', async () => {
  const m0 = JSON.parse(TEXT);
  const pkg = partFile(checkPart({ ...m0, id: 'sensor', number: 'SN-1', footprint: 'PinHeader_1x04_P2.54mm', family: undefined, pins: [{ n: 1, name: 'VCC', dir: 'vcc' }, { n: 2, name: 'GND', dir: 'gnd' }, { n: 3, name: 'OUT', dir: 'out' }, { n: 4, name: 'EN', dir: 'in' }], behaviour: { kind: 'drawn' } })).text;
  await useProjectParts(store({ 'parts/sensor.silinx-part.json': pkg }), 'p');
  const d = partDef('parts/sensor.silinx-part.json');
  assert.equal(d.kind, 'drawn');
  assert.deepEqual(d.pins.map((p) => `${p.n}:${p.dir}:${p.pinDir}@${p.dx},${p.dy}`), ['1:none:vcc@0,0', '2:none:gnd@1,0', '3:none:out@2,0', '4:none:in@3,0']);
  const c = newCircuit('drawn', 'vhdl', { breadboard: false });
  c.parts.push({ id: 'M1', type: 'parts/sensor.silinx-part.json', x: 0, y: 0 });
  assert.deepEqual(checkCircuit(normalizeCircuit(c)).map((x) => `${x.severity}: ${x.message}`), ['warning: M1 (SN-1) is drawn only: it is not simulated and its pins drive nothing']);
  assert.deepEqual(partsList().filter((x) => x.type.startsWith('parts/')).map((x) => [x.type, x.kind, x.behavesAs]), [['parts/sensor.silinx-part.json', 'drawn', null]]);
});

test('#6394 a project\'s packages read again: one refused said with its reason, one whose id is not its name, KiCad\'s parts alongside', async () => {
  const bad = TEXT.replace('"family": "ttl"', '"family": "ecl"');
  const r = await partPackagesOf({ [PATH]: TEXT, 'parts/bad.silinx-part.json': bad.replace('"id": "maj3"', '"id": "bad"'), 'parts/other.silinx-part.json': TEXT, 'parts/x.kicad_sym': '' });
  assert.deepEqual(r.errors, ['parts/bad.silinx-part.json: "family" is not one of ttl, cmos', 'parts/other.silinx-part.json: its id "maj3" is not its file\'s name']);
  assert.deepEqual(r.defs.map((d) => d.type), [PATH]);
  assert.equal(r.defs[0].pkg.sha256, await sha256Of(TEXT));
  assert.equal(r.defs[0].pkg.sha256.length, 64);
  // through useProjectParts: the errors said with KiCad's
  const u = await useProjectParts(store({ 'parts/bad.silinx-part.json': '{' }), 'p');
  assert.deepEqual(u.errors, ['parts/bad.silinx-part.json: the part\'s file is not JSON (Expected property name or \'}\' in JSON at position 1 (line 1 column 2))']);
});

test('#6394 the warnings: an input the table reads not, an input - in every row', async () => {
  const m = JSON.parse(TEXT);
  const p = checkPart({ ...m, pins: [...m.pins, { n: 6, name: 'D', dir: 'in' }], behaviour: { ...m.behaviour, inputs: ['A', 'B', 'C'], rows: [['--0', '0'], ['--1', '1']] } });
  assert.deepEqual(partWarnings(p), ['its input pin 6 (D) is not one of its table\'s inputs: it reads it not', 'its table\'s input A is - in every row: no output depends on it',
    'its table\'s input B is - in every row: no output depends on it']);
  assert.deepEqual(partWarnings(checkPartText(TEXT)), []);
  assert.equal(partSummary(p), 'a truth table of 3 input(s) and 1 output(s), its delay 20 ns');
  const r = await partPackagesOf({ [PATH]: partFile(p).text });
  assert.deepEqual(r.notes, partWarnings(p).map((w) => `${PATH}: ${w}`));
});

test('#6394 importPartText: checked, written back; a part of that id there already replaced only when asked; a refused one writes nothing', async () => {
  const files = {};
  const messy = JSON.stringify(JSON.parse(TEXT));
  const r = await importPartText(store(files), 'p', messy);
  assert.deepEqual(r.lines, [`${PATH} written: MAJ3, Majority of three: a truth table of 3 input(s) and 1 output(s), its delay 20 ns`]);
  assert.equal(files[PATH], TEXT, 'written back from what passed');
  await assert.rejects(importPartText(store(files), 'p', TEXT), { message: `${PATH}: the project has a part maj3 already (replace: true replaces it)` });
  const again = await importPartText(store(files), 'p', TEXT, { replace: true });
  assert.equal(again.replaced, true);
  assert.match(again.lines[0], /^parts\/maj3\.silinx-part\.json replaced: /);
  const none = {};
  await assert.rejects(importPartText(store(none), 'p', TEXT.replace('"in"', '"input"')), { message: 'pin 1\'s "dir" is not one of in, out, inout, vcc, gnd, passive, nc' });
  assert.deepEqual(none, {}, 'nothing written');
});
