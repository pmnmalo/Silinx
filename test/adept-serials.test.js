// The Digilent Adept boards' own serial numbers on the local server (#8484, server/adept-serials.js,
// its READ_SERIALS): djtgcfg's enum and READ_SERIALS's line read; the USB listing's Adept devices with no serial
// number (a Basys2's 1443:0007) given them in the tool's order, adepttool's index too, the serial numbers it already has
// left to their own devices, one left over keeping none; adepttool preferred when installed, djtgcfg else, neither: none;
// the script itself on adepttool's stand-in (test/fixtures/adepttool-stub); adepttool's index picking the board
// (core/bench-program.js toolBoard).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { scratchEnv, writeConfig, ROOT } from './server-helpers.js';
import { READ_SERIALS, readDjtgEnum, readAdeptSerials, withAdeptSerials, adeptsWithoutSerial } from '../server/adept-serials.js';
import { toolBoard } from '../core/bench-program.js';

const ADEPTTOOL = path.join(ROOT, 'test/fixtures/adept-serials-stub');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-adept-serials-'); });
after(() => { delete process.env.FAKE_ADEPT_SERIALS; fs.rmSync(tmp, { recursive: true, force: true }); });

// (djtgcfg's enum as Digilent's Adept utilities print it)
const ENUM = `Found 2 device(s)

Device: Basys2
    Device Transport Type: 00010001 (USB)
    Product Name:          Digilent Basys2-250
    User Name:             Basys2
    Serial Number:         10146A2B3C4D

Device: Nexys2
    Device Transport Type: 00010001 (USB)
    Product Name:          Nexys2 - 500
    User Name:             Nexys2
    Serial Number:         10146A2B3C4E
`;
const A = { vendor: '1443', product: '0007', name: 'Digilent Adept USB Device' };

test('#8484 djtgcfg\'s enum and READ_SERIALS\'s line read', () => {
  assert.deepEqual(readDjtgEnum(ENUM), [{ serial: '10146A2B3C4D', product: 'Digilent Basys2-250' }, { serial: '10146A2B3C4E', product: 'Nexys2 - 500' }]);
  assert.deepEqual(readDjtgEnum('Found 1 device(s)\n\nDevice: Nexys2\n    Product Name:   Nexys2 - 500\n'), [{ serial: null, product: 'Nexys2 - 500' }]);
  assert.deepEqual(readDjtgEnum('No devices found'), []);
  assert.deepEqual(readAdeptSerials('[{"serial": "10146A2B3C4D", "product": "Digilent Basys2"}, {"serial": "", "product": ""}]\n'),
    [{ serial: '10146A2B3C4D', product: 'Digilent Basys2', index: 0 }, { serial: null, product: null, index: 1 }]);
  assert.deepEqual(readAdeptSerials('{"error": "LIBUSB_ERROR_ACCESS"}'), []);
  assert.deepEqual(readAdeptSerials('not json'), []);
});

test('#8484 the listing\'s Adept devices with no serial number given the tool\'s, in its order; adepttool\'s index too', () => {
  const list = { tool: 'adepttool', boards: [{ serial: 'S1', product: 'Digilent Basys2', index: 0 }, { serial: 'S2', product: 'Digilent Nexys2', index: 1 }] };
  const ftdi = { vendor: '0403', product: '6010' };
  const ds = [{ ...A }, ftdi, { ...A }];
  assert.equal(adeptsWithoutSerial(ds), true);
  assert.equal(withAdeptSerials(ds, list), ds);
  assert.deepEqual(ds, [{ ...A, serial: 'S1', adept: 0 }, ftdi, { ...A, serial: 'S2', adept: 1 }]);
  assert.equal(adeptsWithoutSerial(ds), false);
  // (a serial number the listing already has is its own device's; one device left over keeps none; djtgcfg's: no index)
  const two = [{ ...A, serial: 'S1' }, { ...A }, { ...A }];
  withAdeptSerials(two, { tool: 'djtgcfg', boards: [{ serial: 'S1' }, { serial: 'S2' }] });
  assert.deepEqual(two, [{ ...A, serial: 'S1' }, { ...A, serial: 'S2' }, { ...A }]);
  // (another Digilent product, a board with no serial number listed, neither tool: untouched)
  const other = [{ vendor: '1443', product: '0010' }, { ...A }];
  withAdeptSerials(other, { tool: 'djtgcfg', boards: [{ serial: null }, { serial: 'S3' }] });
  assert.deepEqual(other, [{ vendor: '1443', product: '0010' }, { ...A, serial: 'S3' }]);
  assert.deepEqual(withAdeptSerials([{ ...A }], null), [{ ...A }]);
  assert.equal(adeptsWithoutSerial([{ vendor: '1443', product: '0010' }, ftdi]), false);
});

