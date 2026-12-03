// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
//
// #1506: the micro80 example's light8080 core laid out again in columns and as a schematic without a layout, and micro80's
// other modules as schematics laid out again (with ELK and with the columns): the same meaning. light8080 with ELK in
// test/schbeautify-sheet-micro80.test.js (#6991: each file within a test file's 15 minutes); the checks in
// test/schbeautify-sheet-lib.mjs.
import { test } from 'node:test';
import { exampleModules, moduleLaidOut } from './schbeautify-sheet-lib.mjs';

const x = exampleModules('micro80-fpga');
const core = x.own.find(m => m.name === 'light8080');
test('#1506 the module light8080 of the example micro80-fpga as a schematic laid out again in columns: the same meaning', () =>
  moduleLaidOut('micro80-fpga', x, core, ['columns']));
test('#1506 the module light8080 of the example micro80-fpga as a schematic without a layout: the same meaning', () =>
  moduleLaidOut('micro80-fpga', x, core, ['plain']));
for (const m of x.own.filter(m => m !== core)) {
  test(`#1506 the module ${m.name} of the example micro80-fpga as a schematic laid out again (with ELK and with the columns): the same meaning`, () => moduleLaidOut('micro80-fpga', x, m));
}
