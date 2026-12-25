// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A register map's program side in Python (#10769; the map: core/regmap.js; in C: core/regmap-c.js, whose names these are):
// the module a device in MicroPython or CircuitPython imports in the C header's place. Each register's address, its read and
// its write function; an ro register has no write, a wo no read. The program makes its bus and its SS pin, as its board has
// them, and gives them once to <name>_init, the C's SPI.begin() or Wire.begin(); the module's first lines say how, for its
// board. The three ways a board's Python has a bus: MicroPython's `machine`, CircuitPython's `busio` (locked for each
// transfer) and the micro:bit's `microbit`. AXI4-Lite has no module: its program is a Zynq PS's, in C.
// Isomorphic ES module, no DOM.
//
//   const { code, file } = regmapModule(map, { board: 'pico', runtime: 'circuitpython', bus: 'SPI1' });   // '<name>.py'

import { regsByAddr, hexByte } from './regmap.js';
import { mcuBoard, RUNTIME_NAMES } from './boards-mcu.js';
import { MISSING_MODULES } from './micropython-missing.js';

// Python's words an HDL name may be (core/regmap.js refuses the HDL's own)
const PY_WORDS = ('False None True as async await break class continue def del elif except finally from global import is lambda nonlocal pass raise ' +
  'try with yield').split(' ');
// the modules of the boards' firmwares, which a file of that name would hide or never replace, and the programs' own names
const PY_MODULES = new Set([...('asyncio binascii board boot busio cmath code collections deflate digitalio errno framebuf gc hashlib heapq io json machine main ' +
  'math microbit microcontroller micropython music os platform radio random re storage struct supervisor sys time uctypes vfs').split(' '),
...Object.values(MISSING_MODULES).flat()]);

/** Why a map's name cannot be a module's that a program imports, or null. */
export function moduleNameError(name) {
  if (PY_WORDS.includes(name)) return `'${name}' is a word of Python: no program can import it`;
  return PY_MODULES.has(name.toLowerCase()) ? `'${name}' is a module of a board's own Python or its program: a program would not import the map's` : null;
}

// a pin's number, as its board's Python gives it (GP17, GPIO17, a micro:bit's or an nRF's P16)
const num = p => String(p).replace(/^\D+/, '');
const lines = (...l) => l.flat();

