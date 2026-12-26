// Silinx - the device routing graph cache, Node side (the only Node-only part of core/fpga).
//
// The graph of the XC3S250E-CP132 (Basys2-250) ships with Silinx (packages/silinx-fpga/devices/, built from
// ISE's device report; see docs/OPEN-TOOLCHAIN.md). The graph of any other device is built once per
// user from the device report of their own ISE installation, then cached as gzipped JSON:
//
//   xdl -report -pips -all_conns xc3s250ecp132-4 dev-full.xdlrc
//   node bin/... or research/s3e-route/build-device.mjs dev-full.xdlrc
//     -> ~/.silinx/devices/xc3s250ecp132-4.json.gz   (SILINX_CONFIG_DIR overrides ~/.silinx)
//
// The release zip holds the shipped ones in Brotli instead (<part>.json.br, scripts/zip-devices.mjs, #11182): both are read here.
// The browser loads the gzipped file with fetch + DecompressionStream('gzip') + JSON.parse + loadDevice().

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { DeviceBuilder, loadDevice } from './device.js';

/** Folder of the device caches. */
export function devicesDir() {
  return path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'devices');
}

/** Default cache file of a part (e.g. 'xc3s250ecp132-4'). */
export function deviceCachePath(part) { return path.join(devicesDir(), `${part}.json.gz`); }

/** The graphs that ship with Silinx (packages/silinx-fpga/devices/<part>.json.gz; the release zip's .json.br). */
export const SHIPPED_DEVICES_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'devices');
/** The SHA-256 of the release zip's descriptions in Brotli, beside them: { <file>: <hex> } (scripts/zip-devices.mjs). */
export const BROTLI_SUMS = 'brotli.json';
// (the .br first: a new release unpacked over an older one leaves that one's .json.gz beside it)
export function shippedDevicePath(part) {
  const gz = path.join(SHIPPED_DEVICES_DIR, `${part}.json.gz`), br = path.join(SHIPPED_DEVICES_DIR, `${part}.json.br`);
  return fs.existsSync(br) ? br : gz;
}

/**
 * Where the graph of a part is: the user's own cache (built from their ISE) first, then the one
 * shipped with Silinx; null when neither exists. A graph does not depend on the speed grade: a
 * part with another speed (xc3s250ecp132-5) finds the one of any speed of the same device and package.
 */
export function findDeviceGraph(part) {
  const tries = [deviceCachePath(part), shippedDevicePath(part)];
  const base = String(part).replace(/-\d+$/, '');
  for (const dir of [devicesDir(), SHIPPED_DEVICES_DIR]) {
    try {
      const found = fs.readdirSync(dir).filter(f => f.startsWith(`${base}-`));
      for (const ext of ['.json.br', '.json.gz']) tries.push(...found.filter(f => f.endsWith(ext)).map(f => path.join(dir, f)));
    } catch { /* no folder */ }
  }
  return tries.find(f => fs.existsSync(f)) || null;
}

/** Stream-parse a device report file (plain or gzipped: .gz) into the packed graph (the report is
 *  ~200 MB for the XC3S250E, more for larger chips: never read whole). */
export async function packDeviceFile(xdlrcPath) {
  const b = new DeviceBuilder();
  const file = fs.createReadStream(xdlrcPath);
  const input = /\.gz$/i.test(xdlrcPath) ? file.pipe(zlib.createGunzip()) : file;
  const rl = readline.createInterface({ input, crlfDelay: Infinity });
  for await (const l of rl) { b.line(l); if (b.done) { rl.close(); break; } }
  return b.finish();
}

/** Build the cache from a report; returns { path, packed, bytes }. */
export async function buildDeviceCache(xdlrcPath, outPath = null) {
  const packed = await packDeviceFile(xdlrcPath);
  const out = outPath || deviceCachePath(packed.part);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const gz = zlib.gzipSync(JSON.stringify(packed), { level: 9 });
  fs.writeFileSync(out, gz);
  return { path: out, packed, bytes: gz.length };
}

// a Brotli description against its checksum (Brotli has none of its own, as gzip has), when its folder has them
function checkSum(f, bytes) {
  const list = path.join(path.dirname(f), BROTLI_SUMS);
  if (!fs.existsSync(list)) return;
  const want = JSON.parse(fs.readFileSync(list, 'utf8'))[path.basename(f)];
  if (want !== crypto.createHash('sha256').update(bytes).digest('hex')) throw new Error('its SHA-256 is not the one it was released with');
}

/** Load a graph (a part name: findDeviceGraph; or a file path) into a Device. */
export function loadDeviceCache(partOrPath) {
  const isPath = /[\\/]|\.gz$|\.br$|\.json$/.test(partOrPath);
  const f = isPath ? partOrPath : findDeviceGraph(partOrPath);
  if (!f) throw new Error(`no routing graph of ${partOrPath}: build it from your ISE's device report (research/s3e-route/build-device.mjs)`);
  const buf = fs.readFileSync(f);
  try {
    if (/\.br$/i.test(f)) checkSum(f, buf);
    const json = buf[0] === 0x1f && buf[1] === 0x8b ? zlib.gunzipSync(buf) : /\.br$/i.test(f) ? zlib.brotliDecompressSync(buf) : buf;
    return loadDevice(JSON.parse(json.toString('utf8')));
  } catch (e) {
    const own = path.dirname(f) !== SHIPPED_DEVICES_DIR;
    throw new Error(`the device description ${f} is damaged (${e.message}): ${own ? 'delete it, or build it again' : 'install Silinx again'}`, { cause: e });
  }
}
