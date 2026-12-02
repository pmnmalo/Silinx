// The UI tests' check of untranslated text (test/ui/i18n-check.js): a board's name, a maker's and a product's, is the same in
// Portuguese; RealDigital's boards in the board lists, marked experimental (#6886)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSame, untranslated } from './ui/i18n-check.js';

test('#6886 RealDigital\'s boards\' names are the same in Portuguese, as the other makers\' boards', () => {
  const names = ['RealDigital Boolean Board (experimental)', 'RealDigital Urbana (experimental)', 'Digilent Arty S7 (experimental)'];
  for (const n of names) assert.equal(isSame(n), true, n);
  assert.deepEqual(untranslated(names, names), []);
  // a label of the application's own is still reported
  assert.deepEqual(untranslated(['New Project', ...names], ['New Project', ...names]), ['New Project']);
});
