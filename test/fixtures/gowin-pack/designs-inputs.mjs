// The designs of test/gowin-input-clamp.test.js (#11835): the inputs' PCI clamp, and the resets of the I/O logic, on the Tang Nano 9K but for
// those with a part.
import { IOLOGIC, DIFF_IO } from './designs.mjs';

const N20 = { device: 'gw2ar-18c', pkg: 'qn88', speed: '-8', chip: 'GW2A-18C' }, N1 = { device: 'gw1nz-1', pkg: 'qn48', speed: '-6', chip: 'GW1NZ-1' };
const N4 = { device: 'gw1nsr-4c', pkg: 'qn48', speed: '-6', chip: 'GW1NS-4' };
const pins = (o, std = 'LVCMOS33', more = {}) => Object.entries(o).map(([p, n]) => `IO_LOC "${p}" ${n};\nIO_PORT "${p}" IO_TYPE=${std}${more[p] ? ` ${more[p]}` : ''};\n`).join('');
const two = 'module t(input a, b, output z);\n  assign z = a & b;\nendmodule\n';
/** An I/O logic design with its primitive's reset turned off (LSREN). */
const noReset = (k, value = 'false') => { const p = k.toUpperCase(); return { ...IOLOGIC[k], top: k, text: IOLOGIC[k].text.replace(`${p} u (`, `${p} #(.LSREN("${value}")) u (`) }; };
const list = (n, port, net) => Array.from({ length: n }, (_, i) => `.${port}${i}(${net(i)})`).join(', ');

export const DESIGNS = {
  // two inputs; one with its clamp turned off, by its constraint; the other chips'
  inputs: { text: two, cst: pins({ a: 27, b: 28, z: 26 }) },
  input_off: { text: two, cst: pins({ a: 27, b: 28, z: 26 }, 'LVCMOS33', { b: 'PCI_CLAMP=OFF' }) },
  inputs_20k: { text: two, cst: pins({ a: 26, b: 27, z: 25 }), part: N20 },
  inputs_4k: { text: two, cst: pins({ a: 27, b: 28, z: 30 }), part: N4 },
  inputs_1k: { text: two, cst: pins({ a: 9, b: 10, z: 11 }), part: N1 },
  // both ways, and a differential pair: no clamp
  inout: { text: 'module t(input a, e, inout z, output y);\n  assign z = e ? a : 1\'bz;\n  assign y = z;\nendmodule\n', cst: pins({ a: 27, e: 28, z: 26, y: 25 }) },
  tlvdsi: { ...DIFF_IO.tlvdsi, top: 'tlvdsi' },
  // the resets turned off, and the 16-bit primitives' on
  ...Object.fromEntries(['ides4', 'ides8', 'oser4', 'oser8'].map(k => [`${k}_no_reset`, noReset(k)])),
  ides16: { ...IOLOGIC.ides8, top: 'ides8', warnings: [], text: IOLOGIC.ides8.text.replace(/IDES8 u.*;\n/, `IDES16 u (.D(d), .PCLK(pclk), .FCLK(fclk), .CALIB(1'b0), .RESET(1'b0), ${list(16, 'Q', i => `q[${i}]`)});\n`)
    .replace('wire [7:0] q', 'wire [15:0] q').replace('q[3:0] ^ q[7:4]', 'q[3:0] ^ q[7:4] ^ q[11:8] ^ q[15:12]') },
  oser16: { ...IOLOGIC.oser8, top: 'oser8', text: IOLOGIC.oser8.text.replace(/OSER8 u.*;\n/, `OSER16 u (${list(16, 'D', i => `c[${i % 8}]`)}, .PCLK(pclk), .FCLK(fclk), .RESET(1'b0), .Q(q));\n`) },
  iddr: { ...IOLOGIC.iddr, top: 'iddr' }, iodelay: { ...IOLOGIC.iodelay, top: 'iodelay' },
};
