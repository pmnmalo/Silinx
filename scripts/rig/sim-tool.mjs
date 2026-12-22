// The programs of the test rig's simulated boards (#1830, scripts/rig/simulated.mjs), as the local server runs the real ones:
//   sim-tool.mjs usb-devices <boards>                                   the USB listing (server/usb-devices.js)
//   sim-tool.mjs arduino-cli <boards> board list --format json          the serial ports
//   sim-tool.mjs arduino-cli <boards> compile --fqbn F … --output-dir O S   a sketch's .hex, by Silinx's avr-gcc
//   sim-tool.mjs arduino-cli <boards> upload … --port P --input-file H   an Arduino's .hex kept by its board
//   sim-tool.mjs arduino-cli <boards> monitor -p P …                    a board's serial port
//   sim-tool.mjs djtgcfg <boards> prog -d SN:S -i 0 -f F                 an FPGA board's bitstream kept
//   sim-tool.mjs python <boards> -c …                                    adepttool's Python: the FPGA boards' serial numbers
//   sim-tool.mjs python <boards> …/ila-scan.py --bits R --device N       an FPGA board's logic analyzer (sim-fpga.mjs)
// <boards>: a folder, a file a board. On its port a board runs the program it holds, on Silinx's emulator
// (core/bench-run.js), answering what it is sent; a MicroPython board sent a control byte first is being programmed: its raw REPL
// (core/raw-repl-sim.js). Its fault, as simulated.mjs says.
import fs from 'node:fs';
import path from 'node:path';

const [tool, dir, ...args] = process.argv.slice(2);
const fileOf = (b) => path.join(dir, `${b.id}.json`);
const boards = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const connected = boards.filter((b) => b.fault !== 'absent');
const opt = (k) => args[args.indexOf(k) + 1];
const at = (port) => {
  const b = connected.find((x) => x.port === port);
  if (!b) { console.error("Port monitor error: command 'open' failed: Serial port not found"); process.exit(1); }
  return b;
};
const save = (b) => fs.writeFileSync(fileOf(b), JSON.stringify(b));
const forever = () => setInterval(() => {}, 1000);

// (a Digilent Adept board: its serial number is adepttool's to say, the USB listing has none, as a real one's)
const adept = connected.filter((b) => b.adept);

if (tool === 'usb-devices') console.log(JSON.stringify(connected.map(({ vendor, product, serial, board, adept: a }) => ({ vendor, product, ...(!a && { serial }), name: `simulated ${board}` }))));
else if (tool === 'djtgcfg') await djtgcfg();
else if (tool === 'python' && args[0] === '-c') console.log(JSON.stringify(adept.map((b) => ({ serial: b.serial, product: `simulated ${b.board}` }))));
else if (tool === 'python' && path.basename(args[0]) === 'ila-scan.py') {
  await (await import('./sim-fpga.mjs')).scans(adept[Number(opt('--device'))], Number(opt('--bits')));
  process.exit(0);
} else if (tool === 'python') { console.error(`simulated adepttool: no script ${args[0]}`); process.exit(2); }
else if (args[0] === 'compile') await compile();
else if (args[0] === 'version') console.log('arduino-cli  Version: 0.0.0 (simulated boards)');
else if (args[0] === 'core') console.log(JSON.stringify({ platforms: [{ id: 'arduino:avr', installed_version: '0.0.0', name: 'simulated' }] }));
else if (args[0] === 'board') {
  console.log(JSON.stringify({ detected_ports: connected.filter((b) => b.port).map((b) => ({ port: { address: b.port, properties: { vid: `0x${b.vendor}`, pid: `0x${b.product}`, serialNumber: b.serial } } })) }));
} else if (args[0] === 'upload') {
  const b = at(opt('--port'));
  if (b.fault === 'hang') forever();
  else {
    b.files = { 'program.hex': fs.readFileSync(opt('--input-file'), 'utf8') };
    save(b);
    console.log('simulated board: its flash written and verified');
  }
} else if (args[0] === 'monitor') await monitor(at(opt('-p')));
else { console.error(`simulated arduino-cli: no command ${args[0]}`); process.exit(2); }

