// The known differences with MPLAB X's simulator (test/pic24-known-lib.mjs, #10878): the list's rules, each broken one said;
// a list held against a program's differences: one that is not listed, one that is not there any more, another value, the
// end; the comparison's steps that are not a row each (a skip over two words, a trap's entry); the candidates' lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DspicNode } from '../packages/silinx-pic24/src/dspic/index.js';
import { parseKnown, checkKnown, candidates, strangers } from './pic24-known-lib.mjs';
import { build, compareTrace, differences, silinxRow } from './pic24-dspic-trace-lib.mjs';
import * as pic18 from './pic24-pic18-trace-lib.mjs';
import { configWith } from './pic24-pic18-lib.mjs';
import { writeHex, wordBytes, device } from '../packages/silinx-pic24/src/pic18/index.js';

const REASONS = 'reason dc open #10960: the digit carry\nreason rst simulator DS70616G section 4.4.4: W15\nreason t open #10961: a timer\n';
const LIST = `# a comment\n${REASONS}alu 3-4 SR 0001 0101 dc\nalu 5- SR 0002 0103 dc+t\nalu 0-1 W15 -0800 rst\nalu 7- end t\n`;
const d = (row, column, mplab, silinx) => ({ row, column, mplab, silinx });
const FOUND = { rows: 7, end: 7, diffs: [d(0, 'W15', 0x800, 0x1000), d(1, 'W15', 0x2800, 0x3000), d(3, 'SR', 1, 0x101), d(4, 'SR', 1, 0x101), d(5, 'SR', 2, 0x103), d(6, 'SR', 2, 0x103)] };
const without = (row, column) => ({ ...FOUND, diffs: FOUND.diffs.filter((x) => x.row !== row || x.column !== column) });

test('#10878 a list read; each rule broken said with its line', () => {
  const { reasons, lines } = parseKnown(LIST);
  assert.deepEqual([...reasons.keys()], ['dc', 'rst', 't']);
  assert.deepEqual(lines[1], { n: 6, program: 'alu', from: 5, to: Infinity, column: 'SR', mplab: 2, silinx: 0x103, why: ['dc', 't'] });
  assert.equal(lines[2].by, -0x800);
  for (const [text, why] of [
    ['alu 3 SR 0001 0101', 'known.txt:4: no reason'],
    ['alu 3- end', 'known.txt:4: no reason'],
    ['alu 3 SR 0001 0101 dd', 'known.txt:4: no reason dd above it'],
    ['alu 3 SR 0001 0101 dc+dd', 'known.txt:4: no reason dd above it'],
    ['alu 3 SR -0100 dc', 'known.txt:4: a distance is W15\'s alone'],
    ['alu 4-3 SR 0001 0101 dc', 'known.txt:4: rows 4-3'],
    ['alu 7 end t', 'known.txt:4: an end is to the last row: 79-'],
    ['alu 3 SR 00g1 0101 dc', 'known.txt:4: values 00g1 0101'],
    ['alu * SR 0001 0101 dc', 'known.txt:4: a line is: program rows register MPLAB-X\'s Silinx\'s reason'],
    ['reason dc open #1: again', 'known.txt:4: dc twice'],
    ['reason x open the digit carry', 'known.txt:4: x: an open reason names its issue'],
    ['reason x simulator #10960', 'known.txt:4: x: the simulator\'s names the document'],
    ['reason x ours #10960', 'known.txt:4: a reason is open or simulator'],
    ['alu 3 SR 0001 0101 dc', 'known.txt: no line has the reason rst'],
  ]) assert.throws(() => parseKnown(REASONS + text), (e) => e.message === why, `${text}: ${why}`);
});

