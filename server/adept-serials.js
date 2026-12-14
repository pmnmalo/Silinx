// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Digilent Adept boards' own serial numbers on the local server (#8484, the local server's half of #8482): a Basys2's,
// a Nexys2's Adept chip (USB 1443:0007) gives the system's USB listing no serial number, its firmware keeps one in its
// EEPROM, the one Digilent's tools show. Read with adepttool (READ_SERIALS, its Python: its boards in adepttool's order,
// basys2_prog.py's --device N, each its index) when it is installed, else djtgcfg's `enum`; the listing's Adept devices with
// no serial number take them (server/usb-devices.js), so Identify tells them apart and Program picks the stored one
// (core/bench-program.js toolBoard: djtgcfg's `-d SN:<serial>`, adepttool's index). Nothing is written to the boards.
import { capture } from './jobs.js';
import { detectIse, resolveTool } from './toolchain.js';

/** The Python adepttool's virtualenv runs (`python -c`): the boards adepttool lists (its get_devices: their EEPROM's product
 *  name and serial number, read by its control requests only, no interface claimed, nothing written), one JSON line out,
 *  in its order: [{ serial, product }], or { error } (exit 1). */
export const READ_SERIALS = `import json, sys
import usb1
from adepttool.device import get_devices
def text(b):
    if isinstance(b, (bytes, bytearray)):
        b = bytes(b).split(b'\\0', 1)[0].decode('ascii', 'replace')
    return str(b or '').strip()
try:
    with usb1.USBContext() as ctx:
        devs = get_devices(ctx)
        boards = [{'serial': text(getattr(d, 'serial_number', '')), 'product': text(getattr(d, 'product_name', ''))} for d in devs]
        for d in devs:
            try:
                d.close()
            except Exception:
                pass
except Exception as e:
    print(json.dumps({'error': str(e) or type(e).__name__}))
    sys.exit(1)
print(json.dumps(boards))
`;
// (the Adept chip of the Basys2 / Nexys2, the one with no USB serial number: adepttool's get_devices lists only it)
const ADEPT = { vendor: '1443', product: '0007' };

/** djtgcfg's `enum` read: its devices, [{ serial, product }] in its order (its `Serial Number:`, its `Product Name:`). */
export function readDjtgEnum(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (/^\s*Device:/i.test(line)) out.push({ serial: null, product: null });
    const m = /^\s*(Product Name|Serial Number)\s*:\s*(.*?)\s*$/i.exec(line);
    if (m && out.length) out[out.length - 1][/^p/i.test(m[1]) ? 'product' : 'serial'] = m[2] || null;
  }
  return out;
}

/** READ_SERIALS's line read: [{ serial, product, index }] in adepttool's order; [] for an error or no JSON. */
export function readAdeptSerials(text) {
  let j;
  try { j = JSON.parse(String(text).trim().split(/\r?\n/).pop()); } catch { return []; }
  return Array.isArray(j) ? j.map((b, index) => ({ serial: String(b?.serial ?? '').trim() || null, product: String(b?.product ?? '').trim() || null, index })) : [];
}

/** The connected Adept boards as their tools list them: { tool ('adepttool' | 'djtgcfg'), boards }, or null (neither
 *  installed). `cfg`: config.json's. */
export async function adeptBoards(cfg) {
  const { adepttoolEnv, adepttoolPaths } = await import('./programmer.js');   // (loaded only when an Adept board is there)
  const a = adepttoolPaths(cfg);
  if (a.ok) {
    const r = await capture(a.py, ['-c', READ_SERIALS], { cwd: a.src, env: adepttoolEnv(a), timeoutMs: 20000 });
    return { tool: 'adepttool', boards: r.code === 0 ? readAdeptSerials(r.out) : [] };
  }
  const djtg = resolveTool('djtgcfg', cfg, detectIse(cfg));
  if (!djtg) return null;
  const r = await capture(djtg, ['enum'], { timeoutMs: 20000 });
  return { tool: 'djtgcfg', boards: r.code === 0 ? readDjtgEnum(r.out) : [] };
}

/**
 * The listing's `devices` with their Adept boards' serial numbers: each Adept device with none (1443:0007) takes the next
 * serial number the tool lists that no device of the listing has (its index too, adepttool's), in the tool's order; one
 * left over when the tool lists fewer keeps none. `list`: adeptBoards's result. Changed in place, and returned.
 */
export function withAdeptSerials(devices, list) {
  if (!list) return devices;
  const have = new Set(devices.map(d => d.serial).filter(Boolean));
  const free = list.boards.filter(b => b.serial && !have.has(b.serial));
  for (const d of devices.filter(x => !x.serial && x.vendor === ADEPT.vendor && x.product === ADEPT.product)) {
    const b = free.shift();
    if (!b) break;
    d.serial = b.serial;
    if (b.index != null) d.adept = b.index;
  }
  return devices;
}

/** Whether the listing has an Adept device with no serial number (the tools run only then). */
export const adeptsWithoutSerial = devices => devices.some(d => !d.serial && d.vendor === ADEPT.vendor && d.product === ADEPT.product);
