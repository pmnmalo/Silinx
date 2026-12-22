// A board programmed with none picked, several connected (#9356, server/several-boards.js; the Nexus boards' first, #9212):
// Configure Target Device, the PROM's operations and the MCP's program_board, each programmer a stand-in (never a real board)
// and the connected devices a stand-in listing: none, one and two boards for each programmer and cable; a device that only
// shares the board's USB id told apart where the programmer does it itself; a board already picked, programmed.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { scratchEnv, makeFakes, isolatedPath, writeConfig, waitJob, makeBit, POSIX_ONLY } from './server-helpers.js';
import { ecp5Bit, gowinFs } from './fixtures/open-bitstreams.js';

let tmp, fakes, oldPath, P, jobs, prog, several, boards, list, enumFile, cfg;
const LOG = () => process.env.FAKE_PROG_LOG;
const ran = async () => (await fs.readFile(LOG(), 'utf8').catch(() => '')).split('\n').filter(Boolean);
const clear = () => fs.rm(LOG(), { force: true });

before(async () => {
  tmp = await scratchEnv('silinx-several-');
  fakes = await makeFakes(tmp);
  oldPath = process.env.PATH;
  process.env.PATH = isolatedPath(fakes.prog);
  process.env.FAKE_PROG_LOG = path.join(tmp, 'prog.log');
  delete process.env.XILINX;
  list = path.join(tmp, 'usb.json'); enumFile = path.join(tmp, 'enum.txt');
  const script = async (file, text) => { await fs.writeFile(file, text, { mode: 0o755 }); return file; };
  const usb = await script(path.join(tmp, 'usb-list'), `#!/bin/sh\ncat '${list}'\n`);
  // (djtgcfg: its enum the file's, or a failure with none; its prog logged)
  const djtgcfg = await script(path.join(tmp, 'djtgcfg'), `#!/bin/sh\n[ "$1" = enum ] && { cat '${enumFile}' 2>/dev/null; exit $?; }\necho "djtgcfg $*" >> "$FAKE_PROG_LOG"\n`);
  cfg = { paths: { adepttool: fakes.adept, 'usb-devices': usb, 'arduino-cli': path.join(tmp, 'none'), djtgcfg } };
  await writeConfig(cfg);
  P = await import('../server/projects.js');
  jobs = await import('../server/jobs.js');
  prog = await import('../server/programmer.js');
  several = await import('../server/several-boards.js');
  boards = await import('../server/devices.js');
});
beforeEach(async () => { await clear(); await fs.rm(enumFile, { force: true }); });
after(async () => {
  process.env.PATH = oldPath;
  delete process.env.FAKE_PROG_LOG;
  await fs.rm(tmp, { recursive: true, force: true });
});

const dev = (vendor, product, serial, name) => ({ vendor, product, ...(serial && { serial }), ...(name && { name }) });
const connect = devices => fs.writeFile(list, JSON.stringify(devices));
const adept = s => dev('1443', '0007', s, 'Digilent Adept USB Device');
const djtgEnum = (...bs) => fs.writeFile(enumFile, `Found ${bs.length} device(s)\n${bs.map(([name, serial]) => `\nDevice: ${name}\n    Product Name:   Digilent ${name}\n    Serial Number:  ${serial}\n`).join('')}`);
const job = async run => waitJob(jobs, jobs.createJob('program', run).id);
const refusal = (tool, ...ds) => `${ds.length} devices of the board's USB kind are connected (${ds.map(d => `USB ${d.vendor}:${d.product}, ${d.serial ? `serial ${d.serial}` : 'no serial number'}${d.name ? ` (${d.name})` : ''}`).join('; ')}) and ${tool} would program the first one it finds: connect only the board to program`;
let n = 0;
async function program(req, data = makeBit(), ext = '.bit') {
  const bitfile = path.join(tmp, `f${++n}${ext}`);
  await fs.writeFile(bitfile, data);
  const j = await job(x => prog.programJob(x, { ...req, bitfile }));
  return { ...j, bitfile, lines: j.lines };
}

