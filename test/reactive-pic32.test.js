// The synchronous reactive model's C on the PIC32MX360F512L (#12185, core/reactive-c-pic32.js): the ports' pins on the
// Explorer 16/32 with its module (the buttons and the LEDs first, then the pins it leaves free; the given ones checked, the
// board's own warned of), every register of the chip a name a port cannot take, what New Source and Import Source take; each
// drawing of the examples and of the edge cases (state diagrams, ASM charts, Petri nets, truth tables) built with a program
// calling it by @silinx/mips-gcc, no warning, and run on silinx-pic24's PIC32: every tick of Timer1, the inputs on its pins,
// its outputs on its pins the model's (core/reactive.js). An empty drawing's; a Library one's that the device lists.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NODE, builtHex, told } from './mips-gcc-lib.mjs';
import { drawingToReactive } from '../core/reactive-from.js';
import { TICK_MS } from '../core/reactive-c.js';
import { assignPic32Pins, generatePic32Unit, pic32Pin, pic32Taken } from '../core/reactive-c-pic32.js';
import { drawingC, drawingCode } from '../core/drawing-code.js';
import { importRefusal, sourceTypeRefusal } from '../core/source-types.js';
import { compileProgram, nodeProgramOf } from '../core/device-program-build.js';
import { mcuBoard } from '../core/bench-doc.js';
import { Pic32Node } from '../packages/silinx-pic24/src/pic32/index.js';
import { pic32Main } from './node-main-helpers.mjs';
import { preprocessSteps } from '../packages/silinx-mips-gcc/src/flags.js';
import { EDGES, EXAMPLE_DRAWINGS, ROOT, randomVectors, readJson, runModel, timerModel, wide } from './reactive-lib.mjs';

const BOARD = NODE.board, NAME = 'Explorer 16/32 (PIC32MX360F512L)', RUN = { timeout: 600000 };
const modelOf = (kind, doc) => { const r = drawingToReactive(kind, doc); assert.equal(r.errors, undefined); return r.model; };
const main = (m) => pic32Main('pic32', [{ module: m, file: `${m}.c` }], { mark: 'its test\'s harness' });

test('#12185 the ports\' pins on the PIC32\'s board: the buttons, the LEDs, then its module\'s free pins; the given ones checked, the board\'s own warned of', () => {
  assert.deepEqual(['ra0', ' RF6 ', 'RG2', 'RA8', 'RB16', 'PA0'].map(pic32Pin), ['RA0', 'RF6', 'RG2', null, null, null]);
  assert.deepEqual(assignPic32Pins([{ name: 'go', width: 1 }, { name: 'k', width: 4 }], [{ name: 'n', width: 9 }]),
    { pins: { go: ['RD6'], k: ['RD13', 'RD7', 'RA7', 'RB2'], n: ['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RA6', 'RB3', 'RB8'] }, errors: [], warnings: [] });
  // (every pin given on its own: one of the chip, each once, none the board uses nor one it is programmed by)
  const all = assignPic32Pins([], [{ name: 'w', width: 50 }]), b = mcuBoard(BOARD);
  const own = ['RB0', 'RB1', 'RB4', 'RB5', 'RB6', 'RB7', 'RB15', 'RC12', 'RC13', 'RC14', 'RC15', 'RD4', 'RD5', 'RD12', 'RF4', 'RF5', 'RG6', 'RG7', 'RG8', ...Array.from({ length: 8 }, (_, i) => `RE${i}`)];
  assert.deepEqual([all.errors, all.warnings, new Set(all.pins.w).size, all.pins.w.filter((p) => !b.pins.includes(p) || own.includes(p))], [[], [], 50, []]);
  assert.deepEqual(assignPic32Pins([], [{ name: 'w', width: 64 }]).errors, [`The ports need 64 more pins: the board has ${b.pins.length - own.length} free`]);
  assert.deepEqual(assignPic32Pins([{ name: 'a', width: 2 }], [{ name: 'y', width: 1 }], { a: ['RD12', 'rb0'], y: 'RG2' }),
    { pins: { a: ['RD12', 'RB0'], y: ['RG2'] }, errors: [], warnings: [`RD12 is the EEPROM's CS on the ${NAME}: 'a' on it disturbs it`] });
  assert.deepEqual(assignPic32Pins([{ name: 'a', width: 2 }], [{ name: 'y', width: 1 }, { name: 'z', width: 1 }, { name: 't', width: 1 }], { a: ['RA0'], y: 'RA8', z: 'RA1', t: 'RA1' }).errors,
    ['\'a\' is 2 bits wide: it needs 2 pins, not 1', `'RA8' is not a pin of the ${NAME}'s PIC32MX360F512L (RA0 to RG15)`, 'RA1 is given to \'z\' and to \'t\'']);
});

