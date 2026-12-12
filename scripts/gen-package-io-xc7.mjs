#!/usr/bin/env node
// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Writes core/package-io-xc7.js, core/package-io-virtex.js, core/package-io-s3.js and core/package-balls.js (#8057,
// #8212): the user I/O pins of every 7-series, Zynq-7000, Virtex-4, -5, -6 and Spartan-3, -3E, -3A, -3AN and -3A DSP
// package Silinx offers (core/devices.js PARTS: the Artix-7's, Spartan-7's, Kintex-7's, Zynq's, Virtex's and
// Spartan-3's), and the balls each
// package has, read from Xilinx's package files (one text file per part and package, public on xilinx.com: each ball, its
// name, its bank, its I/O type), so that New Project gives every port of an example a free pin on a bare chip of a
// package Silinx ships no bit database of, and the chip part draws the package's own balls (#8123: the CPG236 a 19 by 19
// grid, rows A–W, depopulated, not 16 by 16). A pin is a user I/O when its name starts with IO_ and its I/O type is HR or
// HP (a bank of the programmable logic's: a Zynq's PS_MIO pins are its processor's, not the FPGA's); a clock's when its
// name says MRCC or SRCC (clock-capable: its MRCC P pins first, an example's clock placed there). Each list in the pins'
// natural order. A Virtex's package file is older (#8212: each ball, its bank and its name; a Virtex-4's with its pad's and
// slice's places first): a pin is a user I/O when its name starts with IO_, a global clock's when its name says GC (its P
// pins first). A Spartan-3's (#8212) is a table of Xilinx's pinout zips (s3_pin.zip, s3e_pin.zip, s3a_pin.zip,
// s3adsp_pin.zip: one comma-separated table per package, a column of names per part, the Spartan-3's and -3E's; per part
// and package, the -3A's and -3A DSP's), which xilinx.com no longer serves: the Web Archive's copies of its links (S3),
// each checked by its SHA-256 as a package file is. A pin is a user I/O when its name starts with IO, an input-only one
// when with IP (the datasheet's user I/O both); a global clock's when its name says GCLK (its P pins first). A -3AN's
// pins are its -3A's (the same die, its package Pb-free: FTG256 the FT256's), a Spartan-3L's its Spartan-3's, the
// XC3S500E VQ100's the XC3S250E's (the 3E's tables, of 2007, have no column of it; its footprint the same, its
// Papilio One's pins among them). Each file is checked against its SHA-256 (FILES, S3) before it is read.
//
//   node scripts/gen-package-io-xc7.mjs [folder]      (folder: the package files already downloaded, <part><package>.txt;
//                                                     a Virtex-5's taken out of v5all.zip, <part><package>_asciipintable.txt;
//                                                     the Spartan-3's zips, s3_pin.zip…)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { PARTS } from '../core/devices.js';
import { readZip } from '../core/zip.js';
import { bgaRow, countGrid, packageForm } from '../core/circuit-parts.js';

