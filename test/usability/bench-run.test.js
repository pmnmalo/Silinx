// Usability (#9253, area C): a bench of several devices run as a person runs it (docs/user/en/bench-devices.md): the
// uart-avr example (an Arduino Uno sending "Hello from Arduino!" to a Basys2 that echoes it) built (Build All: its plan,
// the FPGA first, then the Arduino's firmware), simulated (Simulate Bench: its first 100 ms, the link inspector's bytes
// both ways, Run 100 ms more, its waves); the uart-two-fpga example (a Basys2 sending to a Nexys2) tried on its bench
// (the project's row's Try it: the sender's BTN0 clicked on its drawing, the receiver's display and LEDs read: twenty
// bytes, the last a line feed), paused, power-cycled (the receiver's count back to 0), run again, at Max speed, ended.
// After every step the project's state (lib/bench-project.js), the Errors and Warnings tabs (no error, no warning) and the
// console's lines exactly (a build's: its plan and each node's steps; the toolchain's own lines, its sizes and times, the
// toolchain's tests'). In Portuguese too (SILINX_USABILITY_LANG=pt).
import { before, after } from 'node:test';
import { setupUi, uiTest, makeProject } from '../ui/harness.js';
import { BenchSession } from './lib/bench-project.js';
import { benchRunActions } from './lib/bench-actions.js';
import { NOT_SIMULATED } from './lib/not-simulated.js';
import { emuActions, displayText } from './lib/emu-actions.js';
import { boardArtOf } from '../ui/try-device.js';
import { same } from './lib/project-session.js';
import { consoleCount } from './lib/project-actions.js';

const FILE = 'test/usability/bench-run.test.js';
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// (Build All's own lines: its plan, each node's start, its module or program, its result; the toolchain's lines between
// them, its sizes and times, are the toolchain's tests')
const BUILD = [
  'Started : "Build All".',
  'Build plan (the FPGA nodes first, then the microcontrollers):',
  '  fpga: not built (no build/nodes/fpga/build/uart.bit yet); built by the Silinx toolchain to build/nodes/fpga/build/uart.bit, programmed over JTAG',
  '  uno: not built (no uno/build/hello.hex yet); assembled by Silinx\'s AVR assembler to uno/build/hello.hex, programmed by avrdude (arduino-cli upload)',
  'fpga: building (not built).',
  'fpga: its module uart on basys2 (250), its constraints fpga/uart.ucf, built in build/nodes/fpga/.',
  'fpga: built, build/nodes/fpga/build/uart.bit.',
  'uno: building (not built).',
  'uno: its program uno/hello.asm for arduino-uno, by Silinx\'s AVR assembler.',
  'uno: its firmware uno/build/hello.hex, 148 bytes of the flash.',
  'uno: built, uno/build/hello.hex.',
  'Build: 2 node(s) built (fpga, uno), 0 failed, 0 left as they were.',
  'Process "Build All" completed successfully',
];
const own = (l) => /^(Started : |Iniciado : |Build|Plano de construção|Construção: |  (fpga|uno): |fpga: |uno: |Process |Processo )/.test(l);
// (the link inspector: each UART wire's bytes, the Uno's message and the FPGA's echo)
const HELLO = 'Hello from Arduino!\r\n';
const LINKS = (t) => ({ wires: [['serial_uno: uno.D1 → fpga.rx · 9600 8N1 · 21 B', HELLO], ['serial_fpga: fpga.tx → uno.D0 · 9600 8N1 · 21 B', HELLO]], status: `t = ${t} ms` });
const WAVES = ['uno.D0', 'uno.D1', 'uno.D8', 'uno.D9', 'uno.D10', 'uno.D11', 'uno.D12', 'uno.D13', 'fpga.rx', 'fpga.tx',
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((k) => `fpga.led[${k}]`), ...[0, 1, 2, 3, 4, 5, 6].map((k) => `fpga.seg[${k}]`), 'fpga.dp', ...[0, 1, 2, 3].map((k) => `fpga.an[${k}]`),
  'links.serial_uno', 'links.serial_uno_byte', 'links.serial_fpga', 'links.serial_fpga_byte'].map((x) => `uart_avr.${x}`);

