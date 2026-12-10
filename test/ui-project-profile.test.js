// The UI tests make a project what it is by its bench (#5970; #7925 A3): a description's `profile` or old `kind` says
// what a project is only while its bench is not read (core/project-migrations.js describedShape: the profile first, the
// old `kind` only for a description with none), so a test that took a template's silinx.json (profile 'fpga') and wrote
// `kind: 'system'` over it kept an FPGA project: the Design pane showed no System row, and the tests waiting for it timed
// out on main. A UI test places its devices on the bench (or makes its project of that start), never writes what it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describedShape } from '../core/project-migrations.js';

const UI = path.join(import.meta.dirname, 'ui');

test('#5970 the profile wins over the old kind: a template\'s silinx.json given kind system stays a single device', () => {
  assert.equal(describedShape({ profile: 'fpga', kind: 'system' }), 'single');
  assert.equal(describedShape({ profile: 'system', board: null }), 'multi');
  assert.equal(describedShape({ kind: 'system' }), 'multi', 'a project of before, with no profile: its kind');
});

test('#5970 #7925 no UI test makes a project a System by writing its description\'s kind or profile over it', () => {
  const bad = fs.readdirSync(UI).filter((f) => f.endsWith('.test.js'))
    .flatMap((f) => fs.readFileSync(path.join(UI, f), 'utf8').split('\n').map((l, i) => [f, i + 1, l]))
    .filter(([, , l]) => /\.\.\.pj, (kind|profile): '/.test(l)).map(([f, n]) => `${f}:${n}`);
  assert.deepEqual(bad, []);
});