test('#10878 a list against a program: nothing wrong; one more difference, one less, another value, another end, two lines for one', () => {
  const list = parseKnown(LIST), check = (found) => checkKnown(list, 'alu', found);
  assert.deepEqual(check(FOUND), []);
  assert.deepEqual(check({ ...FOUND, diffs: [...FOUND.diffs, d(2, 'W3', 5, 6)] }), ['not in the list: row 2: W3 MPLAB X 0x0005, Silinx 0x0006']);
  assert.deepEqual(check(without(4, 'SR')), ['line 5: row 4: SR does not differ any more']);
  assert.deepEqual(check(without(6, 'SR')), ['line 6: row 6: SR does not differ any more']);
  assert.deepEqual(check({ ...without(3, 'SR'), diffs: [...without(3, 'SR').diffs, d(3, 'SR', 1, 0x100)] }), ['line 5: not its values: row 3: SR MPLAB X 0x0001, Silinx 0x0100']);
  assert.deepEqual(check({ ...without(1, 'W15'), diffs: [...without(1, 'W15').diffs, d(1, 'W15', 0x2800, 0x3002)] }), ['line 7: not its values: row 1: W15 MPLAB X 0x2800, Silinx 0x3002']);
  assert.deepEqual(check({ ...FOUND, end: null }), ['line 8: the PC is MPLAB X\'s to the end']);
  assert.deepEqual(check({ ...FOUND, end: 6, rows: 6, diffs: FOUND.diffs.slice(0, -1) }), ['line 8: the PC is not MPLAB X\'s from row 6']);
  assert.deepEqual(checkKnown(list, 'shift', { rows: 3, end: 3, diffs: [] }), ['not in the list: the PC is not MPLAB X\'s from row 3']);
  assert.deepEqual(check({ rows: 4, end: 7, diffs: FOUND.diffs.slice(0, 3) }), ['line 5: 4 rows compared, not to 4', 'line 6: 4 rows compared, not to 5', 'not in the list: row 3: SR MPLAB X 0x0001, Silinx 0x0101']);
  assert.deepEqual(checkKnown(parseKnown(`${LIST}alu 4 SR 0001 0101 dc\n`), 'alu', FOUND), ['line 9: row 4\'s SR is in two lines']);
  assert.deepEqual(strangers(list, ['shift']), ['alu']);
});

test('#10878 the candidates: a program\'s runs, W15\'s by its distance, no reason written; with one each they are the list', () => {
  const lines = candidates('alu', FOUND);
  assert.deepEqual(lines, ['alu 0-1 W15 -0800', 'alu 3-4 SR 0001 0101', 'alu 5- SR 0002 0103', 'alu 7- end']);
  assert.throws(() => parseKnown(`${REASONS}${lines[1]}\n`), /known\.txt:4: no reason$/);
  assert.deepEqual(checkKnown(parseKnown(REASONS + lines.map((l, i) => `${l} ${['rst', 'dc', 'dc', 't'][i]}\n`).join('')), 'alu', FOUND), []);
});

test('#10878 a dsPIC33\'s steps in MPLAB X: a skip over two words is a row more, at the second word; a trap\'s entry in its instruction\'s step', () => {
  const p = build('main: mov #1, w1\n cpseq w1, w1\n goto done\n inc w1, w2\n mov #0x1001, w3\n mov [w3], w4\n nop\n bra done\n__AddressError: bclr INTCON1, #3\n retfie\ndone: bra done');
  const { cpu } = new DspicNode({ hex: p.hex }), rows = [silinxRow(cpu)];
  for (let i = 0; i < 9; i++) {
    const pc = cpu.pc;
    cpu.step();
    const row = silinxRow(cpu);
    if (cpu.pc === pc + 6) rows.push([pc + 4, ...row.slice(1)]);            // (the second word, a NOP)
    if (cpu.pc === p.labels.__AddressError) rows.pop();                      // (the entry with its instruction)
    rows.push(row);
  }
  const ref = { watch: [], rows };
  assert.deepEqual(differences(p.hex, ref), { rows: rows.length, diffs: [], end: null });
  assert.equal(compareTrace(p.hex, ref).divergence, null);
  // (another register in the second word's row, seen; the second word's row somewhere else, no such step)
  const at = rows.findIndex((r, i) => i && rows[i + 1]?.[0] === r[0] + 2 && rows[i - 1][0] === r[0] - 4), other = structuredClone(rows);
  other[at][3] ^= 4;
  assert.deepEqual(differences(p.hex, { watch: [], rows: other }).diffs.map((x) => [x.row, x.column]), [[at, 'W2']]);
  const lost = structuredClone(rows);
  lost[at][0] -= 2;
  assert.equal(differences(p.hex, { watch: [], rows: lost }).end, at);
});

test('#10878 a PIC18\'s skip over two words is a row more in MPLAB X too; a skip over one is not', () => {
  const { words } = pic18.assemble(' movlw 0\n tstfsz WREG\n goto done\n tstfsz WREG\n nop\n incf 0x01, f\ndone: bra done');
  const hex = writeHex({ 0: [...words].sort((x, y) => x[0] - y[0]).flatMap(([, w]) => wordBytes([w])), [device.CONFIG_BASE]: configWith() });
  const mcu = pic18.load(hex), rows = [pic18.silinxRow(mcu)];
  for (let i = 0; i < 6; i++) {
    const { pc } = mcu.cpu;
    pic18.step(mcu);
    const row = pic18.silinxRow(mcu);
    if (mcu.cpu.pc === pc + 6) rows.push([pc + 4, ...row.slice(1)]);
    rows.push(row);
  }
  assert.equal(rows.length, 8);
  assert.deepEqual(pic18.differences(hex, { watch: [], rows }), { rows: 8, diffs: [], end: null });
});
