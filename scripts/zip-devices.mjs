// The device descriptions of the release zip in Brotli (#11182): the zip cannot compress their gzip again, and gzip looks
// back 32 KB only, where they repeat over much longer distances (17.0 MB in gzip, 6.9 MB in Brotli). In the zip alone,
// whose local server and command line read them with Node (packages/silinx-fpga/src/fpga/device-node.js): the repository,
// the site and the npm package keep gzip, the one every browser decompresses (Chrome has no Brotli for a page's script).
// Brotli has no checksum, which gzip has: brotli.json, beside them, holds each file's SHA-256, checked when it is read.
//   brotliDevices(app) -> { files, before, after }: the descriptions written again, their bytes before and after
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { BROTLI_SUMS } from '../packages/silinx-fpga/src/node.js';

const { BROTLI_PARAM_QUALITY, BROTLI_PARAM_LGWIN, BROTLI_PARAM_SIZE_HINT, BROTLI_MAX_WINDOW_BITS } = zlib.constants;

// (the highest, 11, would give 5.8 MB, but take a minute where 9 takes 3 s)
const QUALITY = 9;

/** Writes app's packages/silinx-fpga/devices/<part>.json.gz as <part>.json.br, the same JSON, and their checksums. */
export function brotliDevices(app) {
  const dir = path.join(app, 'packages/silinx-fpga/devices');
  const sums = {};
  let files = 0, before = 0, after = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json.gz'))) {
    const gz = fs.readFileSync(path.join(dir, f)), json = zlib.gunzipSync(gz);
    const br = zlib.brotliCompressSync(json, { params: { [BROTLI_PARAM_QUALITY]: QUALITY, [BROTLI_PARAM_LGWIN]: BROTLI_MAX_WINDOW_BITS, [BROTLI_PARAM_SIZE_HINT]: json.length } });
    if (!zlib.brotliDecompressSync(br).equals(json)) throw new Error(`${f}: its Brotli does not give the same description`);
    const name = f.replace(/\.gz$/, '.br');
    fs.writeFileSync(path.join(dir, name), br);
    sums[name] = crypto.createHash('sha256').update(br).digest('hex');
    fs.rmSync(path.join(dir, f));
    files++; before += gz.length; after += br.length;
  }
  if (files) fs.writeFileSync(path.join(dir, BROTLI_SUMS), JSON.stringify(sums, null, 2) + '\n');
  return { files, before, after };
}
