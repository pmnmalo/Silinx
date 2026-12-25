// silinx-pic24/dspic - the dsPIC33EP512MU810 as a node of a System (#5506): the PIC24's node (node.js: run(t1, inputEvents), the pins' changes,
// the log), with this chip and its HEX files.

import { Pic24Node } from '../node.js';
import { createMu810, parseMu810Hex } from './mu810.js';

export class DspicNode extends Pic24Node {
  create(opts) { return createMu810(opts); }
  parse(hex) { return parseMu810Hex(hex); }
}