async function djtgcfg() {
  const b = adept.find((x) => `SN:${x.serial}` === opt('-d'));
  if (args[0] !== 'prog' || !b) { console.error(args[0] === 'prog' ? 'ERROR: unable to open device' : `simulated djtgcfg: no command ${args[0]}`); process.exit(1); }
  if (b.fault === 'hang') { forever(); return; }
  b.files = { 'design.bit': fs.readFileSync(opt('-f')).toString('base64') };
  b.design = await (await import('./sim-fpga.mjs')).designOf(opt('-f'));
  save(b);
  console.log('Programming succeeded.');
}

// a sketch's folder compiled as the local server does when no arduino-cli is named: its lines on the error output
async function compile() {
  // (nothing downloaded unless SILINX_RIG_DOWNLOAD says so)
  if (process.env.SILINX_RIG_DOWNLOAD !== '1') globalThis.fetch = async (url) => { throw new Error(`the rig downloads nothing without --download (${url})`); };
  const { AVR_FQBN, nodeSketch } = await import('../../core/avr-compile.js');
  const { buildNodeSketch } = await import('../../core/avr-sketch-build.js');
  const { serverAvrGcc } = await import('../../server/avr-gcc.js');
  const from = args.at(-1), files = fs.readdirSync(from, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `b/${path.relative(from, path.join(e.parentPath, e.name))}`);
  const node = { id: 'b', kind: 'mcu', board: Object.keys(AVR_FQBN).find((k) => AVR_FQBN[k] === opt('--fqbn')) };
  try {
    const r = await buildNodeSketch(await serverAvrGcc(), node, nodeSketch(node, files), async (f) => fs.readFileSync(path.join(from, f.slice(2)), 'utf8'));
    for (const l of r.lines) console.error(l);
    if (!r.ok) process.exit(1);
    fs.mkdirSync(opt('--output-dir'), { recursive: true });
    fs.writeFileSync(path.join(opt('--output-dir'), `${path.basename(from)}.ino.hex`), r.hex);
  } catch (e) { console.error(e.message); process.exit(1); }
}

async function monitor(b) {
  forever();
  let feed = null, queue = Promise.resolve();
  process.stdin.on('data', (d) => { queue = queue.then(async () => {
    if (b.fault === 'hang') return;
    feed ??= d[0] < 0x20 ? await repl(b) : await running(b);
    const out = await feed([...d]);
    if (out.length) process.stdout.write(Buffer.from(out));
  }).catch((e) => { console.error(e.message); process.exit(1); }); });
  process.stdin.on('end', () => { queue.then(() => process.exit(0)); });
}

// the board's raw REPL, its files kept
async function repl(b) {
  const { MicroPythonBoard } = await import('../../core/raw-repl-sim.js');
  const board = new MicroPythonBoard({ files: b.files ?? {} });
  return (bytes) => {
    const out = board.feed(bytes);
    b.files = Object.fromEntries(Object.keys(board.files).map((k) => [k, board.text(k)]));
    save(b);
    return out;
  };
}

// the program the board holds running: started, then, for each text sent, what it answers in half a second of its time
async function running(b) {
  const program = b.files?.['program.hex'] ? 'program.hex' : 'main.py';
  if (!b.files?.[program] || b.fault === 'silent') return () => [];
  await import('../../server/rp2040-firmware.js');
  await import('../../server/esp32-spawn.js');
  const { prepareSystem } = await import('../../core/bench-run.js');
  const run = await prepareSystem({ name: 'board', nodes: [{ id: 'b', kind: 'mcu', board: b.board, firmware: program, interfaces: [] }], links: [] },
    { firmware: async (p) => b.files[p], nodeFiles: async () => Object.keys(b.files) });
  if (run.error) throw new Error(run.error);
  const [term] = run.terminals.values();
  const go = (ms) => { const t = run.sim.now + ms * 1e9; return run.sim.async ? run.sim.runAsync(t) : run.sim.run(t); };
  await go(700);
  return async (bytes) => {
    const from = term.received.length;
    term.send(bytes);
    await go(500);
    return term.received.slice(from).map((x) => (b.fault === 'wrong' ? x.byte ^ 1 : x.byte));
  };
}
