// #11628 on the Gowin, the GateMate, the 7-series and the Cyclone V: test/port-ranges-lib.mjs.
import { loadBitDbXc7, nextpnrGatemateNode, nextpnrGowinNode, nextpnrMistralNode, nextpnrXc7Node } from '../packages/silinx-fpga/src/node.js';
import { rangesTest } from './port-ranges-lib.mjs';

rangesTest('Gowin', { byName: true, spec: { family: 'gowin', device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, nextpnr: { gowin: nextpnrGowinNode() }, ext: 'cst', pins: ['25', '26', '27', '28', '29', '30'], line: (p, x) => `IO_LOC "${p}" ${x};\n` });
rangesTest('GateMate', { spec: { family: 'gatemate', device: 'ccgm1a1', pkg: 'fbga324', speed: '' }, nextpnr: { gatemate: nextpnrGatemateNode() }, ext: 'ccf', pins: ['IO_SB_A0', 'IO_SB_A1', 'IO_EB_B1', 'IO_EB_B2', 'IO_EB_B3', 'IO_EB_B4'], line: (p, x) => `NET "${p}" Loc = "${x}";\n` });
rangesTest('7-series', { spec: { family: 'artix7', device: 'xc7a35t', pkg: 'cpg236', speed: '-1', part: 'xc7a35tcpg236-1' }, nextpnr: { xc7: nextpnrXc7Node() }, ext: 'xdc', pins: ['V17', 'V16', 'U16', 'E19', 'U19', 'V19'], io: { bitDb: () => loadBitDbXc7('xc7a35tcpg236-1') },
  header: 120, line: (p, x) => `set_property -dict {PACKAGE_PIN ${x} IOSTANDARD LVCMOS33} [get_ports {${p}}]\n` });
rangesTest('Cyclone V', { spec: { family: 'cyclone5', device: '5ceba4', pkg: 'f23', speed: 'c7' }, nextpnr: { cyclone5: nextpnrMistralNode() }, ext: 'qsf', pins: ['PIN_U13', 'PIN_V13', 'PIN_AA2', 'PIN_AA1'], line: (p, x) => `set_location_assignment ${x} -to ${p}\n` });
