// A part package checked (#6394, core/part-check.js): a good package read into the part Silinx uses and written back
// as it was; every value matched to its grammar; a truth table covering each combination once; and the hostile
// packages, each refused with its exact reason and nothing of it kept: a script, an event handler, url(), an entity,
// foreignObject, a link, a huge file, a name that is HTML (kept as a text), a datasheet that is not https:, keys the
// format has not (a prototype's too).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkPart, checkPartText, partFile, manifestOf, footprintOf, tableOutputs, PartError, PART_LIMITS, PART_FORMAT, PART_VERSION, PART_EXT } from '../core/part-check.js';
import { SVG_NS } from '../core/skin-svg.js';

const FIX = new URL('./fixtures/parts/maj3.silinx-part.json', import.meta.url);
const TEXT = fs.readFileSync(FIX, 'utf8');
const base = () => JSON.parse(TEXT);
const svg = (body) => `<svg xmlns="${SVG_NS}" viewBox="0 0 40 20">${body}</svg>`;
const refused = (m, reason) => assert.throws(() => checkPart(m), (e) => e instanceof PartError && e.message === reason, reason);
const drawn = (over = {}) => ({ format: PART_FORMAT, version: PART_VERSION, id: 'sensor', name: 'A sensor', number: 'SN-1', footprint: 'PinHeader_1x04_P2.54mm_Vertical',
  pins: [{ n: 1, name: 'VCC', dir: 'vcc' }, { n: 2, name: 'GND', dir: 'gnd' }, { n: 3, name: 'OUT', dir: 'out' }, { n: 4, name: 'EN', dir: 'in' }], behaviour: { kind: 'drawn' }, ...over });

test('#6394 a good package: read into the part, written back as it was (one pin and one row a line)', () => {
  const p = checkPartText(TEXT);
  assert.equal(p.id, 'maj3');
  assert.equal(p.number, 'MAJ3');
  assert.deepEqual(p.pins.map((x) => `${x.n}:${x.name}:${x.dir}`), ['1:A:in', '2:B:in', '3:C:in', '4:GND:gnd', '5:Y:out', '8:VCC:vcc']);
  assert.deepEqual(p.behaviour.inputs, ['A', 'B', 'C']);
  assert.ok(Object.isFrozen(p) && Object.isFrozen(p.pins[0]) && Object.isFrozen(p.behaviour.rows[0]), 'frozen through');
  assert.deepEqual(partFile(p), { name: `maj3${PART_EXT}`, text: TEXT });
  assert.deepEqual(JSON.parse(partFile(p).text), manifestOf(p));
  // its table's outputs, each combination
  assert.deepEqual(['000', '001', '010', '011', '100', '101', '110', '111'].map((c) => tableOutputs(p.behaviour, [...c])), ['0', '0', '0', '1', '0', '1', '1', '1']);
});

test('#6394 a drawn-only part: on a pin header, its texts trimmed, its datasheet an https: address, its drawing rebuilt', () => {
  const p = checkPart(drawn({ name: '  A sensor ', description: 'Reads a level', datasheet: 'https://example.com/ds.pdf', category: 'Sensors', revision: '2.1-b',
    source: 'a course', author: 'Someone', licence: 'CC-BY-4.0', drawing: svg('<rect x="1" y="1" width="38" height="18" fill="#123456"/>') }));
  assert.equal(p.name, 'A sensor');
  assert.equal(p.datasheet, 'https://example.com/ds.pdf');
  assert.equal(p.drawing, `<svg xmlns="${SVG_NS}" viewBox="0 0 40 20"><rect x="1" y="1" width="38" height="18" fill="#123456"/></svg>`);
  assert.deepEqual(p.behaviour, { kind: 'drawn' });
  assert.equal(p.family, undefined);
  assert.deepEqual(checkPartText(partFile(p).text), p, 'its file read back is the same part');
});

