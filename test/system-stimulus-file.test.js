// A System's stimulus file read and made without its run (#6059, part of #5093: core/bench-stimulus-file.js, moved out of
// core/bench-stimulus.js so that the page's Simulation Properties load no emulator at its start): the same names as
// core/bench-stimulus.js's, and the module alone imports nothing of the System's emulation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as file from '../core/bench-stimulus-file.js';
import * as stimulus from '../core/bench-stimulus.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('#6059 core/bench-stimulus.js gives the file\'s names as before, the same ones', () => {
  assert.deepEqual(Object.keys(file).sort(), ['STIMULUS_FORMAT', 'isStimulusFile', 'newStimulus', 'readStimulus', 'setsControls']);
  for (const k of Object.keys(file)) assert.equal(stimulus[k], file[k], k);
});

test('#6059 a stimulus file: its name, a new one read back, the files refused', () => {
  assert.deepEqual(['sim/a.stim.json', 'A.STIM.JSON', 'a.json', 'stim.json.bak', ''].map(file.isStimulusFile), [true, true, false, false, false]);
  assert.equal(file.newStimulus(), '{\n  "format": "silinx-stimulus",\n  "version": 1,\n  "controls": [],\n  "type": [],\n  "expect": []\n}\n');
  assert.deepEqual(file.readStimulus(file.newStimulus()), { stimulus: { controls: [], type: [], expect: [] } });
  const step = { node: 'fpga', control: 'BTN0', on: true, at_ns: 1e6 };
  assert.deepEqual(file.readStimulus(JSON.stringify({ format: 'silinx-stimulus', version: 1, controls: [step] })), { stimulus: { controls: [step], type: [], expect: [] } });
  assert.match(file.readStimulus('').error, /^not JSON: /);
  assert.deepEqual(file.readStimulus('null'), { error: 'not a stimulus file (its format is not \'silinx-stimulus\')' });
  assert.deepEqual(file.readStimulus('{"format":"silinx-stimulus","version":1,"controls":3}'), { error: 'controls: a list' });
  assert.deepEqual([file.setsControls({ controls: [step] }), file.setsControls({}), file.setsControls(undefined)], [true, false, false]);
});

test('#6059 the file\'s module imports nothing (no emulator behind it)', () => {
  const text = fs.readFileSync(path.join(ROOT, 'core/bench-stimulus-file.js'), 'utf8');
  assert.deepEqual(text.match(/^\s*(import|export)\b[^;]*\bfrom\b.*$/gm) || [], []);
});

test('#8940 the specification\'s stimulus format names a step\'s device by the keys the examples\' files and the reader use (node, terminal)', () => {
  const spec = fs.readFileSync(path.join(ROOT, 'docs/SPECIFICATION.md'), 'utf8');
  const line = spec.slice(spec.indexOf('"format": "silinx-stimulus"'), spec.indexOf('`.', spec.indexOf('"format": "silinx-stimulus"')));
  const keysOf = (list) => [...line.slice(line.indexOf(`"${list}": [`)).matchAll(/\{([^}]*)\}/g)][0][1].match(/"(\w+)"/g).map((k) => k.slice(1, -1));
  assert.deepEqual(keysOf('controls'), ['node', 'control', 'on', 'value', 'at_ns']);
  assert.deepEqual(keysOf('expect'), ['node', 'pin', 'value', 'at_ns']);
  // (the examples' stimulus files: their steps' keys among the specification's)
  const used = new Set();
  for (const ex of fs.readdirSync(path.join(ROOT, 'examples'))) {
    const dir = path.join(ROOT, 'examples', ex);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const f of fs.readdirSync(dir, { recursive: true }).filter((f) => file.isStimulusFile(String(f)))) {
      const s = file.readStimulus(fs.readFileSync(path.join(dir, String(f)), 'utf8')).stimulus;
      for (const step of [...s.controls, ...s.expect]) for (const k of Object.keys(step)) used.add(k);
    }
  }
  assert.ok(used.has('node') && !used.has('device'), [...used].join(', '));
});