const ROOT = path.join(import.meta.dirname, '..');
const URL = 'https://www.xilinx.com/support/packagefiles/';
const DIRS = { artix7: 'a7packages', spartan7: 's7packages', kintex7: 'k7packages', zynq: 'z7packages' };
// a Virtex's package file by its part and package (its name without xc): its folder's, a Virtex-5's in v5all.zip's zips
const VIRTEX = {
  virtex4: (n) => `v4packages/${n}.txt`,
  virtex5: (n) => `v5packages/v5all.zip#${n}_asciipintable.txt`,
  virtex6: (n) => `v6packages/${n}pkg.txt`,
};
// the Spartan-3's pinout zips (#8212): each one's Web Archive copy (its time and xilinx.com's link), its SHA-256 and
// its tables' place by part and package (a -3AN, its package Pb-free, the -3A's table)
const S3_ARCHIVE = 'https://web.archive.org/web/';
const S3 = {
  spartan3: { file: 's3_pin.zip', at: '20220121103953id_/http://www.xilinx.com/support/documentation/data_sheets/s3_pin.zip',
    sha256: '33403a62e9d350b729a91b278e3aba65eee4d8eeccc9c29141d8597ddd14c4f8', table: (part, pkg) => `tables/${pkg}_table.csv` },
  spartan3e: { file: 's3e_pin.zip', at: '20220121103149id_/http://www.xilinx.com/support/documentation/data_sheets/s3e_pin.zip',
    sha256: 'f0da60e13d8572caeeaf9361492d57698426113d8aae18fe0f1064d95b404477', table: (part, pkg) => `tables/${pkg}_pinout.csv` },
  spartan3a: { file: 's3a_pin.zip', at: '20220119214025id_/http://www.xilinx.com/support/documentation/data_sheets/s3a_pin.zip',
    sha256: '0bb0e30151a269703f62d08f4c7fbb00b587a5c7262949cedab7b2a57fe02aee', table: (part, pkg) => `tables/${part.toUpperCase()}${pkg.toUpperCase().replace(/^(..)G/, '$1')}.csv` },
  spartan3adsp: { file: 's3adsp_pin.zip', at: '20220122165637id_/https://www.xilinx.com/support/documentation/data_sheets/s3adsp_pin.zip',
    sha256: '658ac368529eccbeb3d17a88971b906b685aab80c9a984908e29a5b2e1c3a609', table: (part, pkg) => `tables/${part.toUpperCase()}${pkg.toUpperCase()}.csv` },
};
// a part read as another's (its table's column): a -3AN as its -3A, a Spartan-3L as its Spartan-3, the XC3S500E VQ100 as
// the XC3S250E's
const s3As = (part, pkg) => (part === 'xc3s500e' && pkg === 'vq100' ? 'xc3s250e' : part.replace(/^(xc3s\d+a)n$/, '$1').replace(/^(xc3s\d+)l$/, '$1'));

/** Xilinx's package files: each one's SHA-256 (2026-12-12), their place said (scripts/check-pins.mjs). */
export const PINNED = [{ kind: 'reported', name: 'Xilinx\'s 7-series and Zynq-7000 package files (core/package-io-xc7.js)', current: 'a7/s7/k7/z7packages (2026-12-12)',
  note: `${URL}{a7,s7,k7,z7}packages/<part><package>pkg.txt, each checked by its SHA-256 (scripts/gen-package-io-xc7.mjs FILES); a new package: node scripts/gen-package-io-xc7.mjs` },
{ kind: 'reported', name: 'Xilinx\'s Spartan-3 pinout zips, the Web Archive\'s copies (core/package-io-s3.js)', current: 's3/s3e/s3a/s3adsp_pin.zip (Web Archive, 2022-01)',
  note: 'web.archive.org/web/<time>id_/…/data_sheets/{s3,s3e,s3a,s3adsp}_pin.zip, each checked by its SHA-256 (scripts/gen-package-io-xc7.mjs S3); Spartan-3 is in its last version, its pinouts do not change' },
{ kind: 'reported', name: 'Xilinx\'s Virtex-4, -5 and -6 package files (core/package-io-virtex.js)', current: 'v4/v5/v6packages (2026-12-12)',
  note: `${URL}v4packages/<part><package>.txt, v5packages/v5all.zip, v6packages/<part><package>pkg.txt (<part> without xc), each checked by its SHA-256 (scripts/gen-package-io-xc7.mjs FILES); a new package: node scripts/gen-package-io-xc7.mjs` }];
