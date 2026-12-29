// #11628 on the iCE40, the ECP5, the MachXO2 and the CrossLink-NX: test/port-ranges-lib.mjs.
import { nextpnrEcp5Node, nextpnrIce40Node, nextpnrMachxo2Node, nextpnrNexusNode } from '../packages/silinx-fpga/src/node.js';
import { rangesTest } from './port-ranges-lib.mjs';

const lpf = (p, x) => `LOCATE COMP "${p}" SITE "${x}";\nIOBUF PORT "${p}" IO_TYPE=LVCMOS33;\n`;
rangesTest('iCE40', { spec: { family: 'ice40', device: 'ice40up5k', pkg: 'sg48' }, nextpnr: { ice40: nextpnrIce40Node() }, ext: 'pcf', pins: ['2', '3', '4', '6', '9', '10'], line: (p, x) => `set_io ${p} ${x}\n` });
rangesTest('ECP5', { spec: { family: 'ecp5', device: 'lfe5u-85f', pkg: 'cabga381', speed: '-6' }, nextpnr: { ecp5: nextpnrEcp5Node() }, ext: 'lpf', pins: ['R1', 'T1', 'B2', 'C2', 'C1', 'D2'], line: lpf });
rangesTest('MachXO2', { spec: { family: 'machxo2', device: 'lcmxo2-1200ze', pkg: 'mg132', speed: '-1' }, nextpnr: { machxo2: nextpnrMachxo2Node() }, ext: 'lpf', pins: ['M7', 'M8', 'N13', 'M12', 'P12', 'M11'], line: lpf });
rangesTest('CrossLink-NX', { byName: true, spec: { family: 'crosslinknx', device: 'lifcl-40', pkg: 'bg400', speed: '-9' }, nextpnr: { crosslinknx: nextpnrNexusNode() }, ext: 'pdc', pins: ['L13', 'N14', 'M14', 'E17', 'F13', 'G13'], line: (p, x) => `ldc_set_location -site {${x}} [get_ports {${p}}]\n` });