const ECP5 = { family: 'ecp5', part: 'lfe5u-85f', package: 'cabga381', speed: '-6' };
const CRAB = { family: 'ecp5', part: 'lfe5u-25f', package: 'csfbga285', speed: '-6' };
const NANO4K = { family: 'gowin', part: 'gw1nsr-4c', package: 'qn48', speed: '-7' };
// each programmer and cable: the request, the file, two boards of the kind it would take the first of, the command with one
const CASES = [
  ['openFPGALoader, an FT2232H (Basys 3)', { board: 'basys3' }, [], ['0403', '6010'], /^openFPGALoader -b basys3 --index-chain 0 /],
  ['openFPGALoader, an iCE40\'s flash', { board: 'icebreaker' }, ['BIN', '.bin'], ['0403', '6010'], /^openFPGALoader -b ice40_generic /],
  ['openFPGALoader, an FT232H\'s flash (UPduino)', { board: 'upduino' }, ['BIN', '.bin'], ['0403', '6014'], /^openFPGALoader -b ice40_generic -c ft232 /],
  ['openFPGALoader, an FT231X (ULX3S)', { board: 'ulx3s', expectDevice: ECP5 }, [ecp5Bit()], ['0403', '6015'], /^openFPGALoader -b ulx3s -m /],
  ['openFPGALoader, a DFU bootloader (OrangeCrab)', { board: 'orangecrab', expectDevice: CRAB }, [ecp5Bit({ part: 'LFE5U-25F-6CSFBGA285', idcode: 0x41111043 })], ['1209', '5af0'], /^openFPGALoader -b orangecrab /],
  ['openFPGALoader, a board of no id of Silinx\'s (Tang Nano 4K)', { board: 'tangnano4k', expectDevice: NANO4K, force: true }, [gowinFs(), '.fs'], ['0403', '6010'], /^openFPGALoader -b tangnano4k -m /],
  ['openFPGALoader, a USB-Blaster (DE0-CV)', { board: 'de0-cv' }, ['RBF', '.rbf'], ['09fb', '6001'], /^openFPGALoader -c usb-blaster /],
  ['openFPGALoader, an external JTAG-HS2 (Nexys2)', { board: 'nexys2', tool: 'openFPGALoader' }, [], ['0403', '6014'], /^openFPGALoader -c digilent_hs2 /],
  ['openFPGALoader, no board and no cable: its FT2232', { tool: 'openFPGALoader' }, [], ['0403', '6010'], /^openFPGALoader --index-chain 0 /],
  ['xc3sprog, a Platform Cable', { board: 's3e-starter', tool: 'xc3sprog' }, [], ['03fd', '0008'], /^xc3sprog -c xpc -v -p 0 /],
  ['xc3sprog, the Papilio One\'s FT2232', { board: 'papilio-one', tool: 'xc3sprog' }, [], ['0403', '6010'], /^xc3sprog -c papilio /],
  ['iMPACT, a Platform Cable', { board: 's3e-starter', tool: 'impact' }, [], ['03fd', '0008'], /^impact -batch /],
  ['iMPACT, the board\'s own USB (Nexys2)', { board: 'nexys2', tool: 'impact' }, [], ['1443', '0007'], /^impact -batch /],
  ['iMPACT, the EDGE Spartan 6\'s FT2232H', { board: 'edge-spartan6', tool: 'impact' }, [], ['0403', '6010'], /^impact -batch /],
  ['djtgcfg, two of one name', { board: 'nexys2', tool: 'djtgcfg' }, [], ['1443', '0007'], /^djtgcfg prog -d Nexys2 -i 0 -f /, ds => djtgEnum(...ds.map(d => ['Nexys2', d.serial]))],
  ['adepttool', { board: 'basys2', tool: 'adepttool' }, [], ['1443', '0007'], /^python basys2_prog\.py --device 0 /],
];