// each package file's SHA-256, by <part><package>
const FILES = {
  xc7a100tcsg324: 'ee3a8ab8660fbc5faa779283346e98fd01310d0c24ca879851c392672bfd0b72',
  xc7a100tfgg484: 'b7036db5975987b1e11754079ede2f9b0a51cadb9dcaaf510d73ea7db4760f86',
  xc7a100tfgg676: 'eb5b25dbb10592bd6313501458f8b0f0e2867297130f9ab6f0431aa2a4796f6a',
  xc7a100tftg256: 'c505b0863da312ea46043aa58591ae5d581ea07c27bf06c0896c9de6ce25bce1',
  xc7a15tcpg236: 'f52386b6553346e6028eb73a42853452cf3e37bae12212fac75bca37f8f4dee9',
  xc7a15tcsg324: '2de5a586c4470f5e048dfe371f33e3f5e3c3490037c7d0d1541a76918752fdab',
  xc7a15tfgg484: '5daa965c286b84e4476092b91abaa5fe98b65f60648c52d2ec5ee8fe1f3aab2a',
  xc7a15tftg256: 'd4b72802f5ad7506fcd625f1e4bba780997a04f9aba8e05f295cfb0787ef5f60',
  xc7a200tfbg484: '3b6f5c5f33b0f57322c2a80f97e2fd47f5301a435545b8e6de453989cbe84c7e',
  xc7a200tfbg676: '0f7597595a2d295ce1966fa3d204135d0ec5ad5a8690cec7e6394ff92d0c8f32',
  xc7a200tffg1156: 'cad866f65e2705a7371443d9d340835de860fd49c0f83de719b44a4f217e6e83',
  xc7a200tsbg484: '2ab0c7887838b6c6f79f78e02cfdeb517207330240bf6ee0cbe9fa30ee2000a0',
  xc7a35tcpg236: '0411b6f086f93d471bb4456a18ed4447a1c89515a60ad9cf74801945659c9f98',
  xc7a35tcsg324: '547d150450dcabed4f46c4be8fb479e8c583acf4b59c9dec1cd378b0d33f328b',
  xc7k160tfbg484: 'f33cdf6c76a2d73aac59b39fd708a0736416b9874f5435303a8a41faa7c1dea2',
  xc7k160tfbg676: '9d749e1a2c49409a57b75a9dd2ec25bc1c65d6a884b00c0435f9a77f66f00aeb',
  xc7k160tffg676: '4d806ea876d39792d2f9bb088978c85c071378033150ec0c90f64d3ca97449f2',
  xc7k70tfbg484: '5358bbcbbd1b5a62dc07374075a279d0a90d23698b5330444c22a7a43fa61fac',
  xc7k70tfbg676: '27da20c1451a414cd927c8df6b84d69309ec9eb8e048ba4a36e058e2b7ea8da4',
  xc7s100fgga484: '36a05c0b03bb2ce371fc62b09906296f0c40a82631c85515fad9bf2b9504f510',
  xc7s100fgga676: 'ae357f0c8616f5584ac49ce28132553e3f96c67820c176a8c0afb43074d9238b',
  xc7s15cpga196: 'c6cbad5a1d5bf38b5f49f46ee58b7c73149a6e6b1acb790e087aa69ed3133b6d',
  xc7s15csga225: '253cc3b78c54b7a5ebde1d8cad430cafde6eb40f42f6813e0117a1b387d455cb',
  xc7s15ftgb196: '154beea76bfdee4bb5aeb4887351de62060fdd7f30f718abf5af6068fd7f01ba',
  xc7s25csga225: 'ca5abdbf3c66f84e2972fe2a35f7a9e92fca0b08037bd27ef384686d1e74a919',
  xc7s25csga324: 'eb69072d77d8086fb5b9dbb23b683651cef97387d266898efd85fe6ae8b0fd08',
  xc7s25ftgb196: '2824004602325212c5dfd0b594e8fc3e30bb9ee47592609131bbf5ae36a98cf6',
  xc7s50csga324: 'ed69a1b859a04209af64ca852b50565e7ba352ef3d1a95e13eed2d47d53d6e52',
  xc7s50fgga484: '9d4f50e55b9548a97bcfe8789a29bc32604141a30aedc5067e7a403f07f181ff',
  xc7s50ftgb196: 'f24c18c61cbccddfd8645d09337d5288d95422d4472b7aa710b282d8238210ae',
  xc7s6cpga196: 'b36cc2d87d4dc13b3818a061ccfc4cfd06a533fb112932a5fa532c914d95c853',
  xc7s6csga225: '109158ad0e429c770efdb70dcc63767720e0707bc7803fb511ff98292ed7a419',
  xc7s6ftgb196: 'bc5af60f230f0feafba00d454d67e0bdbaa75522cc0bb238c1cb153a36d9e174',
  xc7s75fgga484: '7fb2a597fb2c0b03ba9e96c54c02235652daf409046de73d551fa1671db04258',
  xc7s75fgga676: '4453349a5669cdec35bc1a57b899153a798330cb6610b9e8bebb051945254aec',
  xc7z007sclg225: '7215b2927bfdc9b6f3d5c3da7c82da56d283ee59c78e6ebddf26b9e94adeaebd',
  xc7z007sclg400: 'fb2eb35be72a29a6fa28796916ca87f17f516efef4d878a08ccb8277b3a1dbb2',
  xc7z010clg225: 'c1583efbe95d26a800bb122f21decd1dc4af759c9685db559a7fa6c62d7914fe',
  xc7z010clg400: 'c40e04844e7144e0318a7fa8904f028c9699ffc153ca6f3170d04f025012cf68',
  xc7z012sclg485: 'dbc8f3631c18324304e0acddb47a1dcd1d7c1130c56236e2979c708642386859',
  xc7z014sclg400: 'f51a3c05caa121a515fee4a087fac4916ba6402b52fac9dd12cd7d65e1753de9',
  xc7z014sclg484: '9e46cfd42470a83d2af15e8579354f35b84899d140e0f5cc538de52ad74f0bf5',
  xc7z015clg485: '254d5d67a54583d0316a08930cc62daf6e6cfd8be219add1a5aacf08f7c758ac',
  xc7z020clg400: '1bb5ed0955b2a11d3f13f194b4598eabccfe6d4caecb8f5d0a20f39c6024d446',
  xc7z020clg484: '96b5298e018e4338b43e623c86ef0f7b3483c390821b1e92d7c92028a37097a1',
  xc7z030fbg484: '8dc0096002e6e21b6e2f6ab864cf21c9c48616bf4656b9ed7aa27068551556fa',
  xc7z030fbg676: 'dbe80e7ab6fdd2e73f86aaf0a7d94cd1691f38df53850b1df9bad1ab3d265615',
  xc7z030ffg676: '09ddd24e04aa0e04aa1fccaf370c4e1cbc0e02b4419d38dbf58750ff6e6eff96',
  xc7z030sbg485: '49868fbff0817c2fae4d71e4573b0259ea207797b18ce2cc70fcdae94a37ce61',
  // (#8212: Virtex-4's, -5's, -6's; the XC4VLX15 FF676 has none)
  xc4vlx15sf363: 'ea5c40cbfd6e8e35ba830c1fa6586ca3ad2953652bf8ed4302b1ab2af3dcd191',
  xc4vlx15ff668: '301e1e5b9a975f9b60205d6ed50dfc1ad3cd2ffebe97653134507ff44e5c3237',
  xc4vlx25sf363: 'a99cd9509972fc4fc9f3e4f675b9b4ef1c8c61bb71cc5939896d48d49fca71bd',
  xc4vlx25ff668: '11b6d68bc228ebb0c581719713a63b4120458ca4762cb684850c1e4467421e9a',
  xc4vsx25ff668: '747cb87045d212c9f044f7489cf703583707f2aa490ac7a48360c93be15642e1',
  xc4vfx12sf363: 'e2ee3787bd63923c41d71a41d27cbd0b849ff4224ff06cd48d2ab9655271f1e8',
  xc4vfx12ff668: '88b1098af55ee73d369d7fe6a28a8c79d9c1e86798c9f44188c805f5da10f39b',
  xc5vlx30ff324: '116be6edf5631b50f362b494dcdb33ea1c0652f8616708a9f521e02e898d190c',
  xc5vlx30ff676: '86f823d451790e84cc69f4ce0be1f14aa70d8fa190f6cf19f0b8eda8748c7d72',
  xc5vlx50ff324: 'be35493855a032c99d87eabcb5745af949dfc8f01245dc799fa188ef6b0db22e',
  xc5vlx50ff676: '742a640cb270c688de17eb8b59d9dc11662a2b4a2453e460b00c8b23b7acdba8',
  xc5vlx50ff1153: 'a5440f92f97d527af6e033e61159fbbbfa6e81183e1cf4ad0778307499cd2e65',
  xc5vlx20tff323: '653437b21502ccd3b2101b141b9e2d023101dd287b8b0b67c025f9d4179d5ef8',
  xc5vlx30tff323: '9313944d205ca87f3f9580699fc3e16e4a70fc9abfb34b531590692ce394836b',
  xc5vlx30tff665: 'a5cc7b4bc229cf02eaf8fa10b132aa054ee0cd610d6545ab42b2de15b8375323',
  xc5vlx50tff665: '684b8ca5491f67403767eab20d2a805fd14590a845e0394b18749a784868ea8d',
  xc5vlx50tff1136: 'dc8cbaa42698d3255e5c2459a4c98bb52ed0361c83f866348fac31e643ddf5f3',
  xc5vfx30tff665: 'ebe1e2264e534b4755cf32d552a622946837a997cd85be4e8f582802f3db8fb9',
  xc6vlx75tff484: '8cb7bfe3c1c1a7e6cbce59f7e360e92495c280ea298d94ea2f5eb69f261d80c9',
  xc6vlx75tff784: '6d08fbdd16a96b95d6f80be9a07fd8357f21dbf90b3787c6bbf4c3a39895f447',
};

