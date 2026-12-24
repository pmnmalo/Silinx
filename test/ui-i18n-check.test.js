// The UI tests' check of untranslated text (test/ui/i18n-check.js): a board's name, a maker's and a product's, is the same in
// Portuguese; RealDigital's boards in the board lists, marked experimental (#6886)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSame, untranslated } from './ui/i18n-check.js';

test('#6886 RealDigital\'s boards\' names are the same in Portuguese, as the other makers\' boards', () => {
  const names = ['RealDigital Boolean Board (experimental)', 'RealDigital Urbana (experimental)', 'Digilent Arty S7 (experimental)', 'TUL PYNQ-Z2 (experimental)'];   // (TUL's, #4692)
  for (const n of names) assert.equal(isSame(n), true, n);
  assert.deepEqual(untranslated(names, names), []);
  // a label of the application's own is still reported
  assert.deepEqual(untranslated(['New Project', ...names], ['New Project', ...names]), ['New Project']);
});

test('#6994 a path alone (a programmer found, its version) is data, the same in Portuguese; a label with a path in it is not', () => {
  const paths = ['/opt/homebrew/bin/openFPGALoader (1.2.0)', '/usr/bin/xc3sprog', '~/.silinx/config.json', 'C:\\Tools\\openFPGALoader.exe',
    'D:/tools/djtgcfg (2.5.4)', '@/usr/local/bin/openFPGALoader'];
  for (const p of paths) assert.equal(isSame(p), true, p);
  assert.deepEqual(untranslated(paths, paths), []);
  // labels are still reported: one that names a path, a path and words after it, a lone slash's words
  const labels = ['Settings file: /etc/silinx/config.json', '/usr/bin/xc3sprog not found', '/ Open Project', 'not found'];
  for (const l of labels) assert.equal(isSame(l), false, l);
  assert.deepEqual(untranslated(labels, labels), labels);
});