for (const [what, req, file, [vendor, product], command, also] of CASES) {
  test(`#9356 ${what}: none connected, one, two`, { skip: POSIX_ONLY }, async () => {
    const A = dev(vendor, product, 'A1'), B = dev(vendor, product, 'A2'), other = dev('2341', '0043', 'U1', 'Arduino Uno');
    const tool = command.source.includes('python') ? 'adepttool' : /^\^(\w+)/.exec(command.source)[1];
    // none, one (another kind of device beside it): the programmer run once, its command as before
    for (const ds of [[], [other], [A], [other, A]]) {
      await clear();
      await connect(ds); await also?.(ds.filter(d => d !== other));
      const j = await program(req, ...file);
      assert.equal(j.status, 'ok', `${ds.length}: ${j.error}\n${j.lines.join('\n')}`);
      const log = await ran();
      assert.equal(log.length, 1, log.join('\n'));
      assert.match(log[0], command);
    }
    // two: refused, whatever force says, and the programmer never run
    await clear();
    await connect([A, other, B]); await also?.([A, B]);
    for (const force of [false, true]) {
      const j = await program({ ...req, force: force || req.force }, ...file);
      assert.deepEqual([j.status, j.error], ['error', refusal(tool, A, B)]);
      assert.ok(!j.lines.some(l => /^Programming /.test(l)), j.lines.join('\n'));
    }
    assert.deepEqual(await ran(), []);
  });
}

test('#9356 no board connected: the programmer\'s own failure, said', { skip: POSIX_ONLY }, async () => {
  await connect([]);
  for (const [tool, req, error] of [['openFPGALoader', { board: 'basys3' }, 'openFPGALoader exited with code 1'], ['xc3sprog', { board: 's3e-starter', tool: 'xc3sprog' }, 'xc3sprog exited with code 1']]) {
    process.env.FAKE_PROG_FAIL = tool;
    try { assert.equal((await program(req)).error, error); } finally { delete process.env.FAKE_PROG_FAIL; }
  }
});

test('#9356 a device that shares the board\'s USB id, told apart by the programmer itself: not refused', { skip: POSIX_ONLY }, async () => {
  // djtgcfg: a Basys2 beside a Nexys2, by its name
  await connect([adept('D1'), adept('D2')]);
  await djtgEnum(['Basys2', 'D1'], ['Nexys2', 'D2']);
  let j = await program({ board: 'nexys2', tool: 'djtgcfg' });
  assert.equal(j.status, 'ok', j.error);
  assert.match((await ran()).join(), /^djtgcfg prog -d Nexys2 /);
  // (two Nexys2 and a Basys2: the two alone said; its enum failing: every one)
  await connect([adept('D1'), adept('D2'), adept('D3')]);
  await djtgEnum(['Basys2', 'D1'], ['Nexys2', 'D2'], ['Nexys2', 'D3']);
  j = await program({ board: 'nexys2', tool: 'djtgcfg' });
  assert.equal(j.error, refusal('djtgcfg', adept('D2'), adept('D3')));
  await fs.rm(enumFile);
  j = await program({ board: 'nexys2', tool: 'djtgcfg' });
  assert.equal(j.error, refusal('djtgcfg', adept('D1'), adept('D2'), adept('D3')));
  // adepttool takes the first Adept board, a Basys2 or not: refused
  await connect([adept('D1'), adept('D2')]);
  assert.equal((await program({ board: 'basys2', tool: 'adepttool' })).error, refusal('adepttool', adept('D1'), adept('D2')));
  // xc3sprog's JTAG-HS2 by its product name; one listed with no name (Windows's) may be it
  const hs2 = dev('0403', '6014', 'H1', 'Digilent USB Device'), ft = dev('0403', '6014', 'F1', 'Single RS232-HS'), bare = dev('0403', '6014', 'W1');
  await clear();
  await connect([hs2, ft]);
  j = await program({ tool: 'xc3sprog', cable: 'jtaghs2' });
  assert.equal(j.status, 'ok', j.error);
  assert.match((await ran()).join(), /^xc3sprog -c jtaghs2 /);
  await connect([hs2, ft, bare]);
  assert.equal((await program({ tool: 'xc3sprog', cable: 'jtaghs2' })).error, refusal('xc3sprog', hs2, bare));
  // openFPGALoader compares no name: the other FTDI could be the first
  await connect([hs2, ft]);
  assert.equal((await program({ tool: 'openFPGALoader', cable: 'digilent_hs2' })).error, refusal('openFPGALoader', hs2, ft));
  // iMPACT's EDGE Spartan 6 beside an FTDI of another name
  await connect([dev('0403', '6010', 'E1', 'EDGE'), dev('0403', '6010', 'T1', 'Sipeed')]);
  assert.equal((await program({ board: 'edge-spartan6', tool: 'impact' })).status, 'ok');
  // the Colorlight i5's CMSIS-DAP: openFPGALoader refuses several by itself
  assert.deepEqual(several.programmerUsb(prog.resolveOptions({}, {}, 'colorlight-i5'), boards.findBoard('colorlight-i5')), []);
});

