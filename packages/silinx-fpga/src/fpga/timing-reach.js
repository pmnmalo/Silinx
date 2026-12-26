// What a wire's delay takes from the part of it a path goes along (#11024), over its class's figure: SPEED_4.reach (timing.js).
import { WIRE } from './timing.js';

/** The columns of the block RAMs and of the DCMs in each row of the device (cached): Map row -> { bram, dcm }. */
function hardColumns(device) {
  if (device._hardColumns) return device._hardColumns;
  const rows = new Map();
  device.tileNames.forEach((name, t) => {
    const kind = /^(BRAMSITE|EMPTY_BRAM)/.test(name) ? 'bram' : /^DCM/.test(name) ? 'dcm' : null;
    if (!kind) return;
    const r = device.tileRow[t];
    if (!rows.has(r)) rows.set(r, { bram: [], dcm: [] });
    rows.get(r)[kind].push(device.tileCol[t]);
  });
  return device._hardColumns = rows;
}

/** What a wire of class c adds for the part of it the path goes along, from the tile it enters it in to the one it leaves it in
 *  (#11024): the hard blocks' columns a hex crosses, its turn at the die's edge, a long line's tiles. */
export function reachDelay(c, from, to, device, R) {
  if (!R || from === undefined || to === undefined || (c !== WIRE.HEX && c !== WIRE.LONG)) return 0;
  const a = device.tileCol[from], b = device.tileCol[to], dx = Math.abs(a - b), dy = Math.abs(device.tileRow[from] - device.tileRow[to]);
  if (c === WIRE.LONG) return R.longTile * (dx + dy);
  const hard = hardColumns(device).get(device.tileRow[from]), crosses = cols => cols.some(x => x > Math.min(a, b) && x < Math.max(a, b));
  return (hard && crosses(hard.bram) ? R.hexBram : 0) + (hard && crosses(hard.dcm) ? R.hexDcm : 0) + (dx >= 6 && dy >= 4 ? R.hexTurn : 0);
}
