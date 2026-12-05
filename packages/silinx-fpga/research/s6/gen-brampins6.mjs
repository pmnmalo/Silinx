// Stage S6-F (#728, #7066): the block RAM's clock pins with nets, on designs ISE implements (ise-s6.sh impl), for
// ana-hard6.mjs --pins: a RAMB16BWER, and a RAMB8BWER in each slot of its tile (the lower and the upper site), alone in
// its tile, its clock on port A's pin, on port B's, and on both, at the first and the last site of its type (the first's
// measure the pins, the last's check them). The clock from the board's clock pad (V10) through a BUFG, the data, the
// address and the write enable from one pad, an output bit to another; the widths gen-hard6.mjs's base settings' (the
// widest), whose bits the database predicts.
//   node research/s6/gen-brampins6.mjs <out dir> [part]   -> <out dir>/<name>/{top.v, top.ucf, top.txt}
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { s6Device } from '../../../../test/s6-lib.mjs';

/** Each type's ports: its clocks, enables, write enables, addresses, data in and out, as UNISIM names them, and widths. */
const PORTS = {
  RAMB16BWER: { clk: ['CLKA', 'CLKB'], en: ['ENA', 'ENB'], we: [['WEA', 4], ['WEB', 4]], addr: [['ADDRA', 14], ['ADDRB', 14]],
    di: [['DIA', 32], ['DIB', 32]], dip: [['DIPA', 4], ['DIPB', 4]], dout: ['DOA', 'DOB'], rst: ['RSTA', 'RSTB'], regce: ['REGCEA', 'REGCEB'],
    width: 36 },
  RAMB8BWER: { clk: ['CLKAWRCLK', 'CLKBRDCLK'], en: ['ENAWREN', 'ENBRDEN'], we: [['WEAWEL', 2], ['WEBWEU', 2]],
    addr: [['ADDRAWRADDR', 13], ['ADDRBRDADDR', 13]], di: [['DIADI', 16], ['DIBDI', 16]], dip: [['DIPADIP', 2], ['DIPBDIP', 2]],
    dout: ['DOADO', 'DOBDO'], rst: ['RSTA', 'RSTBRST'], regce: ['REGCEA', 'REGCEBREGCE'], width: 18 },
};

/** The designs of a part: [{ name, type, site, ports: ['A'] | ['B'] | ['A', 'B'] }]. */
export function bramPinDesigns(part) {
  const { device } = s6Device(part), out = [];
  const byType = t => device.sites().filter(s => s.type === t).map(s => s.name)
    .sort((a, b) => { const [, ax, ay] = a.match(/X(\d+)Y(\d+)/), [, bx, by] = b.match(/X(\d+)Y(\d+)/); return ax - bx || ay - by; });
  const r16 = byType('RAMB16BWER'), r8 = byType('RAMB8BWER');
  // (a RAMB8BWER's slot: its Y's parity, the lower site even; the last tile's two sites)
  const sites = [['RAMB16BWER', r16[0]], ['RAMB16BWER', r16.at(-1)], ['RAMB8BWER', r8[0]], ['RAMB8BWER', r8[1]], ['RAMB8BWER', r8.at(-2)], ['RAMB8BWER', r8.at(-1)]];
  for (const [type, site] of sites) for (const ports of [['A'], ['B'], ['A', 'B']]) out.push({ name: `${site}-${ports.join('')}`, type, site, ports });
  return out;
}

/**
 * A design's Verilog and UCF: the block RAM at site, its ports' clocks from clk, the other port's clock left unconnected
 * (tied low, it would be a net from the tile's TIEOFF, and set its pin's bits), at the widths gen-hard6.mjs's base has. A
 * RAMB16BWER's unused port: width 0 and its pins unconnected (ISE's DRC wants a port of a width its control pins used).
 */
export function bramPinDesign({ type, site, ports }, { clk = 'V10', d = 'V3', q = 'U16' } = {}) {
  const p = PORTS[type], on = k => ports.includes('AB'[k]);
  const conn = [];
  for (const k of [0, 1]) {
    if (!on(k) && type === 'RAMB16BWER') continue;
    if (on(k)) conn.push(`.${p.clk[k]}(c)`);
    conn.push(`.${p.en[k]}(1'b1)`, `.${p.rst[k]}(1'b0)`, `.${p.regce[k]}(1'b0)`,
      `.${p.we[k][0]}({${p.we[k][1]}{d}})`, `.${p.addr[k][0]}({${p.addr[k][1]}{d}})`, `.${p.di[k][0]}({${p.di[k][1]}{d}})`,
      `.${p.dip[k][0]}({${p.dip[k][1]}{d}})`, `.${p.dout[k]}(o${k})`);
  }
  const used = [0, 1].filter(on), outBits = used.map(k => `o${k}[0]`).join(' ^ ');
  const v = [
    'module top(input clk, input d, output q);',
    '  wire c;',
    '  BUFG bg(.I(clk), .O(c));',
    `  wire [${p.di[0][1] - 1}:0] o0, o1;`,
    `  ${type} #(${[0, 1].map(k => `.DATA_WIDTH_${'AB'[k]}(${on(k) || type !== 'RAMB16BWER' ? p.width : 0})`).join(', ')}) ram(${conn.join(', ')});`,
    `  assign q = ${outBits};`,
    'endmodule', '',
  ].join('\n');
  const ucf = [`NET "clk" LOC = "${clk}" ;`, `NET "d" LOC = "${d}" ;`, `NET "q" LOC = "${q}" ;`, `INST "ram" LOC = "${site}" ;`, ''].join('\n');
  return { v, ucf };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [out, part = 'xc6slx16csg324-3'] = process.argv.slice(2);
  if (!out) { console.error('usage: node research/s6/gen-brampins6.mjs <out dir> [part]'); process.exit(1); }
  const ds = bramPinDesigns(part);
  for (const x of ds) {
    const dir = path.join(out, x.name), { v, ucf } = bramPinDesign(x);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'top.v'), v); fs.writeFileSync(path.join(dir, 'top.ucf'), ucf); fs.writeFileSync(path.join(dir, 'top.txt'), 'top\n');
  }
  console.log(`${part}: ${ds.length} designs`);
}