test('#9356 the board picked already: programmed beside another of its kind', { skip: POSIX_ONLY }, async () => {
  await connect([dev('0403', '6010', 'A1'), dev('0403', '6010', 'A2'), adept('D1'), adept('D2'), dev('03fd', '0008'), dev('03fd', '0008')]);
  await djtgEnum(['Nexys2', 'D1'], ['Nexys2', 'D2']);
  for (const [req, command] of [[{ board: 'basys3', ftdiSerial: 'A2' }, /^openFPGALoader -b basys3 --ftdi-serial A2 /], [{ board: 'nexys2', tool: 'djtgcfg', device: 'SN:D2' }, /^djtgcfg prog -d SN:D2 /],
    [{ board: 'basys2', tool: 'adepttool', device: '1' }, /^python basys2_prog\.py --device 1 /], [{ board: 's3e-starter', tool: 'impact', cable: 'usb22' }, /^impact -batch /]]) {
    await clear();
    const j = await program(req);
    assert.equal(j.status, 'ok', j.error);
    assert.match((await ran()).join(), command);
  }
});

test('#9356 the PROM: with two boards connected, no operation run', { skip: POSIX_ONLY }, async () => {
  const bitfile = path.join(tmp, 'top_prom.bit');
  await fs.writeFile(bitfile, makeBit());
  const outfile = path.join(tmp, 'backup', 'p.bin'), prom = req => job(j => prog.promJob(j, req));
  await connect([adept('D1'), adept('D2')]);
  for (const op of ['program', 'verify', 'read', 'erase', 'reconfigure'])
    assert.equal((await prom({ op, board: 'nexys2', bitfile, outfile })).error, refusal('adepttool', adept('D1'), adept('D2')).replace('would program', 'would use').replace(/program$/, 'use'), op);
  // the EDGE Spartan 6's SPI flash, openFPGALoader's
  const edge = [dev('0403', '6010', 'E1'), dev('0403', '6010', 'E2')];
  await connect(edge);
  assert.equal((await prom({ op: 'program', board: 'edge-spartan6', bitfile })).error, refusal('openFPGALoader', ...edge));
  assert.deepEqual(await ran(), []);
  // one board: as before; the board picked by its index
  await connect([adept('D1')]);
  assert.equal((await prom({ op: 'erase', board: 'nexys2' })).status, 'ok');
  await connect([adept('D1'), adept('D2')]);
  assert.equal((await prom({ op: 'erase', board: 'nexys2', device: '1' })).status, 'ok');
  assert.deepEqual(await ran(), ['python xcf_prog.py --device 0 erase', 'python xcf_prog.py --device 1 erase']);
});

// (config.json's paths['usb-devices'], the user's own command: what it prints is asked for, so not read is said; #9396)
test('#9396 the user\'s own list of USB devices not JSON: refused with why, whatever force says, a PROM\'s operation too; nothing programmed', { skip: POSIX_ONLY }, async () => {
  const error = 'usb-list: not a list of USB devices as JSON';
  for (const text of ['', 'no devices found', '[{ "vendor": "0403"']) {
    await fs.writeFile(list, text);
    for (const force of [false, true]) {
      const j = await program({ board: 'basys3', force });
      assert.deepEqual([j.status, j.error], ['error', error], text);
      assert.ok(!j.lines.some(l => /^Programming /.test(l)), j.lines.join('\n'));
    }
    const prom = await job(x => prog.promJob(x, { board: 'basys2', op: 'erase' }));
    assert.deepEqual([prom.status, prom.error], ['error', error], text);
  }
  assert.deepEqual(await ran(), []);
  // (a board picked already: its programmer needs no list)
  const picked = await program({ board: 'basys3', ftdiSerial: 'A1' });
  assert.equal(picked.status, 'ok', picked.error);
  assert.equal((await ran()).length, 1);
});

