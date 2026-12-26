// Silinx HLS's report as text, a module of its own (#1862, core/c-report-text.js out of core/c-report.js): it reads no board
// and no device, so it imports nothing; core/c-report.js still exports it, the same function, with all it exported before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as text from '../core/c-report-text.js';
import * as report from '../core/c-report.js';
import { cToHdl } from '../core/c-hdl.js';

test('#1862 the report\'s text imports nothing; core/c-report.js exports the same names, its function the same object', () => {
  assert.doesNotMatch(fs.readFileSync(new URL('../core/c-report-text.js', import.meta.url), 'utf8'), /^\s*import\b|\bimport\(|\bfrom\s*'/m);
  assert.deepEqual(Object.keys(text), ['cReportLines']);
  assert.deepEqual(Object.keys(report).sort(), ['cReportLines', 'hlsClockOf', 'hlsClockSource', 'hlsFamilyOf', 'hlsLutsOf', 'hlsMultsOf', 'hlsRoomOf']);
  assert.equal(report.cReportLines, text.cReportLines);
});

test('#1862 the text of a design\'s report, on its own', () => {
  const r = cToHdl('int add(int a, int b) { return a + b; }\n', { file: 'add.c', lang: 'verilog' });
  const { lines, warnings } = text.cReportLines(r, { path: 'src/add.c', lang: 'verilog', clock: 20, clockFrom: 'the default' });
  assert.deepEqual(lines.slice(0, 2), ["C Synthesis Report of 'add' (src/add.c, Verilog)", '']);
  assert.match(lines[2], /^Module: combinational/);
  assert.equal(lines[3], 'Target clock: 20 ns (the default)');
  assert.deepEqual(warnings, []);
});
