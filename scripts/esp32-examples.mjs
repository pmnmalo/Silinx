#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The ESP32 DevKitC's six examples on the ESP32-S3-DevKitC-1 and the ESP32-C3-DevKitM-1 (#6645), and on the
// XIAO ESP32C3 (#10123, the C3's shield on its pads): each
// examples/<name>-esp32s3, examples/<name>-esp32c3 and examples/<name>-xiaoc3 made from examples/<name>-esp32, its program the same but its
// shield's pins (the S3's: the DevKitC's shield, LD0..LD7, BTN0..BTN3, SW0..SW3 and the LCD 16x2, on 22 of its GPIOs; the
// C3's, whose header has 11 GPIOs free of its UART0's REPL: the LEDs and the LCD on two 74HC595s in a chain, three of its
// pins, the buttons and switches on eight), its bench drawn for its board (each wire from a pin of its part down to a
// lane of its own below the shield, along it, and up to the other pin, as the DevKitC's), its node's folder its board's
// (esp32s3, esp32c3, xiaoc3), its stimulus's terminal its node's. node scripts/esp32-examples.mjs writes them;
// test/processor-examples-esp32-s3-c3.test.js checks the files are what it makes (boardExamples).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { partPins } from '../core/circuit-parts.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** The examples made: the DevKitC's, each on the boards below. */
export const NAMES = ['blinky', 'traffic', 'stopwatch', 'clock', 'lock', 'uart'];

// ------------------------------------------------------------------ the shields
// the parts both shields share, where the DevKitC's has them (`y` their row: 6 below the S3, 25 below the C3, its
// 74HC595s' room): LD0..LD7 (lit by a 1), BTN0..BTN3 with their pull-downs, SW0..SW3, the LCD
const common = (y) => [
  ...[...Array(8).keys()].map((i) => ({ id: `LD${i}`, type: 'led', x: 2 * i, y, rot: 1, color: 'red' })),
  ...[0, 1, 2, 3].flatMap((i) => [{ id: `BTN${i}`, type: 'button', x: 18 + 2 * i, y, rot: 1 }, { id: `RB${i}`, type: 'pull-down', x: 19 + 2 * i, y: y + 5 }]),
  ...[0, 1, 2, 3].map((i) => ({ id: `SW${i}`, type: 'logic-switch', x: 28 + 2 * i, y })),
  { id: 'LCD1', type: 'lcd-1602', x: 0, y: y + 8 },
];
// the joins of the buttons, switches and LCD's supplies (B: the board's part), each [from, to, colour]
const inputs = (btn, sw) => [
  ...btn.flatMap((g, i) => [[`B.${g}`, `BTN${i}.1`, 'blue'], [`BTN${i}.2`, 'B.3V3', 'red'], [`RB${i}.out`, `B.${g}`, 'blue']]),
  ...sw.map((g, i) => [`B.${g}`, `SW${i}.out`, 'yellow']),
  ['LCD1.VSS', 'B.GND', 'black'], ['LCD1.VDD', 'B.3V3', 'red'], ['LCD1.RW', 'B.GND', 'black'],
];
const LCD_PINS = ['RS', 'E', 'D4', 'D5', 'D6', 'D7'];

