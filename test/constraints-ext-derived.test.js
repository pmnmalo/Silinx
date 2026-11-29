// The constraints formats' extensions derived from their registry (#6071, the architecture audit #5902): the lists the
// IDE wrote by hand (core/flow-files.js, collab-doc.js, ident.js, import-gate.js, message-location.js, project-kind.js,
// source-types.js, import-source.js; server/mcp-constraints.js; web/js's design.js, processes.js, project.js, tasks.js)
// are the registry's now, and each matches the same names as its old regular expression (written out here as the
// reference) over every file kind, case, and near miss.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONSTRAINTS_EXTS, CONSTRAINTS_ALT } from '../packages/silinx-fpga/src/parts.js';
import { CONSTRAINTS_FILE } from '../core/flow-files.js';
import { sharedPath, editablePath } from '../core/collab-doc.js';
import { sourceBase } from '../core/ident.js';
import { kindOf } from '../core/import-gate.js';
import { messageLocation } from '../core/message-location.js';
import { hdlSideFile } from '../core/project-kind.js';
import { isConstraintsFile } from '../core/import-source.js';
import { importsOf } from '../core/source-types.js';

const EXTS = ['ucf', 'pcf', 'lpf', 'cst', 'ccf', 'xdc', 'qsf', 'sdc', 'vhd', 'vhdl', 'v', 'sv', 'vh', 'c', 'cc', 'cpp', 'h', 'hpp', 'mem', 'hex', 'coe',
  'ino', 'asm', 's', 'py', 'txt', 'md', 'bit', 'json', 'ucf2', 'xd', 'cs', 'qs'];
// every name: each extension, upper case too, in a folder, after a dot, with a suffix after it
const NAMES = EXTS.flatMap(e => [`top.${e}`, `src/top.${e.toUpperCase()}`, `a.b.${e}`, `top.${e}.bak`, `${e}`, `top${e}`]);
// the old regular expressions, as they were written by hand
const OLD = {
  file: /\.(ucf|pcf|lpf|cst|ccf|xdc|qsf)$/i,
  editable: /\.(vhd|vhdl|v|vh|sv|ucf|pcf|lpf|cst|ccf|xdc|qsf|c|cc|cpp|h|hpp|txt|md)$/i,
  source: /\.(vhd|vhdl|v|ucf|pcf|lpf|cst|ccf|xdc|qsf|mem|c|h|cpp|ino|asm|s|py|asm\.json|tt\.json|bool\.json|sch\.json|fsm\.json|pn\.json|circ\.json|regs\.json|lab\.json)$/i,
  gate: /\.(ucf|pcf|lpf|cst|ccf|xdc|qsf|sdc)$/i,
  hdlSide: /\.(vhdl?|v|sv|vh|svh|c|cc|cpp|cxx|h|hh|hpp|ucf|pcf|xdc|lpf|cst|ccf|qsf|mem|hex|coe)$/i,
  // (import-source.js's: the name's last part after a dot, or the whole name, in the list)
  imported: n => ['ucf', 'pcf', 'lpf', 'cst', 'ccf', 'xdc', 'qsf'].includes(String(n).split('.').pop().toLowerCase()),
};

test('#6071 the registry\'s extensions and alternation: the lists as they were written', () => {
  assert.deepEqual(CONSTRAINTS_EXTS, ['.ucf', '.pcf', '.lpf', '.cst', '.ccf', '.xdc', '.qsf']);
  assert.equal(CONSTRAINTS_ALT, 'ucf|pcf|lpf|cst|ccf|xdc|qsf');
  // (the MCP's message, as it was written: (.ucf, .pcf, .lpf, .cst, .ccf, .xdc, .qsf))
  assert.equal(CONSTRAINTS_EXTS.join(', '), '.ucf, .pcf, .lpf, .cst, .ccf, .xdc, .qsf');
});

test('#6071 every derived match the same as the old regular expression\'s, over every name', () => {
  for (const n of NAMES) {
    assert.equal(CONSTRAINTS_FILE.test(n), OLD.file.test(n), `CONSTRAINTS_FILE ${n}`);
    if (sharedPath(n)) assert.equal(editablePath(n), OLD.editable.test(n), `editablePath ${n}`);
    assert.equal(sourceBase(n), n.trim().replace(OLD.source, ''), `sourceBase ${n}`);
    assert.equal(kindOf(n) === 'constraints', OLD.gate.test(n), `kindOf ${n}: ${kindOf(n)}`);
    assert.equal(hdlSideFile(n), OLD.hdlSide.test(n), `hdlSideFile ${n}`);
    assert.equal(isConstraintsFile(n), OLD.imported(n), `isConstraintsFile ${n}`);
  }
  // (a message's file at its line: every constraints format, and the SDC)
  for (const e of [...CONSTRAINTS_EXTS, '.sdc']) assert.deepEqual(messageLocation(`ERROR: c/top${e}:7: x`), { file: `c/top${e}`, line: 7 }, e);
  assert.equal(messageLocation('ERROR: c/top.ucf2:7: x'), null);
  // (an FPGA's Import Source: every format's extension, as it was)
  for (const e of CONSTRAINTS_EXTS) assert.ok(importsOf('fpga').includes(e), e);
});
