// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
//
// #1506: the micro80 example's light8080 core as a schematic laid out again with ELK: the same meaning (test/schbeautify-sheet.test.js
// the other examples'). In a file of its own (#6991: the whole example in one test took 15 minutes, light8080's ELK layout
// 9 of them); its columns, its schematic without a layout and micro80's other modules in
// test/schbeautify-sheet-micro80-columns.test.js. The checks in test/schbeautify-sheet-lib.mjs.
import { test } from 'node:test';
import { exampleModules, moduleLaidOut } from './schbeautify-sheet-lib.mjs';

const x = exampleModules('micro80-fpga');
test('#1506 the module light8080 of the example micro80-fpga as a schematic laid out again with ELK: the same meaning', () =>
  moduleLaidOut('micro80-fpga', x, x.own.find(m => m.name === 'light8080'), ['elk']));