uiTest('usability: bench: uart-avr built (Build All) and simulated (Simulate Bench: the link inspector both ways, 100 ms more, the waves)', E, async (page) => {
  await page.setViewport(1680, 1050);
  await makeProject(env, { name: 'UsabAvrRun', template: 'uart-avr' });
  const s = new BenchSession(page, env, { file: FILE, title: 'bench: uart-avr run' });
  const b = benchRunActions(page, s.a);
  await s.start();
  await s.act('Open Project…', { name: 'UsabAvrRun' }, () => s.a.open('UsabAvrRun'), { lines: ['Project "UsabAvrRun" opened (on its bench: uno, fpga).'] });
  let said;
  await s.act('Build All', {}, async () => { said = await b.buildAll('UsabAvrRun'); }, {
    lines: null, expect: async () => {
      // (its own lines, in English or Portuguese, #9265)
      const want = await s.trs(BUILD);
      same(said.filter((l) => own(l) || want.includes(l)), want, 'Build All\'s lines');
      same(said.filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'Build All\'s warnings');
    },
  });
  await s.act('Simulate Bench', {}, async () => { said = await b.simulateBench('UsabAvrRun'); }, {
    want: { active: 'syssim:bench.circ.json' }, lines: null,
    expect: async () => {
      same(said, await s.trs(['Simulate Bench: compiling…', NOT_SIMULATED.avr('uno'), NOT_SIMULATED.compiled('fpga'), 'Simulate Bench: uno, fpga ready, 2 wire(s).', 'Simulate Bench: paused at 100 ms.']), 'Simulate Bench\'s lines');
      same(await b.links(), LINKS(100), 'the link inspector');
    },
  });
  await s.act('Run 100 ms', {}, async () => { said = await b.runFor(); }, {
    changes: false, lines: null,
    expect: async () => { same(said, await s.trs(['Simulate Bench: paused at 200 ms.']), 'its lines'); same(await b.links(), LINKS(200), 'the link inspector'); },
  });
  await s.act('Waves', {}, async () => { said = await b.waves(); }, {
    want: { active: 'syswaves:UsabAvrRun' },
    lines: ['SSim (Silinx behavioural simulator)', 'Time resolution is 1 ps', 'Simulator is doing circuit initialization process.', 'Finished circuit initialization process.'],
    expect: () => same(said, WAVES, 'the waves\' rows'),
  });
}, { timeout: 400000 });

// (Try it's lines: each board's Check Syntax, then its run's)
const PARSED = ['lib/uart_rx.vhd', 'lib/sevenseg.vhd', 'sender/uart_tx.vhd', 'sender/debounce.vhd', 'sender/uart.vhd', 'receiver/show.vhd', 'bench.circ.json']
  .map((f) => `Parsing VHDL file "${f}" into library work`);
const CHECKED = (top, sigs, procs) => ['Started : "Check Syntax".', ...PARSED, `Elaborating top module <${top}>: ${sigs} signals, ${procs} processes.`, 'Process "Check Syntax" completed successfully'];
const ENGINE = (node) => `Try it: bench: ${node}: the design is compiled (its netlist, by Yosys) and runs at up to the board's clock rate; registers without an initial value start at 0, as on the FPGA; the event-driven engine shows X values and the design's messages. Each display digit keeps the last pattern it showed between its refreshes, as your eye does on the real board.`;
const RAN = ['Try it: bench: sender, receiver ready, 2 board(s).', ENGINE('sender'), ENGINE('receiver'), 'Try it: bench: sender: the serial terminal: TX: tx (pin A3) · RX: rx (pin J3).'];
const TRIED = [...CHECKED('uart', 38, 16), ...CHECKED('show', 20, 10), 'Try it: bench: compiling…', NOT_SIMULATED.compiled('sender', 'receiver'), 'Try it: bench: sender: Clock clk: 50 MHz on the board',
  'Try it: bench: receiver: Clock clk: 50 MHz on the board · not emulated: ja', ...RAN];

