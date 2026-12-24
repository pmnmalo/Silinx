// The Spartan-3E dies measured but not offered (#10099): their files are in packages/silinx-fpga (bitdb/, devices/), where
// nextpnr's chip database is built from, and in nothing published: not the release zip, not the browser edition's assets
// (the npm package: its package.json's "files"). Which dies: S3E_NOT_OFFERED.
import path from 'node:path';
import { S3E_NOT_OFFERED } from '../packages/silinx-fpga/src/fpga/bitstream.js';

/** Is this file (a path, or its name) a Spartan-3E die's bit database or description, of a die not offered? */
export function notOffered(file) {
  const m = /^(xc3s\d+e)(?:-[\w-]+\.json|[a-z]+\d+-\d\.json\.gz)$/.exec(path.posix.basename(String(file)));
  return !!m && S3E_NOT_OFFERED.includes(m[1]);
}