test('#12185 a port named as what the compiler or its headers define (mips, MIPSEL, INT8_MAX) or as a word of its C (typeof) is renamed, said, and compiles', async () => {
  const { serverMipsGcc } = await import('../server/mips-gcc.js'), gcc = await serverMipsGcc();
  // (each name they define, read from the compiler itself: its macros but those called with arguments, the headers' types)
  const made = async (extra) => {
    const [s] = preprocessSteps('a.c', 'o.i', { extra }), r = await gcc.run(s.tool, s.args, { 'a.c': new TextEncoder().encode('#include <xc.h>\n#include <stdint.h>\n') });
    assert.equal(r.code, 0, r.log);
    return new TextDecoder().decode(r.work['o.i']);
  };
  const names = [...[...(await made(['-dM'])).matchAll(/^#define (\w+)(?!\w|\()/gm)], ...[...(await made([])).matchAll(/typedef[^;{]*?(\w+);/g)]].map((m) => m[1]);
  assert.ok(names.includes('mips') && names.includes('INT8_MAX') && names.includes('int_fast8_t') && names.length > 300, `${names.length}`);
  assert.deepEqual(names.filter((n) => !pic32Taken(n)), []);
  for (const [i, o] of [['mips', 'MIPSEL'], ['typeof', 'R3000'], ['nullptr', 'LANGUAGE_C'], ['constexpr', 'INT8_MAX']]) {
    const g = generatePic32Unit(drawingToReactive('asm', { version: 1, name: 'unit', lang: 'verilog', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, encoding: 'binary',
      inputs: [{ name: i, width: 1 }], outputs: [{ name: o, width: 1, default: '0' }], registers: [],
      nodes: [{ id: 's', type: 'state', name: 'S', actions: [] }, { id: 'c', type: 'decision', cond: i }, { id: 'o', type: 'output', actions: [o] }],
      edges: [{ from: 's', to: 'c' }, { from: 'c', to: 'o', port: 'true' }, { from: 'c', to: 's', port: 'false' }, { from: 'o', to: 's' }], initial: 's' }).model);
    assert.deepEqual(g.warnings, [i, o].map((n) => `'${n}' is a word of C or of the PIC32's device header, or a name of the sketch's: it is ${n}_v in the sketch`));
    await builtHex({ [g.filename]: g.code, 'main.c': pic32Main('pic32', [{ module: 'unit', file: 'unit.c' }], { mark: 'x' }) });
  }
});

test('#12185 a unit\'s C: the JTAG port off for its LEDs\' pins alone, port B\'s pins digital, a bit set or cleared at once; a name of the chip\'s registers renamed, said', () => {
  const regs = fs.readFileSync(path.join(ROOT, 'packages/silinx-mips-gcc/build/mx360-registers.txt'), 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(' ')[0]);
  assert.ok(regs.length > 200);
  assert.deepEqual(regs.flatMap((r) => ['', 'SET', 'CLR', 'INV', 'bits'].map((s) => r + s)).filter((c) => !pic32Taken(c)), [], 'each of its registers');
  assert.deepEqual(['go', 'led', 'DATA', 'CHECK', 'PR', 'T1', 'LAT', 'SECOND'].filter(pic32Taken), []);
  const m = timerModel(), at = (g) => g.code.split('\n');
  const led = at(generatePic32Unit(m, { pins: { n: ['RB2', 'RC1', 'RG2'] } }));
  for (const l of ['#include <xc.h>', '  DDPCONbits.JTAGEN = 0;   // the JTAG port off: RA0, RA1, RA4, RA5 free', '  TRISDSET = 1u << 6;   // RD6 an input', '  TRISACLR = 1u << 0;   // RA0 an output',
    '  AD1PCFGSET = 1u << 2;   // RB2 digital', '  TRISBCLR = 1u << 2;   // RB2 an output']) assert.ok(led.includes(l), l);
  assert.deepEqual(led.filter((l) => /^ {2}if .*LAT/.test(l)).map((l) => l.replace(/^.*?\) (?=LAT)/, '')), ['LATASET = 1u << 0; else LATACLR = 1u << 0;   // RA0',
    'LATBSET = 1u << 2; else LATBCLR = 1u << 2;   // RB2', 'LATCSET = 1u << 1; else LATCCLR = 1u << 1;   // RC1', 'LATGSET = 1u << 2; else LATGCLR = 1u << 2;   // RG2']);
  const off = generatePic32Unit(m, { pins: { led: 'RA2', n: ['RC1', 'RC2', 'RC3'] } }).code;
  assert.ok(!/DDPCON|AD1PCFG/.test(off), 'none of the JTAG port\'s pins, none of port B\'s: both left as they are');
  m.inputs[0].name = 'LATASET';
  m.arms[1].body[1].cond.name = 'LATASET';
  assert.deepEqual(generatePic32Unit(m).warnings, ['\'LATASET\' is a word of C or of the PIC32\'s device header, or a name of the sketch\'s: it is LATASET_v in the sketch']);
});

test('#12185 a drawing in a PIC32\'s device: its C beside it, its ports at 3.3 V; C++ and a schematic refused; what New Source and Import Source take', () => {
  const text = JSON.stringify(readJson(EXAMPLE_DRAWINGS[0][1]));
  const r = drawingCode('pic32/traffic.fsm.json', text, { nodeLang: 'c', node: { ...NODE, lang: 'c', interfaces: [{ kind: 'gpio', name: 'req', pins: ['RD13'] }] } });
  assert.deepEqual([r.errors, r.warnings, r.target, r.pins.req, r.notMade], [[], [], 'pic32/traffic.c', ['RD13'], undefined]);
  assert.ok(r.ports.length > 1 && r.ports.every((p) => p.volts === 3.3), JSON.stringify(r.ports));
  const cpp = drawingC('pic32/traffic.fsm.json', text, { board: BOARD, lang: 'cpp' });
  assert.deepEqual([cpp.errors, cpp.notMade], [[`pic32/traffic.fsm.json: the ${NAME}'s PIC32MX360F512L runs C (mipsel-elf-gcc's): its device's language is C, not C++`], true]);
  for (const t of ['fsm', 'asm', 'petri', 'boolean']) assert.equal(sourceTypeRefusal('pic32', t), null, t);
  assert.ok(sourceTypeRefusal('pic32', 'schematic'));
  assert.deepEqual([importRefusal('pic32', 'a.fsm.json'), importRefusal('pic32', 'a.pn.json')], [null, null]);
});

// its outputs after each tick of Timer1, the inputs `vectors` on their pins from the tick before
function run(hex, m, pins, vectors) {
  const node = new Pic32Node({ hex }), rows = [], tick = TICK_MS * 1e9;
  vectors.forEach((v, t) => {
    const now = node.time;
    node.run((t + 1.5) * tick, m.inputs.flatMap((i) => pins[i.name].map((pin, b) => ({ pin, t: now, value: Number((BigInt(v[i.name]) >> BigInt(b)) & 1n) }))));
    rows.push(m.outputs.map((o) => [...pins[o.name]].reverse().map((p) => node.value(p) ?? 'z').join('')).join('_'));
  });
  assert.deepEqual(node.messages().filter((x) => x.kind !== 'info'), [], `${m.name}: the emulator said nothing`);
  return rows;
}
async function same(m, vectors, pins = {}) {
  const g = generatePic32Unit(m, { pins });
  assert.deepEqual([g.errors, g.warnings], [undefined, []], m.name);
  const rows = run(await builtHex({ [g.filename]: g.code, 'main.c': main(m.name) }), m, g.pins, vectors);
  assert.deepEqual(rows, runModel(m, vectors), m.name);
  assert.ok(new Set(rows).size > 1, `${m.name}: its outputs change`);
}

for (const [kind, what] of [['fsm', 'state diagrams'], ['asm', 'ASM charts'], ['pn', 'Petri nets'], ['bool', 'truth tables']]) {
  test(`#12185 the ${what}' C on the PIC32: built with no warning, each tick of Timer1 its outputs the model's`, RUN, async () => {
    const all = [...EXAMPLE_DRAWINGS.filter(([k]) => k === kind).map(([k, f]) => modelOf(k, readJson(f))), ...EDGES.filter(([k]) => k === kind).map(([k, make]) => modelOf(k, make())),
      ...(kind === 'fsm' ? [timerModel()] : kind === 'asm' ? [modelOf('asm', wide())] : [])];
    assert.ok(all.length, kind);
    for (const [k, m] of all.entries()) await same(m, randomVectors(m.inputs, 40, 121 + k));
  });
}

test('#12185 an input of 32 bits, its highest on a pin: read whole (the chip\'s int is 32 bits)', RUN, async () => {
  const m = modelOf('asm', { version: 1, name: 'word', lang: 'verilog', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, encoding: 'binary', inputs: [{ name: 'd', width: 32 }],
    outputs: [{ name: 'hi', width: 4, default: '0' }, { name: 'big', width: 1, default: '0' }], registers: [], nodes: [{ id: 's', type: 'state', name: 'S', actions: ['hi = d >> 28'] },
      { id: 'c', type: 'decision', cond: 'd > 32\'h7FFFFFFF' }, { id: 'o', type: 'output', actions: ['big'] }],
    edges: [{ from: 's', to: 'c' }, { from: 'c', to: 'o', port: 'true' }, { from: 'c', to: 's', port: 'false' }, { from: 'o', to: 's' }], initial: 's' });
  await same(m, [0, 0xffffffff, 0x80000000, 0x7fffffff, 0x10000000, 0xa5a5a5a5].map((d) => ({ d })));
});

test('#12185 #7839 an empty state diagram on the PIC32: its unit made (no pin, no state), built with no warning', RUN, async () => {
  const r = drawingC('pic32/idle.fsm.json', JSON.stringify({ kind: 'fsm', name: 'idle', lang: 'vhdl', clock: 'clk', reset: { name: 'rst', active: 'high', sync: true }, inputs: [], outputs: [], states: [], transitions: [] }), { board: BOARD });
  assert.deepEqual([r.errors, r.warnings, r.target, r.ports, r.notMade], [[], [], 'pic32/idle.c', [], undefined]);
  assert.ok(!r.text.includes('DDPCON'));
  await builtHex({ 'idle.c': r.text, 'main.c': main('idle') });
});

test('#12185 a Library drawing the PIC32 lists: its C made for its pins, built with its main.c as the page\'s Build builds it, no warning; one that is not made, said', RUN, async () => {
  const { serverMipsGcc } = await import('../server/mips-gcc.js');
  const node = { ...NODE, modules: ['traffic'], interfaces: [] }, files = ['lib/traffic.fsm.json', 'pic32/main.c'];
  const build = (fsm, log) => { const { kind, prog } = nodeProgramOf(node, files); return compileProgram(kind, prog, { node, files, read: async (f) => (f.startsWith('lib/') ? fsm : main('traffic')), log: (l) => log.push(l), preferred: null, tools: { mipsGcc: () => serverMipsGcc() } }); };
  const log = [], r = await build(JSON.stringify(readJson(EXAMPLE_DRAWINGS[0][1])), log);
  assert.deepEqual([r.ok, told([...log, ...r.lines]), log], [true, [], ['pic32: its Library modules, made for its pins: traffic.c (lib/traffic.fsm.json)']], r.lines.join('\n'));
  assert.match(r.lines[0], /^pic32: its program \(2 C file\(s\) of pic32\/\) for the PIC32MX360F512L /);
  await assert.rejects(build('{', []), { message: 'pic32: a module it lists is not made (1 error(s))' });
});