// a board of 11 GPIOs (the C3's, the XIAOs'), the LEDs and the LCD on two 74HC595s in a chain: `ser`, `srclk`, `rclk`, `btn`
// and `sw` its GPIOs
// (`pins`: a board whose MicroPython names its pins by its silkscreen, #10124: { 'D2': its part's pin }; else GPIOs' numbers)
const chained = ({ board, name, uart, ser, srclk, rclk, btn, sw, pins }) => {
  const of = (g) => (pins ? pins[g] : `GPIO${g}`), said = (...g) => (pins ? g.join(', ') : `GPIO${g.join(', ')}`), py = (g) => (pins ? `'${g}'` : g);
  return ({
  board, name, uart,
  parts: [...common(25), { id: 'U1', type: '74595', x: 0, y: 55 }, { id: 'U2', type: '74595', x: 10, y: 55 }],
  // (two 74HC595s: U1's QA..QF the LCD's RS, E, D4..D7, its QH' into U2, whose QA..QH are LD0..LD7)
  joins: [
    [`B.${of(ser)}`, 'U1.SER', 'blue'], ['U1.QH\'', 'U2.SER', 'blue'],
    ...['U1', 'U2'].flatMap((u) => [[`B.${of(srclk)}`, `${u}.SRCLK`, 'white'], [`B.${of(rclk)}`, `${u}.RCLK`, 'white'], [`${u}.VCC`, 'B.3V3', 'red'],
      [`${u}.SRCLR̅`, 'B.3V3', 'red'], [`${u}.OE̅`, 'B.GND', 'black'], [`${u}.GND`, 'B.GND', 'black']]),
    ...['QA', 'QB', 'QC', 'QD', 'QE', 'QF', 'QG', 'QH'].map((q, i) => [`U2.${q}`, `LD${i}.A`, 'green']),
    ...[...Array(8).keys()].map((i) => [`LD${i}.K`, 'B.GND', 'black']),
    ...inputs(btn.map(of), sw.map(of)),
    ...['QA', 'QB', 'QC', 'QD', 'QE', 'QF'].map((q, i) => [`U1.${q}`, `LCD1.${LCD_PINS[i]}`, 'orange']),
  ],
  shield: `# the shield (bench/bench.circ.json): two 74HC595s in a chain, SER on ${said(ser)}, SRCLK on ${said(srclk)}, RCLK on ${said(rclk)}: U2's
# QA..QH LD0..LD7, U1's QA..QF the LCD 16x2's RS, E and D4..D7 (its RW on GND); BTN0..BTN3 on ${said(...btn)} (1 while
# pressed: pull-downs on the shield), SW0..SW3 on ${said(...sw)} (1 when on)
SER, SRCLK, RCLK = Pin(${py(ser)}, Pin.OUT), Pin(${py(srclk)}, Pin.OUT), Pin(${py(rclk)}, Pin.OUT)
# (inputs pulled down, off with no shield: its pull-downs and switches win)
BTNS = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in (${btn.map(py).join(', ')})]
SWS = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in (${sw.map(py).join(', ')})]
# the two 74HC595s' bytes: U2's (the LEDs), U1's (the LCD's RS on QA, E on QB, D4..D7 on QC..QF)
OUT = [0, 0]


def shift():
    # the bytes into the chain, U2's first, each its QH first, then latched
    for v in OUT:
        for i in range(7, -1, -1):
            SER.value((v >> i) & 1)
            SRCLK.value(1)
            SRCLK.value(0)
    RCLK.value(1)
    RCLK.value(0)
`,
  leds: `def leds(v):
    if v != OUT[0]:
        OUT[0] = v
        shift()
`,
  lcd: (py) => py.replace(/class LCD:\n[\s\S]*?\n {4}def nibble\(self, v, rs\):\n[\s\S]*?\n\n/, `class LCD:
    # an HD44780 in 4-bit mode on U1, written only; row() rewrites a row when its text changes
    def __init__(self):
        shift()
        for v in (3, 3, 3, 2):
            self.nibble(v, 0)
            time.sleep_ms(5)
        for c in (0x28, 0x0C, 0x06, 0x01):
            self.cmd(c)
        time.sleep_ms(2)
        self.shown = ['', '']

    def nibble(self, v, rs):
        # its RS and the nibble with E high, then E low: written on E's falling edge
        OUT[1] = rs | 2 | (v << 2)
        shift()
        OUT[1] = rs | (v << 2)
        shift()

`),
});
};

