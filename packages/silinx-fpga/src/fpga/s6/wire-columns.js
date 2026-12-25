// Silinx toolchain - the hard columns a routed Spartan-6 connection passes over (#10540): a wire that goes over a column
// of block RAMs, of DSP48A1s or of the clocks (the centre's) is longer than one of the same type over a column of
// slices, and ISE's delays count it, a double wire's more than a single's or a quad's. The wire model has a term for
// each kind of column and class of wire (fpga/s6/timing-model.js, wires.columns).
//
//   columnsCrossed(device, nodes, classes) -> [[kind, class], …]: each time the path passes over a hard column
//   columnDelay(device, wires) -> { of(class, from tile), x(tile) }: the terms of one wire, for a search

/** The kinds of column with a term of their own, by the tiles only they have. */
const KINDS = [['ram', /^BRAMSITE2_X(\d+)Y/], ['dsp', /^MACCSITE2_X(\d+)Y/], ['clk', /^CLKC_X(\d+)Y/]];

/** The classes of wire with a term of their own (fpga/s6/timing.js, CLASSES6). */
const WIRES = ['single', 'double', 'quad'];

const kinds = new WeakMap();
/** A device's hard columns: Map X -> 'ram' | 'dsp' | 'clk'. */
export function hardColumns(device) {
  let of = kinds.get(device);
  if (of) return of;
  kinds.set(device, of = new Map());
  for (const name of device.tileNames) for (const [kind, re] of KINDS) { const m = re.exec(name); if (m) of.set(+m[1], kind); }
  return of;
}

/** The tiles with the general switches: one type or another in every column of them. */
const SWITCHES = /^(?:INT|INT_BRK|INT_BRAM|INT_BRAM_BRK|IOI_INT|LIOI_INT|INT_GCLK)_X(\d+)Y/;

const columns = new WeakMap();
/**
 * The X of a tile, by its index, as its switches' are counted: that of the column of switches it is in, else the one at
 * its left. By its place in the grid, not by its name: the tiles of the device's edges, where a wire turns back, and some
 * of the centre's are named in another count (the XC6SLX16's IOI_BTERM_X12Y1 is under INT_X4Y…, #10782).
 */
function tileX(device, k) {
  let of = columns.get(device);
  if (!of) {
    const at = [];
    device.tileNames.forEach((name, i) => { const m = SWITCHES.exec(name); if (m) at[device.tileCol[i]] = +m[1]; });
    const first = at.find(x => x !== undefined) ?? -1;
    for (let c = 0, x = first, n = device.tileCol.reduce((m, q) => Math.max(m, q), 0); c <= n; c++) at[c] = x = at[c] ?? x;
    columns.set(device, of = Int16Array.from(device.tileNames, (_, i) => at[device.tileCol[i]]));
  }
  return of[k];
}

/** The tile of the switch by which a node drives the next (two wires can share more tiles than its own); -1 when none does. */
function switchTile(device, a, b) {
  let at = -1;
  device.forEachPip(a, (to, tile) => { if (to === b && at < 0) at = tile; });
  return at;
}

/**
 * The kinds of the hard columns a wire passes over from the switch that drives it to the one it is left by (their tiles'
 * indexes; none when either is -1). A column's hard blocks are at the right of its switches: a wire from X to a greater
 * X' passes over the columns X to X' - 1, either way.
 */
function passedOver(device, from, to) {
  const of = hardColumns(device), a = from < 0 ? -1 : tileX(device, from), b = to < 0 ? -1 : tileX(device, to), out = [];
  if (a < 0 || b < 0) return out;
  for (let q = Math.min(a, b); q < Math.max(a, b); q++) if (of.has(q)) out.push(of.get(q));
  return out;
}

/** A wire's class as the model's terms name it, of CLASSES6's names. */
const termClass = c => (WIRES.includes(c) ? c : 'other');

/**
 * The hard columns a path (its nodes, the driver's first; classes: each node's, 'single', 'double', 'quad' or another)
 * passes over: [kind, the class of the wire that does (WIRES, 'other' for the rest)] each time.
 */
export function columnsCrossed(device, nodes, classes) {
  const out = [];
  let at = -1;
  for (let i = 1; i < nodes.length; i++) {
    const tile = switchTile(device, nodes[i - 1], nodes[i]);
    if (tile < 0) continue;
    for (const kind of passedOver(device, at, tile)) out.push([kind, termClass(classes[i - 1])]);
    at = tile;
  }
  return out;
}

/**
 * The same terms for a search that goes switch by switch (faster-pins.js), by a wire model (model.wires), all worked out once:
 * of(class, from) -> the terms of a wire of that class driven in the tile `from`, by the X of the switch it is left by
 * (a Float64Array; null when it has none); x(tile): a tile's X.
 */
export function columnDelay(device, wires) {
  const n = 1 + device.tileNames.reduce((m, _, k) => Math.max(m, tileX(device, k)), 0), kinds = hardColumns(device), known = new Map();
  const terms = by => {
    // (at X, what the wire adds from column 0 to it: between two, the difference)
    const sum = new Float64Array(n + 1);
    for (let q = 0; q < n; q++) sum[q + 1] = sum[q] + (wires.columns?.[kinds.get(q)]?.[by] ?? 0);
    return Array.from({ length: n }, (_, from) => Float64Array.from({ length: n }, (_, to) => Math.abs(sum[to] - sum[from])));
  };
  return {
    x: tile => tileX(device, tile),
    of(by, from) {
      const c = termClass(by), x = from < 0 ? -1 : tileX(device, from);
      if (x < 0) return null;
      if (!known.has(c)) known.set(c, terms(c));
      return known.get(c)[x];
    },
  };
}