// The system's own listing: macOS's command a stand-in that fails, or answers what does not read; Linux's
// /sys/bus/usb/devices not readable (Windows's PowerShell is looked for in its own paths, no stand-in here). One that lists two boards with it: refused, so it is the listing asked
test('#9396 the system\'s own USB listing failing: programming goes on, the programmer choosing its board as before', { skip: POSIX_ONLY }, async t => {
  const bin = path.join(tmp, 'system'), asked = path.join(tmp, 'asked.log'), answer = path.join(tmp, 'answer.txt'), status = path.join(tmp, 'status');
  await fs.mkdir(bin);
  await fs.writeFile(path.join(bin, 'system_profiler'), `#!/bin/sh\necho listed >> '${asked}'\ncat '${answer}'\nexit $(cat '${status}')\n`, { mode: 0o755 });
  const PATH = process.env.PATH, platform = Object.getOwnPropertyDescriptor(process, 'platform'), { readdir, readFile } = fs;
  t.after(async () => { process.env.PATH = PATH; Object.defineProperty(process, 'platform', platform); await writeConfig(cfg); });
  process.env.PATH = `${bin}${path.delimiter}${PATH}`;
  const { 'usb-devices': _, ...paths } = cfg.paths;
  await writeConfig({ ...cfg, paths });
  const USB = '/sys/bus/usb/devices', no = () => Promise.reject(Object.assign(new Error('EACCES: permission denied'), { code: 'EACCES' }));
  let sys = null;   // (the devices of Linux's /sys, or null: not readable)
  t.mock.method(fs, 'readdir', (d, ...a) => (String(d) !== USB ? readdir.call(fs, d, ...a) : (note(), sys ? Promise.resolve(sys.map((x, i) => `1-${i}`)) : no())));
  t.mock.method(fs, 'readFile', (f, ...a) => {
    const m = /^\/sys\/bus\/usb\/devices\/1-(\d+)\/(\w+)$/.exec(String(f));
    return !m ? readFile.call(fs, f, ...a) : { idVendor: 1, idProduct: 1, serial: 1 }[m[2]] && sys ? Promise.resolve(`${{ idVendor: sys[m[1]].vendor, idProduct: sys[m[1]].product, serial: sys[m[1]].serial }[m[2]]}\n`) : no();
  });
  let looks = 0;
  const note = () => { looks++; };
  const askedFor = async () => { const n = looks + (await fs.readFile(asked, 'utf8').catch(() => '')).split('\n').filter(Boolean).length; looks = 0; await fs.rm(asked, { force: true }); return n; };
  const two = [dev('0403', '6010', 'A1'), dev('0403', '6010', 'A2')];
  const listing = {
    darwin: JSON.stringify({ SPUSBHostDataType: two.map(d => ({ USBDeviceKeyVendorID: `0x${d.vendor}`, USBDeviceKeyProductID: `0x${d.product}`, USBDeviceKeySerialNumber: d.serial })) }),
    linux: '',
  };
  for (const [os, good] of Object.entries(listing)) {
    Object.defineProperty(process, 'platform', { ...platform, value: os });
    // (its answer read: two boards, refused)
    await clear(); await fs.writeFile(answer, good); await fs.writeFile(status, '0'); sys = two;
    const several = await program({ board: 'basys3' });
    assert.deepEqual([several.status, several.error], ['error', refusal('openFPGALoader', ...two)], os);
    assert.equal(await askedFor(), 1, os);
    // (failed, its answer not to be trusted; answered nothing that reads)
    sys = null;
    for (const [text, code] of [[good, '1'], ['', '1'], ['not a listing', '0']]) {
      await clear(); await fs.writeFile(answer, text); await fs.writeFile(status, code);
      const j = await program({ board: 'basys3' });
      assert.equal(j.status, 'ok', `${os}: ${j.error}\n${j.lines.join('\n')}`);
      assert.deepEqual(j.lines.filter(l => /WARNING|ERROR/.test(l)), [], os);
      assert.ok(await askedFor() >= 1, `${os}: listed`);
      const log = await ran();
      assert.equal(log.length, 1, log.join('\n'));
      assert.match(log[0], /^openFPGALoader -b basys3 --index-chain 0 /);
    }
  }
});