// a board of fewer GPIOs still (an ESP8266's, #10123): the buttons and switches on a 74HC165 too, its clock the 74HC595s'
// (their outputs change at RCLK only): `load` its SH/LD, `keys` its QH
const chainedIn = ({ load, keys, ...o }) => {
  const c = chained({ ...o, btn: [], sw: [] }), KEYS = ['H', 'G', 'F', 'E', 'D', 'C', 'B', 'A'];
  return { ...c,
    parts: [...c.parts, { id: 'U3', type: '74165', x: 20, y: 55 }],
    joins: [...c.joins,
      [`B.GPIO${load}`, 'U3.SH/LD\u0305', 'white'], [`B.GPIO${o.srclk}`, 'U3.CLK', 'white'], ['U3.QH', `B.GPIO${keys}`, 'blue'],
      ['U3.VCC', 'B.3V3', 'red'], ['U3.CLK INH', 'B.GND', 'black'], ['U3.SER', 'B.GND', 'black'], ['U3.GND', 'B.GND', 'black'],
      ...[0, 1, 2, 3].flatMap((i) => [[`U3.${KEYS[i]}`, `BTN${i}.1`, 'blue'], [`BTN${i}.2`, 'B.3V3', 'red'], [`RB${i}.out`, `U3.${KEYS[i]}`, 'blue']]),
      ...[0, 1, 2, 3].map((i) => [`U3.${KEYS[4 + i]}`, `SW${i}.out`, 'yellow'])],
    shield: `# the shield (bench/bench.circ.json): two 74HC595s in a chain, SER on GPIO${o.ser}, SRCLK on GPIO${o.srclk}, RCLK on GPIO${o.rclk}: U2's
# QA..QH LD0..LD7, U1's QA..QF the LCD 16x2's RS, E and D4..D7 (its RW on GND); a 74HC165, its SH/LD on GPIO${load}, its CLK
# on GPIO${o.srclk} too, its QH on GPIO${keys}: its H..E BTN0..BTN3 (1 while pressed: pull-downs on the shield), its D..A SW0..SW3
# (1 when on)
SER, SRCLK, RCLK = Pin(${o.ser}, Pin.OUT), Pin(${o.srclk}, Pin.OUT), Pin(${o.rclk}, Pin.OUT)
LOAD, KEYS = Pin(${load}, Pin.OUT, value=1), Pin(${keys}, Pin.IN)


class Key:
    # the 74HC165's input n, the first out of it n = 0
    def __init__(self, n):
        self.n = n

    def value(self):
        LOAD.value(0)
        LOAD.value(1)
        for _ in range(self.n):
            SRCLK.value(1)
            SRCLK.value(0)
        # (its output's time to settle)
        time.sleep_us(5)
        return KEYS.value()


BTNS = [Key(n) for n in range(4)]
SWS = [Key(n) for n in range(4, 8)]
${c.shield.slice(c.shield.indexOf("# the two 74HC595s' bytes"))}` };
};

/** The boards: their part, their node (its folder), their name, their shield (its parts but the board, its joins),
 *  the shield's text in the program, its pins in Python (the DevKitC's program's lines replaced). */