test('#8484 adepttool\'s index picks its board; djtgcfg its serial number; adepttool with no index: none', () => {
  assert.deepEqual(toolBoard('adepttool', { ...A, serial: 'S2', adept: 1 }), { device: '1' });
  assert.deepEqual(toolBoard('adepttool', { ...A, serial: 'S1', adept: 0 }), { device: '0' });
  assert.equal(toolBoard('adepttool', { ...A, serial: 'S2' }), null);
  assert.deepEqual(toolBoard('djtgcfg', { ...A, serial: 'S2', adept: 1 }), { device: 'SN:S2' });
});

test('#8484 listUsbDevices: adepttool\'s serial numbers when it is installed, djtgcfg\'s else, none with neither', { skip: process.platform === 'win32' }, async () => {
  const { listUsbDevices } = await import('../server/usb-devices.js');
  const usb = path.join(ROOT, 'test/fixtures/usb-devices-stub/usb-devices');
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'usb-devices.json'), JSON.stringify([A, A]));
  const djtg = path.join(tmp, 'djtgcfg');
  fs.writeFileSync(djtg, `#!/bin/sh\n[ "$1" = enum ] && cat <<'X'\n${ENUM}X\n`, { mode: 0o755 });
  const none = path.join(tmp, 'no-adepttool');
  process.env.FAKE_ADEPT_SERIALS = JSON.stringify([{ serial: 'AT1', product: 'Digilent Basys2' }, { serial: 'AT2', product: 'Digilent Basys2' }]);
  const cfg = paths => ({ mode: 'silinx', paths: { 'usb-devices': usb, 'arduino-cli': path.join(tmp, 'none'), ...paths } });
  assert.deepEqual((await listUsbDevices(cfg({ adepttool: ADEPTTOOL, djtgcfg: djtg }))).map(d => [d.serial, d.adept]), [['AT1', 0], ['AT2', 1]]);
  assert.deepEqual((await listUsbDevices(cfg({ adepttool: none, djtgcfg: djtg }))).map(d => [d.serial, d.adept]), [['10146A2B3C4D', undefined], ['10146A2B3C4E', undefined]]);
  assert.deepEqual((await listUsbDevices(cfg({ adepttool: none, djtgcfg: path.join(tmp, 'none') }))).map(d => d.serial), [undefined, undefined]);
  // (its boards with serial numbers: no tool run)
  fs.writeFileSync(path.join(process.env.SILINX_CONFIG_DIR, 'usb-devices.json'), JSON.stringify([{ ...A, serial: 'D1' }]));
  process.env.FAKE_PROG_LOG = path.join(tmp, 'p.log');
  await listUsbDevices(cfg({ adepttool: ADEPTTOOL }));
  assert.equal(fs.existsSync(process.env.FAKE_PROG_LOG), false, 'nothing run');
  delete process.env.FAKE_PROG_LOG;
  await writeConfig({ mode: 'silinx' });
});

// (READ_SERIALS on adepttool's stand-in: its two boards, their EEPROMs' serial numbers, NUL-padded bytes)
const PY = ['python3', 'python'].map(c => spawnSync(c, ['-c', 'import sys; print(sys.executable if sys.version_info[0] == 3 else "")'], { encoding: 'utf8' }).stdout?.trim()).find(Boolean) || '';
test('#8484 READ_SERIALS on adepttool\'s stand-in: each board\'s serial number and product, in its order', { skip: !PY && 'no Python 3' }, () => {
  const r = spawnSync(PY, ['-c', READ_SERIALS], { encoding: 'utf8',
    env: { ...process.env, PYTHONPATH: path.join(ROOT, 'test/fixtures/adepttool-stub'), SILINX_ILA_STUB: JSON.stringify({ boards: 2 }) } });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(readAdeptSerials(r.stdout), [{ serial: '10146A2B3C4D', product: 'Digilent Basys2', index: 0 }, { serial: '10146A2B3C4E', product: 'Digilent Basys2', index: 1 }]);
  const none = spawnSync(PY, ['-c', READ_SERIALS], { encoding: 'utf8',
    env: { ...process.env, PYTHONPATH: path.join(ROOT, 'test/fixtures/adepttool-stub'), SILINX_ILA_STUB: JSON.stringify({ boards: 0 }) } });
  assert.equal(none.stdout.trim(), '[]');
});