// a pin's natural order: its letters, then its number
const key = (p) => { const m = /^([A-Z]*)(\d+)$/.exec(p); return m ? [m[1].length, m[1], Number(m[2])] : [9, p, 0]; };
const natural = (a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) || x[2] - y[2]; };

/** A package file's text read: { balls: [ball] (every one, its power's and ground's too), io: [pin], clock: [pin]
 *  (clock-capable: MRCC before SRCC, P before N) }, each in natural order. */
export function readPackageFile(text) {
  const rows = String(text).split('\n').map((l) => l.trim().split(/\s+/)).filter((r) => r.length >= 7 && /^[A-Z]+\d+$/.test(r[0]));
  const io = rows.filter((r) => /^IO_/.test(r[1]) && /^(HR|HP)$/.test(r[6]));
  const rank = (r) => (/_MRCC_/.test(r[1]) ? 0 : 2) + (/^IO_L\d+P_/.test(r[1]) ? 0 : 1);
  const clock = io.filter((r) => /_[MS]RCC_/.test(r[1])).sort((a, b) => rank(a) - rank(b) || natural(a[0], b[0]));
  return { balls: [...new Set(rows.map((r) => r[0]))].sort(natural), io: io.map((r) => r[0]).sort(natural), clock: clock.map((r) => r[0]) };
}