const BOARDS = {
  esp32s3: {
    board: 'esp32-s3-devkitc', name: 'ESP32-S3-DevKitC-1', uart: 'UART2', parts: common(6),
    // (its UART0's GPIO43 and 44, its UART2's GPIO17 and 16, its strapping pins GPIO0, 3, 45 and 46, its USB's GPIO19
    // and 20, its RGB LED's GPIO38 and the octal PSRAM's GPIO35..37 left free)
    joins: [
      ...[4, 5, 6, 7, 15, 18, 8, 1].map((g, i) => [`B.GPIO${g}`, `LD${i}.A`, 'green']),
      ...[...Array(8).keys()].map((i) => [`LD${i}.K`, 'B.GND', 'black']),
      ...inputs(['GPIO2', 'GPIO42', 'GPIO41', 'GPIO40'], ['GPIO39', 'GPIO21', 'GPIO47', 'GPIO48']),
      ...['GPIO9', 'GPIO10', 'GPIO11', 'GPIO12', 'GPIO13', 'GPIO14'].map((g, i) => [`B.${g}`, `LCD1.${LCD_PINS[i]}`, 'orange']),
    ],
    shield: `# the shield (bench/bench.circ.json): LD0..LD7 on GPIO4, 5, 6, 7, 15, 18, 8, 1, BTN0..BTN3 on GPIO2, 42, 41, 40
# (1 while pressed: pull-downs on the shield), SW0..SW3 on GPIO39, 21, 47, 48 (1 when on), the LCD 16x2 on GPIO9 (RS),
# GPIO10 (E), GPIO11, 12, 13 and 14 (D4..D7), its RW on GND
LEDS = [Pin(n, Pin.OUT) for n in (4, 5, 6, 7, 15, 18, 8, 1)]
# (inputs pulled down, off with no shield: its pull-downs and switches win)
BTNS = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in (2, 42, 41, 40)]
SWS = [Pin(n, Pin.IN, Pin.PULL_DOWN) for n in (39, 21, 47, 48)]
`,
    lcd: (py) => py.replace('def __init__(self, rs=21, e=22, d=(23, 15, 2, 0)):', 'def __init__(self, rs=9, e=10, d=(11, 12, 13, 14)):'),
  },
  // (SER on GPIO2, SRCLK on GPIO10, RCLK on GPIO9; its UART0's GPIO20 and 21 left free, its RGB LED's GPIO8 an input)
  esp32c3: chained({ board: 'esp32-c3-devkitm', name: 'ESP32-C3-DevKitM-1', uart: 'UART1', ser: 2, srclk: 10, rclk: 9, btn: [0, 1, 3, 4], sw: [5, 6, 7, 8] }),
  // (the ESP32 DevKit V1's, #10123: its LED's GPIO2, its UART2's GPIO16 and 17, its console's GPIO1 and 3 and the pins its chip
  // reads as it starts, GPIO5, 12 and 15, left free; its inputs on pins that have pulls)
  devkitv1: chained({ board: 'esp32-devkit-v1', name: 'ESP32 DevKit V1', uart: 'UART2', ser: 13, srclk: 14, rclk: 27, btn: [25, 26, 32, 33], sw: [4, 18, 19, 23] }),
  // (the XIAO ESP32C3's 11 pads, #10123: outputs on the two the chip reads as it starts, D0 (GPIO2) and D9 (GPIO9: at 0 it
  // waits for a download), and on D6 (GPIO21), which its boot writes on and Seeed asks to be an output only)
  xiaoc3: chained({ board: 'xiao-esp32c3', name: 'XIAO ESP32C3', uart: 'UART1', ser: 2, srclk: 21, rclk: 9, btn: [3, 4, 5, 10], sw: [6, 7, 8, 20] }),
  // (the XIAO ESP32S3's, #10123: SRCLK on D6 (GPIO43), its UART0's TX, which its boot writes on; D2 (GPIO3), read as it
  // starts, an output)
  xiaos3: chained({ board: 'xiao-esp32s3', name: 'XIAO ESP32S3', uart: 'UART0', ser: 1, srclk: 43, rclk: 3, btn: [2, 4, 5, 6], sw: [7, 8, 9, 44] }),
  // (the ESP32-C3 SuperMini's, #10123: its LED's GPIO8 and its UART0's TX, GPIO21, left free; outputs on the two others its
  // chip reads as it starts)
  supermini: chained({ board: 'esp32c3-supermini', name: 'ESP32-C3 SuperMini', uart: 'UART1', ser: 2, srclk: 10, rclk: 9, btn: [0, 1, 3, 4], sw: [5, 6, 7, 20] }),
  // (the Arduino Nano ESP32's, #10123: D2…D12, as the Nano 33 BLE's; its LED's D13 left free)
  nanoesp32: chained({ board: 'nano-esp32', name: 'Arduino Nano ESP32', uart: 'UART0', ser: 'D2', srclk: 'D3', rclk: 'D4', btn: ['D5', 'D6', 'D7', 'D8'], sw: ['D9', 'D10', 'D11', 'D12'],
    pins: { D2: 'GPIO5', D3: 'GPIO6', D4: 'GPIO7', D5: 'GPIO8', D6: 'GPIO9', D7: 'GPIO10', D8: 'GPIO17', D9: 'GPIO18', D10: 'GPIO21', D11: 'GPIO38', D12: 'GPIO47' } }),
  // (the D1 mini's, #10123: none of the pins the chip starts by, GPIO0, 2 and 15, nor its console's GPIO1 and 3, nor I²C's
  // GPIO4)
  d1mini: chainedIn({ board: 'd1-mini', name: 'LOLIN D1 mini', uart: 'UART0', ser: 13, srclk: 14, rclk: 12, load: 16, keys: 5 }),
  nodemcu: chainedIn({ board: 'nodemcu-v1', name: 'NodeMCU DevKit v1.0', uart: 'UART0', ser: 13, srclk: 14, rclk: 12, load: 16, keys: 5 }),   // (the same GPIOs)
  // (the Nano 33 BLE Rev2's, #10124: D2…D12; its nrf port's Timer has its period in µs and a start() of its own)
  nano33ble: { ...chained({ board: 'nano-33-ble', name: 'Arduino Nano 33 BLE Rev2', uart: 'UART0', ser: 'D2', srclk: 'D3', rclk: 'D4', btn: ['D5', 'D6', 'D7', 'D8'], sw: ['D9', 'D10', 'D11', 'D12'],
    pins: { D2: 'P43', D3: 'P44', D4: 'P47', D5: 'P45', D6: 'P46', D7: 'P23', D8: 'P21', D9: 'P27', D10: 'P34', D11: 'P33', D12: 'P40' } }),
    port: (py) => py.replace('Timer(0).init(mode=Timer.PERIODIC, period=10, callback=watch)', 'Timer(1, period=10000, mode=Timer.PERIODIC, callback=watch).start()').replace(/The\n# ESP32's MicroPython reads/, 'Its\n# MicroPython reads') },
};

// ------------------------------------------------------------------ the bench
// a pin's place on the grid: a part's (P.name) or the board's (B.name: its first of that name)
function at(parts, ref) {
  const [id, name] = [ref.slice(0, ref.indexOf('.')), ref.slice(ref.indexOf('.') + 1)];
  const p = parts.find((x) => x.id === (id === 'B' ? 'E1' : id));
  const q = partPins(p).find((x) => x.name === name);
  if (!q) throw new Error(`no pin ${ref}`);
  return [q.x, q.y];
}

/** The bench of the example `n` on the board `k` (BOARDS' key): the DevKitC's, its board's part and its shield's. */
function bench(n, k, devkitc) {
  const b = BOARDS[k], e1 = devkitc.parts[0];
  const parts = [{ ...e1, type: b.board, label: k, firmware: `${k}/main.py`, interfaces: e1.interfaces.map((f) => (f.kind === 'uart' ? { ...f, name: b.uart } : f)) }, ...b.parts];
  // (each wire down from its first pin to a lane of its own, 5 below the lowest part, along it, up to its other pin)
  const lane0 = Math.max(...parts.slice(1).flatMap((p) => partPins(p).map((q) => q.y))) + 5;
  const wires = b.joins.map(([a, z, color], i) => {
    const [[ax, ay], [zx, zy]] = [at(parts, a), at(parts, z)];
    return { id: `w${i + 1}`, points: [[ax, ay], [ax, lane0 + i], [zx, lane0 + i], [zx, zy]], color };
  });
  return { ...devkitc, system: `${n}_${k}`, parts, wires };
}

// ------------------------------------------------------------------ the program
/** The program of the DevKitC's `py` on the board `k`. */
function program(py, k) {
  const b = BOARDS[k];
  // (its sentence may be broken over two lines after `with`)
  let out = py.replace(/\bon an ESP32 DevKitC( with\s+(?:# )?its shield)/, `on ${/^(XIAO|LOLIN|NodeMCU)/.test(b.name) ? 'a' : 'an'} ${b.name}$1`);
  const shield = /# the shield \(bench\/bench\.circ\.json\)[\s\S]*?\nSWS = [^\n]*\n/;
  if (!shield.test(out)) throw new Error('no shield in its program');
  out = out.replace(shield, b.shield);
  if (b.leds) out = out.replace(/def leds\(v\):\n(?: {4}[^\n]*\n)+/, b.leds);
  return b.lcd(b.port ? b.port(out) : out);
}

/** Every file of the examples on the boards: { path (from the repository's root): text }. */
export function boardExamples(root = ROOT) {
  const files = {};
  for (const n of NAMES) {
    const src = path.join(root, 'examples', `${n}-esp32`);
    const read = (f) => fs.readFileSync(path.join(src, f), 'utf8');
    for (const k of Object.keys(BOARDS)) {
      const dir = `examples/${n}-${k}`, pj = JSON.parse(read('silinx.json'));
      files[`${dir}/silinx.json`] = `${JSON.stringify({ ...pj, name: `${n}-${k}`, board: BOARDS[k].board }, null, 2)}\n`;
      files[`${dir}/${k}/main.py`] = program(read('esp32/main.py'), k);
      files[`${dir}/bench/bench.circ.json`] = `${JSON.stringify(bench(n, k, JSON.parse(read('bench/bench.circ.json'))), null, 2)}\n`;
      // (its stimulus: its node's console)
      if (pj.system?.simulate?.stimulus) {
        const s = pj.system.simulate.stimulus;
        files[`${dir}/${s}`] = read(s).replaceAll('"esp32.repl"', `"${k}.repl"`);
      }
    }
  }
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = boardExamples();
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true }); fs.writeFileSync(path.join(ROOT, f), text); }
  console.log(`${Object.keys(files).length} files written`);
}