uiTest('usability: bench: uart-two-fpga tried on its bench: the sender\'s BTN0, the receiver\'s display and LEDs; Pause, Power cycle, Max speed', E, async (page) => {
  await page.setViewport(1680, 1050);
  await makeProject(env, { name: 'UsabTwoTry', template: 'uart-two-fpga' });
  const s = new BenchSession(page, env, { file: FILE, title: 'bench: uart-two-fpga tried' });
  const b = benchRunActions(page, s.a);
  await s.start();
  await s.act('Open Project…', { name: 'UsabTwoTry' }, () => s.a.open('UsabTwoTry'), { lines: ['Project "UsabTwoTry" opened (on its bench: sender, receiver).'] });
  let tx, rx;
  // (the receiver: its LEDs the last byte, its display the count of bytes and the last one, as a person reads them)
  const shows = async () => ({ leds: await rx.leds(), display: displayText(await rx.digits()) });
  // (what it shows once each digit has been refreshed: `want` within 15 s, else what it showed last)
  const until = async (want) => {
    let got;
    for (const t0 = Date.now(); Date.now() - t0 < 15000; await sleep(250)) if (JSON.stringify(got = await shows()) === JSON.stringify(want)) break;
    return got;
  };
  await s.act('Try it', {}, async () => {
    await b.tryBench('UsabTwoTry');
    tx = emuActions(page, await boardArtOf(page, 'sender')); rx = emuActions(page, await boardArtOf(page, 'receiver'));
  }, { want: { active: 'circ:bench.circ.json' }, lines: TRIED, expect: async () => same(await until({ leds: '00000000', display: '00.00' }), { leds: '00000000', display: '00.00' }, 'the receiver') });
  await s.act('Click BTN0 on sender', {}, async () => {
    await tx.button(0);
    await page.waitFor((d) => document.querySelector(d)?.querySelectorAll('.circ-bd-on').length > 0, [rx.art()], { what: 'the receiver\'s LEDs lit', timeout: 30000 });
    await sleep(1500);   // ("Hello from Silinx!" and CR LF: 20 bytes at 9600 baud, 21 ms; a display refresh)
  }, { changes: false, lines: [], expect: async () => same(await until({ leds: '00001010', display: '14.0A' }), { leds: '00001010', display: '14.0A' }, 'the receiver: 20 bytes, the last a line feed') });
  // (its time when paused, any: the line as the page says it, its time a number of seconds)
  const [paused] = await s.trs(['Try it: bench: paused at 0 s.']);
  const PAUSED = new RegExp(`^${paused.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace('0 s', '\\d+(\\.\\d+)? s')}$`);
  await s.act('⏸ Pause', {}, () => b.tryButton('⏸ Pause'), { changes: false, lines: [PAUSED] });
  // (its netlists compiled again by Yosys: the run's last line waited for, which a busy computer writes seconds after, as #9179)
  await s.act('⟲ Power cycle', {}, async () => {
    const from = await consoleCount(page), [last] = await s.trs([RAN.at(-1)]);
    await b.tryButton('⟲ Power cycle'); await b.tryButton('▶ Run');
    await page.waitFor((k, l) => [...document.querySelectorAll('#console-log .ln')].slice(k).some((x) => x.textContent === l), [from, last], { what: 'the bench running again', timeout: 120000 });
  }, {
    changes: false, lines: ['Try it: bench: compiling…', ...RAN],
    expect: async () => { same(await until({ leds: '00000000', display: '00.00' }), { leds: '00000000', display: '00.00' }, 'the receiver after its power cycle: no byte'); },
  });
  await s.act('Max speed', {}, async () => {
    await b.tryRate('max');
    const t0 = await b.tryTime(); await page.waitFor((t) => (window.Silinx.active.circuitEditor.sim()?.time ?? 0) > t + 1e9, [t0], { what: 'a second of the bench\'s time', timeout: 30000 });
  }, { changes: false, lines: [] });
  await s.act('Try it ✕', {}, () => b.stopTry(), { changes: false, lines: [] });
}, { timeout: 400000 });