test('#6394 footprints: DIPs of 7.62 and 15.24 mm, pin headers of one or two rows at 2.54 mm; nothing else', () => {
  assert.deepEqual(footprintOf('DIP-8_W7.62mm'), { kind: 'dip', pins: 8, rows: 3 });
  assert.deepEqual(footprintOf('DIP-24_W15.24mm'), { kind: 'dip', pins: 24, rows: 6 });
  assert.deepEqual(footprintOf('PinHeader_1x04_P2.54mm_Vertical'), { kind: 'header', rows: 1, cols: 4, pins: 4 });
  assert.deepEqual(footprintOf('PinHeader_2x05_P2.54mm'), { kind: 'header', rows: 2, cols: 5, pins: 10 });
  for (const f of ['DIP-7_W7.62mm', 'DIP-2_W7.62mm', 'DIP-66_W15.24mm', 'DIP-8_W10.16mm', 'PinHeader_1x04_P2.00mm', 'PinHeader_3x04_P2.54mm', 'SOIC-8', 'Package_DIP:DIP-8_W7.62mm', '../DIP-8_W7.62mm']) {
    assert.equal(footprintOf(f), null, f);
  }
  refused({ ...base(), footprint: 'SOIC-8_3.9x4.9mm' }, '"footprint" is not a DIP (DIP-8_W7.62mm, 4 to 64 pins, 7.62 or 15.24 mm wide) nor a pin header (PinHeader_1x04_P2.54mm, one or two rows)');
});

test('#6394 the schema: unknown keys refused by their name, each value its grammar', () => {
  refused({ ...base(), script: 'alert(1)' }, 'the part has "script", which a part may not have');
  refused({ ...base(), onload: 'x' }, 'the part has "onload", which a part may not have');
  refused(JSON.parse(`{"__proto__": {"polluted": 1}, ${TEXT.trim().slice(1)}`), 'the part has "__proto__", which a part may not have');
  assert.equal({}.polluted, undefined, 'no prototype touched');
  refused({ ...base(), behaviour: { ...base().behaviour, code: 'return 1' } }, '"behaviour" has "code", which a part may not have');
  refused({ ...base(), pins: [{ n: 1, name: 'A', dir: 'in', onclick: 'x' }] }, 'pin 1 has "onclick", which a part may not have');
  refused({ ...base(), format: 'silinx-skin' }, 'the part\'s "format" is not "silinx-part"');
  refused({ ...base(), version: 2 }, 'the part\'s "version" is not 1');
  for (const id of ['Maj3', '3maj', 'm', 'maj-3', 'maj__3', 'maj_', '../maj3', 'a'.repeat(33)]) refused({ ...base(), id }, 'the part\'s "id" is not 2 to 32 lower-case letters, digits and single underscores, starting with a letter');
  refused({ ...base(), name: '' }, '"name" is not a text of 1 to 60 characters on one line');
  refused({ ...base(), name: 'a\nb' }, '"name" is not a text of 1 to 60 characters on one line');
  refused({ ...base(), name: 'evil\u202egnp.exe' }, '"name" is not a text of 1 to 60 characters on one line');
  refused({ ...base(), name: 'x'.repeat(61) }, '"name" is not a text of 1 to 60 characters on one line');
  refused({ ...base(), number: '<b>' }, '"number" is not a part number of 1 to 32 letters, digits and . _ + / -');
  refused({ ...base(), description: 7 }, '"description" is not a text of 1 to 300 characters on one line');
  refused({ ...base(), revision: '1 0' }, '"revision" is not 1 to 16 letters, digits and . + -');
  refused({ ...base(), family: 'lvttl' }, '"family" is not one of ttl, cmos');
  refused(null, 'the part is not an object');
  refused([], 'the part is not an object');
});

test('#6394 a name that is HTML is kept as a text, never read as markup (the interface shows it as a text)', () => {
  const p = checkPart({ ...base(), name: '<img src=x onerror=alert(1)>', description: '<script>alert(1)</script>' });
  assert.equal(p.name, '<img src=x onerror=alert(1)>');
  assert.equal(p.description, '<script>alert(1)</script>');
});

test('#6394 a datasheet: an https: address only', () => {
  for (const d of ['javascript:alert(1)', 'http://example.com/a.pdf', 'data:text/html,<b>', 'file:///etc/passwd', ['https:', '//u:p@example.com/'].join(''), 'https://exa mple.com', '//example.com', 'ftp://x/y', 5]) {
    refused({ ...base(), datasheet: d }, '"datasheet" is not an https: address');
  }
  assert.equal(checkPart({ ...base(), datasheet: 'https://example.com/a b'.replace(' ', '%20') }).datasheet, 'https://example.com/a%20b');
});

