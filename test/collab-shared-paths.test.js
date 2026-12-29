// core/collab-shared-paths.js (#8432): the shared project's paths, moved out of core/collab-doc.js so the page's
// start-up loads no Yjs for them; collab-doc.js still exports the same functions (the start-up's closure:
// test/boot-size.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { sharedPath, editablePath } from '../core/collab-shared-paths.js';
import * as doc from '../core/collab-doc.js';
import { DEVICE_IMPORTS } from '../core/source-types.js';

test('#8432 sharedPath: a relative path inside the project, not of build/, not hidden, not silinx.json', () => {
  for (const p of ['top.vhd', 'src/top.v', 'lib/a/b.c', 'Build.txt', 'uno/build/uno.hex', 'src/build/x.v', 'pico/x.uf2']) assert.equal(sharedPath(p), true, p);
  for (const p of ['', '/abs.vhd', 'C:/x.vhd', 'a\\b.vhd', 'a\0b', '../x.vhd', 'a/../b', './a', 'a//b', '.git/x', 'src/.hidden',
    'build/top.bit', 'BUILD/x', 'pico/build/pico.uf2', 'pico/Build/pico.UF2', 'silinx.json', 'x'.repeat(513), null, 7]) assert.equal(sharedPath(p), false, String(p));
});

test('#8432 editablePath: the text files an editor may change, never a drawing nor the settings', () => {
  for (const p of ['top.vhd', 'a.vhdl', 'b.v', 'c.sv', 'd.vh', 'pins.ucf', 'pins.xdc', 'pins.pcf', 'm.c', 'm.cpp', 'm.h', 'notes.md', 'r.txt'])
    assert.equal(editablePath(p), true, p);
  for (const p of ['top.sch.json', 'fsm.fsm.json', 'silinx.json', 'build/top.vhd', '.top.vhd', 'logo.png', 'a.bit'])
    assert.equal(editablePath(p), false, p);
});

test('#8432 core/collab-doc.js exports the same functions, and the new module imports no Yjs', () => {
  assert.equal(doc.sharedPath, sharedPath);
  assert.equal(doc.editablePath, editablePath);
  assert.doesNotMatch(fs.readFileSync(new URL('../core/collab-shared-paths.js', import.meta.url), 'utf8'), /^import .*(yjs|collab-doc)/m);
});

test('#11642 an editor changes the text sources of every device: all that Import Files takes, but a build\'s .hex, a memory\'s .mem and a drawing', () => {
  const ends = [...new Set(Object.values(DEVICE_IMPORTS).flat())];
  assert.ok(['.ino', '.py', '.S', '.asm', '.vhd'].every(e => ends.includes(e)));
  assert.deepEqual(ends.filter(e => !editablePath(`uno/src/x${e}`)).sort(), ['.hex', '.json', '.mem']);
  assert.equal(editablePath('pic/startup.ld'), true);
});