/** A Virtex's package file's text read (#8212): as readPackageFile's, its rows each a ball, its bank and its name (a
 *  Virtex-4's: its pad's, its slice's and its IOB's places first; a ball with no pad: NOPAD/UNCONNECTED), its clocks its
 *  global clocks' (GC, its P pins first). */
export function readVirtexFile(text) {
  const ball = /^[A-Z]+\d+$/, rows = [];
  for (const r of String(text).split('\n').map((l) => l.trim().split(/\s+/))) {
    if (r.length === 6 && ball.test(r[3])) rows.push([r[3], r[5]]);
    else if (r.length >= 2 && r.length <= 3 && ball.test(r[0])) rows.push([r[0], r[r.length - 1]]);
  }
  const io = rows.filter((r) => /^IO_/.test(r[1]));
  const p = (r) => (/^IO_L\d+P_/.test(r[1]) ? 0 : 1);
  const clock = io.filter((r) => /_GC_/.test(r[1])).sort((a, b) => p(a) - p(b) || natural(a[0], b[0]));
  return { balls: [...new Set(rows.map((r) => r[0]))].sort(natural), io: io.map((r) => r[0]).sort(natural), clock: clock.map((r) => r[0]) };
}

/** A comma-separated line's cells, each trimmed (a quoted one's commas its own: a Spartan-3 table's "0,1"). */
export const csvCells = (line) => {
  const out = [];
  let cur = '', quoted = false;
  for (const c of String(line)) {
    if (c === '"') quoted = !quoted;
    else if (c === ',' && !quoted) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  return [...out, cur.trim()];
};

/** A Spartan-3 pinout table's text read for its part `part` (#8212): its pins' column (PIN_NUMBER, PIN), its part's
 *  column of names (XC3S200, XC3S250E_PIN, XC3S700AFG484: the 3E's tables name an E part without its E at times,
 *  XC3S1200_PIN), its pins by their names: { balls, io: [pin] (IO…), input: [pin] (IP…, input only), clock: [pin] (GCLK,
 *  its P pins first) }, each in natural order, or null (no column of its part). */
export function readS3Table(text, part) {
  const rows = String(text).split(/\r?\n/).map(csvCells), h = rows[0], P = part.toUpperCase();
  const pin = h.findIndex((x) => x === 'PIN_NUMBER' || x === 'PIN'), name = (x) => x.replace(/_PIN$/, '');
  const its = (x) => [P, P.replace(/E$/, '')].some((p) => name(x) === p || (name(x).startsWith(p) && /^[A-Z]{2}\d+$/.test(name(x).slice(p.length))));
  const c = h.findIndex((x, i) => i !== pin && !/_TYPE$/.test(x) && its(x));
  if (pin < 0 || c < 0) return null;
  const pins = rows.slice(1).filter((r) => /^[A-Z]+\d+$/.test(r[pin] ?? '')).map((r) => [r[pin], r[c] ?? '']);
  const io = pins.filter(([, n]) => /^IO(_|\/|$)/.test(n)), input = pins.filter(([, n]) => /^IP(_|\/|$)/.test(n));
  const p = ([, n]) => (/_L\d+P_/.test(n) ? 0 : 1);
  const clock = [...io, ...input].filter(([, n]) => /GCLK\d+/.test(n)).sort((a, b) => p(a) - p(b) || natural(a[0], b[0]));
  const sorted = (l) => l.map((x) => x[0]).sort(natural);
  return { balls: [...new Set(pins.map((x) => x[0]))].sort(natural), io: sorted(io), input: sorted(input), clock: clock.map((x) => x[0]) };
}

/** A package file's bytes, downloaded from Xilinx (`where`: its place under URL; a file in a zip, zip#file, in its zips
 *  too). */
async function download(where) {
  const [at, inner] = where.split('#'), bytes = new Uint8Array(await (await fetch(`${URL}${at}`)).arrayBuffer());
  if (!inner) return Buffer.from(bytes);
  const codec = { inflate: (d) => zlib.inflateRawSync(d) };
  for (const e of await readZip(bytes, codec)) {
    if (e.path.endsWith(inner)) return Buffer.from(e.data);
    if (e.path.endsWith('.zip')) for (const f of await readZip(e.data, codec)) if (f.path.endsWith(inner)) return Buffer.from(f.data);
  }
  throw new Error(`${where}: not found`);
}

/** A package's balls as a grid: { grid (its columns' count, its side), rows (its rows' count, when not its side: an
 *  iCE40's UWG30, 6 by 5, #8159), absent: [ball] (the places of its grid with no ball) }, its rows JEDEC's
 *  (core/circuit-parts.js bgaRow); an Error when they are not. */
export function ballGrid(balls) {
  const row = (b) => { const l = /^[A-Z]+/.exec(b)[0]; for (let i = 0; i < 400; i++) if (bgaRow(i) === l) return i; throw new Error(`${b}: no JEDEC row ${l}`); };
  const n = Math.max(...balls.map((b) => Number(/\d+$/.exec(b)[0]))), rows = Math.max(...balls.map(row)) + 1, have = new Set(balls), absent = [];
  for (let r = 0; r < rows; r++) for (let k = 1; k <= n; k++) if (!have.delete(`${bgaRow(r)}${k}`)) absent.push(`${bgaRow(r)}${k}`);
  return { grid: n, ...(rows !== n ? { rows } : {}), absent };
}

/** A grid's places with no ball as a short text (#8153): each row's columns together, its runs as ranges (A1,6,12 G1-26),
 *  space-separated; core/circuit-parts.js reads it as it reads one place by one (A1 B5). */
export function absentText(absent) {
  const rows = new Map();
  for (const b of absent) { const [, r, c] = /^([A-Z]+)(\d+)$/.exec(b); rows.set(r, [...(rows.get(r) ?? []), Number(c)]); }
  return [...rows].map(([r, cs]) => {
    const out = [];
    for (let i = 0, j; i < cs.length; i = j + 1) {
      for (j = i; cs[j + 1] === cs[j] + 1; j++);
      out.push(j > i + 1 ? `${cs[i]}-${cs[j]}` : cs.slice(i, j + 1).join(','));
    }
    return r + out.join(',');
  }).join(' ');
}

/** A generated module's table of balls (#8153): the packages with the same balls together, `<part>-<package>` space-separated,
 *  their grid once, its places with no ball as absentText writes them; the module's code makes it a map by
 *  <part>-<package>. `balls`: { <part>-<package>: { grid, rows?, absent: [ball], pads? } }. A package its chip part draws
 *  right by its balls' count (core/circuit-parts.js countGrid: a full grid, its corners or its centre empty) left out, its
 *  text kept short at start-up (#8159). */
export function ballsTable(balls) {
  const groups = new Map();
  for (const [k, v] of Object.entries(balls)) {
    const pkg = k.slice(k.lastIndexOf('-') + 1), c = countGrid(pkg);
    if (!v.pads && c && c.grid === v.grid && !v.rows && c.absent.join(' ') === v.absent.join(' ')) continue;
    const g = v.pads ? `{ pads: '${v.pads.join(' ')}' }` : `{ grid: ${v.grid}, ${v.rows ? `rows: ${v.rows}, ` : ''}absent: '${absentText(v.absent)}' }`;
    groups.set(g, [...(groups.get(g) ?? []), k]);
  }
  return `Object.fromEntries([\n${[...groups].map(([g, ks]) => `  ['${ks.join(' ')}', ${g}],`).join('\n')}\n].flatMap(([ks, balls]) => ks.split(' ').map((k) => [k, balls])))`;
}

if (process.argv[1] === import.meta.filename) {
  const dir = process.argv[2] ?? null, io = {}, virtex = {}, s3 = {}, balls = {};
  for (const part of PARTS.filter((x) => DIRS[x.family] || VIRTEX[x.family])) {
    for (const pkg of Object.keys(part.packages ?? {})) {
      const name = `${part.part}${pkg}`, v = VIRTEX[part.family];
      if (v && !FILES[name]) continue;
      const bytes = dir ? fs.readFileSync(path.join(dir, `${name}.txt`)) : await download(v ? v(name.replace(/^xc/, '')) : `${DIRS[part.family]}/${name}pkg.txt`);
      const sha = crypto.createHash('sha256').update(bytes).digest('hex');
      if (sha !== FILES[name]) throw new Error(`${name}: SHA-256 ${sha}, not ${FILES[name] ?? 'declared'} (FILES)`);
      const r = (v ? readVirtexFile : readPackageFile)(bytes.toString('utf8'));
      if (r.io.length !== part.packages[pkg].userIo) throw new Error(`${name}: ${r.io.length} I/O pins read, its datasheet's ${part.packages[pkg].userIo}`);
      (v ? virtex : io)[`${part.part}-${pkg}`] = r;
      balls[`${part.part}-${pkg}`] = ballGrid(r.balls);
    }
  }
  // (the Spartan-3's: its zips, each checked by its SHA-256, read once)
  const codec = { inflate: (d) => zlib.inflateRawSync(d) }, zips = new Map();
  for (const part of PARTS.filter((x) => S3[x.family])) {
    const z = S3[part.family];
    if (!zips.has(z.file)) {
      const bytes = dir ? fs.readFileSync(path.join(dir, z.file)) : Buffer.from(await (await fetch(`${S3_ARCHIVE}${z.at}`)).arrayBuffer());
      const sha = crypto.createHash('sha256').update(bytes).digest('hex');
      if (sha !== z.sha256) throw new Error(`${z.file}: SHA-256 ${sha}, not ${z.sha256} (S3)`);
      zips.set(z.file, await readZip(new Uint8Array(bytes), codec));
    }
    for (const pkg of Object.keys(part.packages ?? {})) {
      const as = s3As(part.part, pkg), t = z.table(as, pkg), e = zips.get(z.file).find((x) => x.path.endsWith(t));
      const r = e && readS3Table(Buffer.from(e.data).toString('latin1'), as);
      if (!r) throw new Error(`${part.part} ${pkg}: no column of ${as} in ${z.file}'s ${t}`);
      if (r.io.length + r.input.length !== part.packages[pkg].userIo) throw new Error(`${part.part} ${pkg}: ${r.io.length} + ${r.input.length} I/O pins read, its datasheet's ${part.packages[pkg].userIo}`);
      s3[`${part.part}-${pkg}`] = r;
      if (packageForm(pkg)?.form === 'bga') balls[`${part.part}-${pkg}`] = ballGrid(r.balls);
    }
  }
  // (the generated modules' exports, written so that this script seems to export nothing more itself)
  const EXPORT = (n) => ['export', `const ${n}`].join(' ');
  const table = (t) => Object.entries(t).map(([k, v]) => `  '${k}': {\n    io: '${v.io.join(' ')}',\n    clock: '${v.clock.join(' ')}',\n  },`).join('\n');
  fs.writeFileSync(path.join(ROOT, 'core/package-io-xc7.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-io-xc7.mjs from Xilinx's 7-series and Zynq-7000 package files (#8057): do not edit. The
// user I/O pins of each such package Silinx offers, by <part>-<package>: \`io\` its inputs and outputs (its banks' HR and
// HP pins), in the pins' natural order, \`clock\` its clock-capable pins' (MRCC, then SRCC; P pins first); space-separated.
// Read by core/package-pins.js.
${EXPORT('PACKAGE_IO_XC7')} = {
${table(io)}
};
`);
  fs.writeFileSync(path.join(ROOT, 'core/package-io-virtex.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-io-xc7.mjs from Xilinx's Virtex-4, -5 and -6 package files (#8212): do not edit. The
// user I/O pins of each such package Silinx offers, by <part>-<package>: \`io\` its inputs and outputs (its IO_ pins), in
// the pins' natural order, \`clock\` its global clocks' (GC), their P pins first; space-separated. Read by
// core/package-pins.js.
${EXPORT('PACKAGE_IO_VIRTEX')} = {
${table(virtex)}
};
`);
  fs.writeFileSync(path.join(ROOT, 'core/package-io-s3.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-io-xc7.mjs from Xilinx's Spartan-3, -3E, -3A and -3A DSP pinout tables (#8212): do not
// edit. The user I/O pins of each such package Silinx offers (a -3AN's its -3A's), by <part>-<package>: \`io\` its inputs
// and outputs (its IO pins), \`input\` its input-only pins (IP), in the pins' natural order, \`clock\` its global clocks'
// (GCLK), their P pins first; space-separated. Read by core/package-pins.js.
${EXPORT('PACKAGE_IO_S3')} = {
${Object.entries(s3).map(([k, v]) => `  '${k}': {\n    io: '${v.io.join(' ')}',\n    input: '${v.input.join(' ')}',\n    clock: '${v.clock.join(' ')}',\n  },`).join('\n')}
};
`);
  fs.writeFileSync(path.join(ROOT, 'core/package-balls.js'), `// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// GENERATED by scripts/gen-package-io-xc7.mjs from Xilinx's package files (#8123, #8212): do not edit. The balls of each BGA
// package whose balls Silinx knows, by <part>-<package>: \`grid\` its side (its rows JEDEC's, A…, no I, O, Q, S, X, Z; its
// columns 1…), \`absent\` the places of its grid with no ball, by row, space-separated (a row's columns together, its runs
// as ranges: D4-16 G4-6,14-16); the packages with the same balls listed together, those its chip part draws right by their
// count (a full grid, its corners empty) left out, #8159. Read by core/circuit-parts.js chipPart.
${EXPORT('PACKAGE_BALLS')} = ${ballsTable(balls)};
`);
  console.log(Object.entries({ ...io, ...virtex, ...s3 }).map(([k, v]) => `${k}: ${v.io.length} I/O${v.input ? `, ${v.input.length} input` : ''}, ${v.clock.length} clock, ${v.balls.length} balls`).join('\n'));
}