// each way: how the program makes its bus (`make`, for the bus's pins `p`, its number `n`; N the map's name in capitals),
// and the module's init, write and read, the first the names `n`_…
// (SS is held high a microsecond between two transactions: the slave samples it with its clock, whatever runs the module:
// Silinx's engine, 1 µs a line, #10772, or a board's real firmware, at its own speed)
const SLEEP = 'from time import sleep_us as _sleep_us   # (SS high long enough for the FPGA to see it)';
const MACHINE = {
  spi: { make: (p, n, N) => ['from machine import Pin, SPI', `SPI(${n}, baudrate=${N}_SPI_HZ), Pin(${num(p.ss)}, Pin.OUT, value=1)`],
    init: [], write: ['_ss.value(0)', '_bus.write(out)', '_ss.value(1)', '_sleep_us(1)'], read: ['_ss.value(0)', '_bus.write(bytes([0x80 | addr]))', '_bus.readinto(data)', '_ss.value(1)', '_sleep_us(1)'] },
  // (an ESP8266 has no I²C of its own: MicroPython's in software)
  i2c: { make: (p, n, N, soft) => [`from machine import Pin, ${soft ? 'SoftI2C' : 'I2C'}`, `${soft ? 'SoftI2C(' : `I2C(${n}, `}scl=Pin(${num(p.scl)}), sda=Pin(${num(p.sda)}), freq=100000)`],
    init: [], write: N => [`_bus.writeto(${N}_I2C_ADDRESS, out)`], read: N => [`_bus.writeto(${N}_I2C_ADDRESS, bytes([addr]), False)   # a repeated START`, `_bus.readfrom_into(${N}_I2C_ADDRESS, data)`] },
};
const locked = body => ['while not _bus.try_lock():', '    pass', 'try:', ...body.map(l => `    ${l}`), 'finally:', '    _bus.unlock()'];
const BUSIO = {
  spi: { make: p => ['import board, busio, digitalio', `busio.SPI(board.${p.sck}, MOSI=board.${p.mosi}, MISO=board.${p.miso}), digitalio.DigitalInOut(board.${p.ss})`],
    init: ['_ss.switch_to_output(value=True)'],
    write: N => locked([`_bus.configure(baudrate=${N}_SPI_HZ)`, '_ss.value = False', '_bus.write(out)', '_ss.value = True']),
    read: N => locked([`_bus.configure(baudrate=${N}_SPI_HZ)`, '_ss.value = False', '_bus.write(bytes([0x80 | addr]))', '_bus.readinto(data)', '_ss.value = True']) },
  i2c: { make: p => ['import board, busio', `busio.I2C(board.${p.scl}, board.${p.sda}, frequency=100000)`],
    init: [], write: N => locked([`_bus.writeto(${N}_I2C_ADDRESS, out)`]), read: N => locked([`_bus.writeto_then_readfrom(${N}_I2C_ADDRESS, bytes([addr]), data)   # a repeated START`]) },
};
const MICROBIT = {
  spi: { make: (p, n, N) => ['from microbit import *', `spi, pin${num(p.ss)}`, `spi.init(baudrate=${N}_SPI_HZ)`],
    init: ['_ss.write_digital(1)'], write: ['_ss.write_digital(0)', '_bus.write(out)', '_ss.write_digital(1)', '_sleep_us(1)'],
    read: ['_ss.write_digital(0)', '_bus.write(bytes([0x80 | addr]))', 'data = _bus.read(n)', '_ss.write_digital(1)', '_sleep_us(1)'] },
  i2c: { make: () => ['from microbit import *', 'i2c'],
    init: [], write: N => [`_bus.write(${N}_I2C_ADDRESS, out)`], read: N => [`_bus.write(${N}_I2C_ADDRESS, bytes([addr]), repeat=True)   # a repeated START`, `data = _bus.read(${N}_I2C_ADDRESS, n)`] },
};
const wayOf = (b, runtime) => (runtime === 'circuitpython' ? BUSIO : b.mcu === 'nRF52833' ? MICROBIT : MACHINE);

/**
 * The map's module for the device `board` (its `runtime` 'circuitpython', or none for MicroPython), its lines on the use
 * for its interface `bus` (SPI1, I2C0; none, or not its board's: its first): { code, file: '<name>.py' }.
 */
export function regmapModule(m, { board, runtime, bus } = {}) {
  const regs = regsByAddr(m), N = m.name.toUpperCase(), n = m.name, spi = m.bus === 'spi', b = mcuBoard(board);
  const buses = spi ? b.spis : b.i2cs, id = Object.hasOwn(buses, bus ?? '') ? bus : Object.keys(buses)[0], way = wayOf(b, runtime)[m.bus];
  const body = l => (typeof l === 'function' ? l(N) : l).map(x => `    ${x}`);
  const [from, args, ...first] = way.make(buses[id], num(id.replace('I2C', '')) || '0', N, b.mcu === 'ESP8266EX');
  const L = lines(`# ${n}.py: the registers of the register map ${n}.regs.json, the FPGA's, over ${spi ? 'SPI' : `I2C at the address ${hexByte(m.address)}`}.`,
    '# Generated by Silinx (edit the map, not this file).',
    `# In the program, in ${RUNTIME_NAMES[runtime === 'circuitpython' ? runtime : 'micropython']} (the ${b.name}'s ${id}):`,
    [from, `from ${n} import *`, ...first, `${n}_init(${args})`].map(l => `#   ${l}`), '');
  if (body(way.read).some(l => /_sleep_us/.test(l))) L.push(SLEEP, '');
  if (spi) L.push(`${N}_SPI_HZ = 125000   # the SCK rate: the bench's SPI interface's`, '');
  else L.push(`${N}_I2C_ADDRESS = ${hexByte(m.address)}`, '');
  const nw = Math.max(...regs.map(r => r.name.length), 1);
  for (const r of regs) L.push(`${`${N}_${r.name.toUpperCase()}`.padEnd(N.length + 1 + nw)} = ${hexByte(r.addr)}   # ${r.width} bit(s), ${r.access}${r.strobe ? ', a pulse when written' : ''}`);
  const globals = spi ? '_bus, _ss' : '_bus';
  L.push('', `# the bus${spi ? ' and its SS pin' : ''}, the program's`, `def ${n}_init(${spi ? 'spi, ss' : 'i2c'}):`, `    global ${globals}`, `    ${globals} = ${spi ? 'spi, ss' : 'i2c'}`, ...body(way.init), '',
    '# n bytes at addr, the least significant first',
    `def ${n}_write(addr, v, n):`, `    out = bytes([${spi ? 'addr & 0x7f' : 'addr'}] + [(v >> (8 * i)) & 0xff for i in range(n)])`, ...body(way.write), '',
    `def ${n}_read(addr, n):`, '    data = bytearray(n)', ...body(way.read), '    return int.from_bytes(data, "little")', '');
  for (const r of regs) {
    const A = `${N}_${r.name.toUpperCase()}`;
    if (r.access !== 'wo') L.push(`def ${n}_read_${r.name}():`, `    return ${n}_read(${A}, ${r.bytes})`, '');
    if (r.access !== 'ro') L.push(`def ${n}_write_${r.name}(v):`, `    ${n}_write(${A}, v, ${r.bytes})`, '');
  }
  return { code: L.join('\n'), file: `${n}.py` };
}