test('#6394 the pins: at most 64, each on its footprint once, its name an HDL-safe name once, its direction one of seven', () => {
  refused({ ...base(), pins: [] }, '"pins" is not a list of 1 to 64 pins');
  refused({ ...base(), footprint: 'DIP-64_W15.24mm', pins: Array.from({ length: 65 }, (_, k) => ({ n: k + 1, name: `P${k}`, dir: 'in' })) }, '"pins" is not a list of 1 to 64 pins');
  refused({ ...base(), pins: [{ n: 9, name: 'A', dir: 'in' }] }, 'pin 1\'s "n" is not a pin of its footprint (1 to 8)');
  refused({ ...base(), pins: [{ n: 1.5, name: 'A', dir: 'in' }] }, 'pin 1\'s "n" is not a pin of its footprint (1 to 8)');
  refused({ ...base(), pins: [{ n: 1, name: 'A', dir: 'in' }, { n: 1, name: 'B', dir: 'in' }] }, 'the pin 1 is listed twice');
  refused({ ...base(), pins: [{ n: 1, name: 'A', dir: 'in' }, { n: 2, name: 'a', dir: 'in' }] }, 'the pins 1 and 2 have the same name, a');
  for (const name of ['1A', 'a b', 'A__B', 'A_', '<b>', 'é', 'x'.repeat(17)]) refused({ ...base(), pins: [{ n: 1, name, dir: 'in' }] }, 'pin 1\'s "name" is not a name of 1 to 16 letters, digits and single underscores, starting with a letter');
  refused({ ...base(), pins: [{ n: 1, name: 'A', dir: 'input' }] }, 'pin 1\'s "dir" is not one of in, out, inout, vcc, gnd, passive, nc');
  refused({ ...base(), pins: base().pins.map((p) => (p.n === 1 ? { ...p, name: 'SIGNAL' } : p)), behaviour: { ...base().behaviour, inputs: ['SIGNAL', 'B', 'C'] } }, 'pin 1\'s name SIGNAL is a reserved word of VHDL or Verilog');
});

test('#6394 a truth table: a chip (DIP, VCC, GND, family), its inputs and outputs its pins, every combination once', () => {
  const t = base().behaviour, T = (b) => ({ ...base(), behaviour: { ...t, ...b } });
  refused({ ...base(), footprint: 'PinHeader_1x08_P2.54mm' }, 'a part with a table is a chip: its footprint a DIP');
  refused({ ...base(), pins: base().pins.filter((p) => p.dir !== 'vcc') }, 'a part with a table has one vcc pin');
  refused({ ...base(), pins: [...base().pins, { n: 7, name: 'VDD', dir: 'vcc' }] }, 'a part with a table has one vcc pin');
  refused({ ...base(), pins: [...base().pins, { n: 6, name: 'IO', dir: 'inout' }] }, 'a part with a table has no inout pin (its pin 6, IO)');
  refused({ ...base(), family: undefined }, 'a part with a table says its "family" (ttl or cmos): how its inputs read a floating pin');
  refused({ ...base(), behaviour: { kind: 'script' } }, '"behaviour" is not an object whose "kind" is one of drawn, table, fsm, hdl');
  refused({ ...base(), behaviour: { kind: 'drawn', rows: [] } }, '"behaviour" has "rows", which a part may not have');
  refused(T({ delay: -1 }), '"behaviour.delay" is not a whole number of nanoseconds from 0 to 1000');
  refused(T({ delay: 2.5 }), '"behaviour.delay" is not a whole number of nanoseconds from 0 to 1000');
  refused(T({ inputs: ['A', 'B', 'D'] }), '"behaviour.inputs" has "D", which is no pin\'s name');
  refused(T({ inputs: ['A', 'B', 'Y'] }), '"behaviour.inputs" has Y, whose pin 5 is out, not in');
  refused(T({ inputs: ['A', 'A', 'B'] }), '"behaviour.inputs" has A twice');
  refused(T({ inputs: [] }), '"behaviour.inputs" is not a list of 1 to 10 pins\' names');
  refused(T({ outputs: ['A'] }), '"behaviour.outputs" has A, whose pin 1 is in, not out');
  refused({ ...base(), pins: [...base().pins, { n: 6, name: 'Z', dir: 'out' }] }, 'the output pin 6 (Z) is not in "behaviour.outputs"');
  refused(T({ rows: [] }), '"behaviour.rows" is not a list of 1 to 1024 rows');
  refused(T({ rows: ['111 1'] }), 'row 1 is not a pair ["inputs", "outputs"]');
  refused(T({ rows: [['11', '1']] }), 'row 1\'s inputs "11" are not 3 of 0, 1 and -');
  refused(T({ rows: [['11x', '1']] }), 'row 1\'s inputs "11x" are not 3 of 0, 1 and -');
  refused(T({ rows: [['111', 'Z']] }), 'row 1\'s outputs "Z" are not 1 of 0 and 1');
  refused(T({ rows: [['11-', '1'], ['1-1', '1']] }), 'no row has the inputs 000 (A, B, C)');
  refused(T({ rows: [['---', '0'], ['111', '1']] }), 'rows 1 and 2 both have 111, with other outputs');
  // overlapping rows that agree: fine
  assert.equal(checkPart(T({ rows: [['---', '0'], ['000', '0']] })).behaviour.rows.length, 2);
  refused(T({ inputs: Array.from({ length: 11 }, (_, k) => `I${k}`) }), '"behaviour.inputs" is not a list of 1 to 10 pins\' names');
});

