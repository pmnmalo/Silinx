// The Pano Logic G1 (#10099, Quiddle11's board): its I/O list against the XC3S1600E's FG320 pinout, the constraints New
// Project writes for it, and what is said of it while the Silinx toolchain does not offer its chip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findBoard, resolveBoard } from '../core/devices.js';
import { PACKAGE_IO_S3 } from '../core/package-io-s3.js';
import { inputOnlyPins } from '../core/input-only-pins.js';
import { boardConstraintsFile, misplacedPorts, resourceKind } from '../core/board-constraints.js';
import { openStatus } from '../server/open-flow.js';

const b = findBoard('panologic-g1'), r = resolveBoard('panologic-g1');
const board = { ...r.board, device: r.device, resources: r.resources };
const port = (name, dir, width = 1) => ({ name, dir, width, msb: width > 1 ? width - 1 : null, lsb: width > 1 ? 0 : null });

test('#10099 the Pano Logic G1: every pin on its chip\'s package, once; no output on an input-only pin; its clock on a clock pin', async () => {
  assert.deepEqual(b.device, { family: 'spartan3e', part: 'xc3s1600e', package: 'fg320', speed: '-5' });
  const io = new Set(Object.values(PACKAGE_IO_S3['xc3s1600e-fg320']).flat().flatMap((x) => String(x).split(/\s+/)).map((x) => x.toUpperCase()));
  const pins = b.resources.flatMap((x) => x.pins), only = await inputOnlyPins(b.device);
  assert.equal(new Set(pins).size, pins.length);
  for (const p of pins) assert.ok([...io].some((x) => x === p || x.startsWith(`${p}:`)), p);
  assert.deepEqual(b.resources.filter((x) => x.pins.some((p) => only.includes(p))).map((x) => [x.name, x.dir]), [['clk', 'in'], ['btn', 'in']]);
  assert.deepEqual(['led', 'btn', 'clk'].map(resourceKind), ['led', 'btn', 'clk']);
});

test('#10099 the Pano Logic G1: New Project\'s constraints, each port on its part, those with none left out', () => {
  const f = boardConstraintsFile('top', [port('clk', 'in'), port('btn', 'in'), port('led', 'out', 4)], board);
  const locs = Object.fromEntries([...f.text.matchAll(/^NET "([^"]+)"\s+LOC = "(\w+)"/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(locs, { clk: 'U10', btn: 'R7', 'led<0>': 'H1', 'led<1>': 'L1', 'led<2>': 'L3' });
  assert.match(f.text, /TIMESPEC "TS_clk" = PERIOD "clk" 10 ns/);
  assert.deepEqual(misplacedPorts(board, Object.fromEntries(Object.entries(locs).map(([k, loc]) => [k, { loc }]))), []);
});

test('#10099 the Pano Logic G1: the Silinx toolchain says its chip is not offered yet', () => {
  const s = openStatus(b.device);
  assert.equal(s.available, false);
  assert.equal(s.reason, 'nextpnr has no chip database for the xc3s1600e yet (only for the XC3S100E (CP132), XC3S250E (CP132), XC3S500E (FG320), XC3S1200E (FG320))');
});
