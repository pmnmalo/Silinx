// The FPGA boards programmed by their own USB, not over JTAG, as a device of a bench (#9909; never a real board: the
// programmer and the USB listing stand-ins): the same design in a project of its own (Configure Target Device) and on a
// bench beside an Uno (Program), the same openFPGALoader command and the same USB device asked for by the page; the bench's
// lines say each board's own way; the GateMate's board refused with the same message both ways.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, makeFakes, isolatedPath, writeConfig, waitJob, ROOT, POSIX_ONLY } from './server-helpers.js';
import { ecp5Bit } from './fixtures/open-bitstreams.js';
import { nodeBoard } from '../core/bench-fpga-project.js';
import { planLine } from '../core/bench-plan.js';
import { nodeUsbIds } from '../core/bench-usb.js';
import { usbTarget } from '../core/usb-program.js';

let tmp, oldPath, P, jobs, startSystemProgram, startProgramming, plans;
const LOG = () => process.env.FAKE_PROG_LOG;
const connect = (devices) => fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'usb-devices.json'), JSON.stringify(devices));

before(async () => {
  tmp = await scratchEnv('silinx-usb-boards-');
  const fakes = await makeFakes(tmp);
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(fakes.prog, path.dirname(process.execPath));
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog.log');
  await writeConfig({ mode: 'silinx', paths: { adepttool: fakes.adept, 'usb-devices': path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices'), 'arduino-cli': path.join(tmp, 'none') } });
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  plans = await import('../server/bench-plan.js');
  ({ startSystemProgram } = await import('../server/bench-program.js'));
  ({ startProgramming } = await import('../server/impl-routes.js'));
});
beforeEach(() => fs.rmSync(LOG(), { force: true }));
after(() => { process.env.PATH = oldPath; delete process.env.FAKE_PROG_LOG; fs.rmSync(tmp, { recursive: true, force: true }); });

// gates-fpga on `board` in a project of its own, and on a bench beside an Uno, each with its configuration file `data`
async function both(board, data) {
  const one = `one-${board}`, bench = `bench-${board}`;
  await P.createProject({ name: one, template: 'gates-fpga', board });
  await P.createProject({ name: bench, board });
  const pj = await P.readProject(one), from = P.projectDir(one), dir = P.projectDir(bench), file = path.join(dir, 'bench.circ.json');
  const m = JSON.parse(fs.readFileSync(file, 'utf8')), part = m.parts[0];
  for (const f of fs.readdirSync(from, { recursive: true }).map(String).filter((x) => /\.vhd$/.test(x) && !/_tb/.test(x))) fs.copyFileSync(path.join(from, f), path.join(dir, part.label, 'src', path.basename(f)));
  fs.copyFileSync(path.join(from, pj.constraints), path.join(dir, part.constraints));
  part.module = pj.top;
  m.parts.push({ id: 'A1', type: 'arduino-uno', x: 0, y: -60, label: 'uno' });
  fs.writeFileSync(file, JSON.stringify(m));
  const sys = await plans.projectSystemOf(bench), node = sys.model.nodes.find((n) => n.kind === 'fpga');
  const entry = async () => (await plans.planOf(bench, sys.model, sys.files)).nodes.find((e) => e.id === node.id);
  const image = (await entry()).image, own = `build/${path.basename(image)}`;
  for (const f of [path.join(from, own), path.join(dir, image)]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); }
  return { one, bench, node, device: pj.device, image, own, entry: await entry(), files: [path.join(from, own), path.join(dir, image)] };
}
// a job's lines, and what the programmer was called with, its file by its place
async function run(start, p) {
  const j = await waitJob(jobs, (await start()).id, { timeoutMs: 30000 });
  const log = fs.existsSync(LOG()) ? fs.readFileSync(LOG(), 'utf8').trim() : '';
  fs.rmSync(LOG(), { force: true });
  return { j, ran: p.files.reduce((t, f) => t.replaceAll(f, '<file>'), log) };
}

const CRAB = ecp5Bit({ part: 'LFE5U-25F-8CSFBGA285', idcode: 0x41111043 });
const FLASH = 'into its SPI flash, over its USB', DFU = 'by its DFU bootloader, over its USB';
for (const [board, ext, data, args, serial, way] of [
  ['icebreaker', '.bin', 'BIN', '-b ice40_generic', true, FLASH],
  ['icestick', '.bin', 'BIN', '-b ice40_generic', true, FLASH],
  ['upduino', '.bin', 'BIN', '-b ice40_generic -c ft232', true, FLASH],
  ['orangecrab', '.bit', CRAB, '-b orangecrab', false, DFU],
]) {
  test(`#9909 ${board} on a bench: programmed as in a project of its own, and said so`, { skip: POSIX_ONLY }, async () => {
    const p = await both(board, data), id = nodeUsbIds(p.node)[0], device = { vendor: id.vendor, product: id.product, serial: 'S1', name: 'its USB' };
    connect([device]);
    assert.equal(path.extname(p.image), ext);
    const alone = await run(() => startProgramming({ project: p.one }), p);
    assert.equal(alone.j.status, 'ok', alone.j.lines.join('\n'));
    assert.equal(alone.ran, `openFPGALoader ${args} <file>`);
    const bench = await run(() => startSystemProgram(p.bench, { node: p.node.id }), p);
    assert.equal(bench.j.status, 'ok', bench.j.lines.join('\n'));
    // (the bench's picks its board by its serial number where openFPGALoader can)
    assert.equal(bench.ran, `openFPGALoader ${args}${serial ? ' --ftdi-serial S1' : ''} <file>`);
    assert.ok(bench.j.lines.includes(`  ${p.node.id}: ${p.image} on USB ${id.vendor}:${id.product}, serial S1 (its USB), ${way}`), bench.j.lines.join('\n'));
    assert.ok(planLine(p.entry).endsWith(`; built by the Silinx toolchain to ${p.image}, programmed ${way}`), planLine(p.entry));
    assert.doesNotMatch(bench.j.lines.join('\n'), /JTAG/);
    // (the page's WebUSB: the same USB asked for, by the board, its device and the file)
    const asked = usbTarget({ board: nodeBoard(p.node), device: nodeBoard(p.node).device, file: p.image });
    assert.ok(asked?.filters.length);
    assert.deepEqual(asked, usbTarget({ board: nodeBoard(p.node), device: p.device, file: p.own }));
  });
}

test('#9909 a GateMate evaluation board on a bench: refused as in a project of its own, no programmer run', { skip: POSIX_ONLY }, async () => {
  const p = await both('gatemate-evb', 'BIT'), id = nodeUsbIds(p.node)[0];
  connect([{ vendor: id.vendor, product: id.product, serial: 'S1', name: 'its USB' }]);
  const why = `a GateMate's board is not programmed from Silinx: its ${path.basename(p.image)} is loaded by openFPGALoader (openFPGALoader -b gatemate_evb_jtag ${path.basename(p.image)}), outside Silinx`;
  await assert.rejects(startProgramming({ project: p.one }), { status: 400, message: why });
  const { j, ran } = await run(() => startSystemProgram(p.bench, { node: p.node.id }), p);
  assert.equal(j.status, 'error');
  assert.deepEqual(j.lines.filter((l) => /^(ERROR|WARNING): gatemate/.test(l)), [`ERROR: ${p.node.id}: not programmed: ${why}`]);
  assert.equal(ran, '');
});