test('#6394 a table at its limits: 10 inputs, 1024 rows; its check stays quick', () => {
  const pins = [...Array.from({ length: 10 }, (_, k) => ({ n: k + 1, name: `I${k}`, dir: 'in' })), { n: 11, name: 'GND', dir: 'gnd' }, { n: 12, name: 'Y', dir: 'out' }, { n: 20, name: 'VCC', dir: 'vcc' }];
  const rows = Array.from({ length: 1024 }, (_, c) => [c.toString(2).padStart(10, '0'), String(c % 3 === 0 ? 1 : 0)]);
  const t0 = Date.now();
  const p = checkPart({ ...base(), footprint: 'DIP-20_W7.62mm', pins, behaviour: { kind: 'table', delay: 5, inputs: pins.slice(0, 10).map((x) => x.name), outputs: ['Y'], rows } });
  assert.equal(p.behaviour.rows.length, 1024);
  assert.ok(Date.now() - t0 < 2000, `${Date.now() - t0} ms`);
  refused({ ...base(), behaviour: { ...base().behaviour, rows: Array.from({ length: 1025 }, () => ['---', '0']) } }, '"behaviour.rows" is not a list of 1 to 1024 rows');
});

test('#6394 hostile drawings: each refused with its reason, nothing of it kept', () => {
  const d = (body, reason) => refused({ ...base(), drawing: body }, `"drawing": ${reason}`);
  d(svg('<script>alert(1)</script>'), 'the SVG has an element <script>, which a part\'s drawing may not have');
  d(`<svg xmlns="${SVG_NS}" viewBox="0 0 4 4" onload="alert(1)"><rect width="1" height="1"/></svg>`, '<svg> has an attribute onload, which a part\'s drawing may not have');
  d(svg('<rect width="1" height="1" fill="url(https://evil.example/x)"/>'), '<rect>\'s fill "url(https://evil.example/x)" is not a value it may have');
  d(`<!DOCTYPE svg [<!ENTITY x "y">]>${svg('<rect width="1" height="1"/>')}`, 'the SVG has a DOCTYPE, an entity or a CDATA section');
  d(svg('<foreignObject><div/></foreignObject>'), 'the SVG has an element <foreignObject>, which a part\'s drawing may not have');
  d(svg('<a href="https://evil.example"><rect width="1" height="1"/></a>'), 'the SVG has an element <a>, which a part\'s drawing may not have');
  d(svg('<image href="https://evil.example/x.png"/>'), 'the SVG has an element <image>, which a part\'s drawing may not have');
  d(svg('<rect width="1" height="1" style="fill:red"/>'), '<rect> has an attribute style, which a part\'s drawing may not have');
  d(svg('<text>hi</text>'), 'the SVG has an element <text>, which a part\'s drawing may not have');
  d(svg('<use href="#a"/>'), 'the SVG has an element <use>, which a part\'s drawing may not have');
  d(svg(`<rect width="1" height="1"/>${'<g></g>'.repeat(3000)}`), 'the SVG is over 16 KB');
  d(7, 'the drawing is not a text');
});

test('#6394 the file: a text, at most 64 KB, JSON', () => {
  const r = (t, reason) => assert.throws(() => checkPartText(t), (e) => e instanceof PartError && e.message === reason, reason);
  r(`${TEXT.slice(0, -2)}${' '.repeat(PART_LIMITS.bytes)}}`, 'the part\'s file is over 64 KB');
  r('{"format": ', 'the part\'s file is not JSON (Unexpected end of JSON input)');
  r(Buffer.from('PK\x03\x04'), 'the part\'s file is not a text');
  r('<svg/>', 'the part\'s file is not JSON (Unexpected token \'<\', "<svg/>" is not valid JSON)');
});