test('#9356 every FPGA board Silinx programs has the USB it is chosen by, or a reason not to', async () => {
  const none = [], { BOARDS } = await import('../core/boards.js');
  assert.ok(BOARDS.length > 40);
  for (const b of BOARDS) {
    for (const tool of Object.keys(b.programmer?.tools || {})) if (!several.programmerUsb(prog.resolveOptions({ tool }, {}, b.id), b).length) none.push(`${b.id} ${tool}`);
  }
  // (the CMSIS-DAP, the parallel port; the GateMate's is not programmed from Silinx)
  assert.deepEqual(none.filter(x => !/^gatemate/.test(x)), ['s3-starter xc3sprog', 'colorlight-i5 openFPGALoader']);
});

test('#9356 the MCP\'s program_board and program_prom: refused with two boards, programmed with one', { skip: POSIX_ONLY }, async () => {
  const { TOOLS } = await import('../server/mcp.js');
  const run = (name, args) => TOOLS.find(t => t.name === name).run(args);
  await P.createProject({ name: 'B2', board: 'basys2' });
  await P.updateProject('B2', pj => { pj.top = 'top'; });
  await fs.mkdir(path.join(P.projectDir('B2'), 'build'), { recursive: true });
  for (const f of ['top.bit', 'top_prom.bit']) await fs.writeFile(path.join(P.projectDir('B2'), 'build', f), makeBit());
  await connect([adept('D1'), adept('D2')]);
  await djtgEnum(['Basys2', 'D1'], ['Basys2', 'D2']);
  const two = await run('program_board', { project: 'B2' });
  assert.equal(two.isError, true);
  assert.equal(two.text.split('\n')[0], `Programming failed: ${refusal('djtgcfg', adept('D1'), adept('D2'))}`);
  const prom = await run('program_prom', { project: 'B2', op: 'erase' });
  assert.equal(prom.isError, true);
  assert.match(prom.text, /and adepttool would use the first one it finds: connect only the board to use/);
  assert.deepEqual(await ran(), []);
  await connect([adept('D1')]);
  const one = await run('program_board', { project: 'B2' });
  assert.equal(one.isError, false, one.text);
  assert.deepEqual(one.data.warnings, []);
  assert.match((await ran()).join(), /^djtgcfg prog -d Basys2 -i 0 -f /);
});

test('#9356 its refusals in Portuguese', async () => {
  const { lateDictionaries, LOCALES } = await import('../web/js/i18n.js');
  await lateDictionaries;
  const { severalFoundRefusal } = await import('../core/bench-program.js');
  const t = x => { for (const [re, to] of LOCALES.pt.patterns) if (re.test(x)) return x.replace(re, to); return null; };
  const ids = [dev('1443', null)], ds = [adept('D1'), adept('D2')], shown = 'USB 1443:0007, serial D1 (Digilent Adept USB Device); USB 1443:0007, serial D2 (Digilent Adept USB Device)';
  assert.equal(t(severalFoundRefusal('djtgcfg', ids, ds)), `estão ligados 2 dispositivos USB do tipo do da placa (${shown}) e o djtgcfg programaria o primeiro que encontrasse: ligue só a placa a programar`);
  assert.equal(t(severalFoundRefusal('adepttool', ids, ds, 'use')), `estão ligados 2 dispositivos USB do tipo do da placa (${shown}) e o adepttool usaria o primeiro que encontrasse: ligue só a placa a usar`);
});
